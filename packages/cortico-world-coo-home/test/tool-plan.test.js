import test from 'node:test';
import assert from 'node:assert/strict';
import {CooHomeWorld,DESCRIBE} from '../src/index.js';
import {applyGardenAction} from '../src/garden.js';

const copy=structuredClone;
function memory(){let saved=null;return{load:async normalize=>saved?normalize(copy(saved)):null,save:async value=>{saved=copy(value);},flush:async()=>{},read:()=>copy(saved)};}
function fixture({run=async()=>({text:'Neutral fixture reply',records:[]})}={}){
  let now=Date.UTC(2030,0,1),failSave=false;const base=memory(),storage={...base,save:async value=>{if(failSave)throw Error('Neutral fixture disk failure');await base.save(value);}};
  const world=new CooHomeWorld({botDir:'neutral-fixture',timezone:'UTC'},{storage,chatStorage:memory(),brainStorage:memory(),preferencesStorage:memory(),clock:()=>now,modelFactory:()=>({run,close:async()=>true}),bridgeFactory:()=>({start:async()=>{},stop:async()=>{},snapshot:()=>({connected:false,descriptor:null})})});
  return{world,storage,setFailure:value=>{failSave=value;},setTime:value=>{now=value;},invoke:(method,arg)=>world.webUi().invoke('home',method,arg===undefined?[]:[arg])};
}
const strict=fields=>Object.assign(Object.fromEntries(Object.keys(DESCRIBE.tools[0].parameters.properties).map(key=>[key,null])),fields);
async function tool(f,args,id='neutral-call'){return JSON.parse((await f.world.tools()[0].handler(args,{callId:id,role:'neutral-main',round:1})).text);}
async function done(f){for(let i=0;i<40&&f.world.status().life.current;i++){f.setTime(f.world.status().life.current.endsAt+1);await f.world.tick();}}

test('strict nullable tool slots work for catalog, status and TV; unrelated values still fail closed',async()=>{
  const f=fixture();await f.world.start();
  const schema=DESCRIBE.tools[0].parameters;assert.deepEqual(schema.required,Object.keys(schema.properties));
  const catalog=await tool(f,strict({operation:'catalog'}));assert.equal(catalog.items.length,47);assert.equal(catalog.crops.length,8);
  assert.equal((await tool(f,strict({operation:'status'}))).ok,true);
  const accepted=await tool(f,strict({operation:'command',itemId:'living.tv',actionId:'tv'}),'tv');assert.equal(accepted.accepted,true);assert.equal(f.world.life.state.current.itemId,'living.tv');
  for(const value of [strict({operation:'catalog',itemId:'living.tv'}),{...strict({operation:'status'}),unknown:null},strict({operation:'command',itemId:'living.tv',actionId:'tv',cropId:'carrot'})])assert.equal((await tool(f,value,'bad')).ok,false);
  assert.equal(f.world.life.state.current.id,accepted.taskId);await f.world.stop();
});

test('desktop action alias preserves strict catalog, command validation and retry identity',async t=>{
  const f=fixture();
  await f.world.start();
  t.after(()=>f.world.stop());
  const {operation,...slots}=strict({operation:'catalog'});
  const catalog=await tool(f,{action:operation,...slots});
  assert.equal(catalog.ok,true,catalog.error);
  assert.deepEqual(catalog,await tool(f,strict({operation})));
  assert.equal((await tool(f,{action:'status'})).ok,true);
  assert.equal((await tool(f,strict({action:'status'}))).ok,true);
  assert.equal((await tool(f,{operation:'status',action:'status'})).ok,true);

  const seat={itemId:'living.sofa',actionId:'sit'};
  const accepted=await tool(f,{...slots,action:'command',...seat},'seat');
  assert.equal(accepted.accepted,true);
  const retry=await tool(f,strict({operation:'command',...seat}),'seat');
  assert.equal(retry.duplicate,true);
  assert.equal(retry.taskId,accepted.taskId);
  for(const args of [
    {action:'catalog',operation:'cancel'},
    {operation:'status',action:'pause'},
    {action:'read'},{action:null},{action:'command',itemId:'living.sofa'},
    {action:'catalog',actionId:'sit'},{action:'status',extra:null},
    {action:'cancel',itemId:'living.sofa'},
  ]){
    assert.equal((await tool(f,args,'invalid')).ok,false);
  }
  assert.equal(f.world.life.state.current.id,accepted.taskId);
});

test('a delivered harvest invitation redeems only those original crop cycles, once across user turns and restart',async()=>{
  const f=fixture();await f.world.start();
  try{
    await f.invoke('settings',{autonomy:false});
    const start=Date.UTC(2030,0,1,12);f.setTime(start);
    const garden=f.world.life.state.garden;
    for(const plot of ['plot-1','plot-2','plot-3']){
      applyGardenAction(garden,plot,'sow',start,0,'spring-onion');
      applyGardenAction(garden,plot,'water',start,1);
    }
    const sent=[];f.world.brain.host={pushEvent:async e=>{sent.push(e);return{cursor:1};}};
    f.setTime(start+31*60000);await f.world.tick();await f.world.brain.reporting;
    const offer=sent.at(-1)?.meta.harvestOffer;assert.equal(offer.plots.length,3);
    assert.equal(f.world.homeView().harvestOffer.id,offer.id);
    await f.invoke('command',{itemId:'plot-3',actionId:'harvest'});await done(f);
    await f.invoke('command',{itemId:'plot-3',actionId:'sow',cropId:'spring-onion'});await done(f);
    const args=strict({operation:'acceptHarvest',offerId:offer.id});
    assert.equal((await tool(f,{...args,offerId:'harvest-00000000000000000000'})).ok,false);
    const result=await tool(f,args,'user-agreed');assert.equal(result.taskIds.length,2);
    await f.world.stop();await f.world.start();
    const replay=await tool(f,args,'second-user-turn');assert.equal(replay.duplicate,true);assert.deepEqual(replay.taskIds,result.taskIds);
    const changed=f.world.life.state.garden.plots[1];assert.equal(changed.stage,'ripe');
    await done(f);assert.equal(f.world.life.state.garden.plots[2].cycle,2);assert.equal(f.world.life.state.garden.plots[2].stage,'seeded');
    assert.equal(f.world.homeView().inventory.items.find(i=>i.id==='spring-onion').quantity,36);
    assert.equal(f.world.homeView().wallet.balance,100);
    const journal=await f.invoke('todayJournal');assert.match(journal.day,/2030/);assert.equal(journal.entries.filter(e=>e.text.includes('收了')).length,3);
  }finally{await f.world.stop();}
});

async function eveningHome(t){
  const f=fixture({run:()=>{throw Error('An invitation must not call the home model');}}),sent=[];
  const rows=[];
  const host={pushEvent:async e=>{const record={...e,cursor:rows.length+1};rows.push(record);sent.push(record);return record;},
    store:{range:async({source,senderKey,fromCursor=0})=>rows.filter(e=>e.source===source&&e.senderKey===senderKey&&e.cursor>=fromCursor).slice(-1)}};
  function reply(senderKey='desktop-pet.chat',type='desktop-pet.message',meta={}){
    rows.push({source:'desktop-pet',senderKey,type,meta,cursor:rows.length+1,get text(){throw Error('The home must not read desktop message text');}});
  }
  reply(); // An earlier user message must not authorize the later invitation.
  const start=Date.UTC(2030,0,1,18);
  f.setTime(start);await f.world.start(host);t.after(()=>f.world.stop());
  async function advance(at){f.setTime(at);await f.world.tick();await f.world.brain.reporting;}
  await advance(start+20*60000); // Dinner is finished and has its own journal report.
  await advance(start+90*60000);
  const invite=sent.find(e=>e.meta.tvOffer);
  assert.ok(invite);assert.equal(invite.type,'coo-home.life');assert.match(invite.text,/还没有去沙发/);
  return {f,host,sent,advance,reply,offer:invite.meta.tvOffer};
}

test('desktop television invitation needs an answer, walks to the sofa, and replay survives a restart',async t=>{
  const {f,host,sent,offer,advance,reply}=await eveningHome(t);
  assert.notEqual(f.world.life.state.current?.actionId,'tv');
  assert.equal(f.world.status().brain.usage.calls,0);assert.equal(f.world.visible(),false);
  assert.equal((await tool(f,strict({operation:'status'}))).life.tvOffer.id,offer.id);
  const answer=strict({operation:'acceptTV',offerId:offer.id});
  assert.equal((await tool(f,{...answer,offerId:'tv-00000000000000000000'})).ok,false);
  assert.equal((await tool(f,answer,'unsolicited')).ok,false);
  reply('desktop-pet.answer','desktop-pet.answer',{dismissed:true});
  assert.equal((await tool(f,answer,'dismissed-popup')).ok,false);
  reply('desktop-pet.voice','desktop-pet.speech');
  await f.world.stop();await f.world.start(host);
  f.setFailure(true);assert.equal((await tool(f,answer)).ok,false);f.setFailure(false);
  const result=await tool(f,answer);assert.equal(result.outcome,'accepted');
  const {current}=f.world.status().life;assert.equal(current.itemId,'living.sofa');assert.equal(current.actionId,'tv');assert.equal(current.phase,'walking');
  assert.equal(result.life.tvOffer,null);assert.equal(f.world.life.state.receipts.filter(r=>r.key===offer.id).length,1);
  await advance(current.arrivalAt);assert.equal(f.world.status().life.current.phase,'acting');assert.equal(f.world.status().life.items['living.tv'].active,true);
  await advance(current.endsAt);assert.ok(f.world.status().life.recent.some(r=>r.id===current.id&&r.outcome==='completed'));
  await f.world.stop();await f.world.start(host);assert.equal((await tool(f,answer,'desktop-retry')).duplicate,true);
  assert.equal((await tool(f,{...answer,operation:'declineTV'})).ok,false);
  assert.equal(sent.filter(e=>e.meta.tvOffer).length,1);
});

test('declining a television invitation leaves the current activity alone and never reopens the invitation',async t=>{
  const {f,host,offer,reply}=await eveningHome(t);reply();
  const taskId=f.world.life.state.current?.id,manual=f.world.manualEpoch;
  const args=strict({operation:'declineTV',offerId:offer.id});
  assert.equal((await tool(f,args)).outcome,'declined');
  assert.equal(f.world.manualEpoch,manual);assert.equal(f.world.life.state.current?.id,taskId);
  assert.equal(f.world.homeView().tvOffer,null);
  await f.world.stop();await f.world.start(host);
  assert.equal((await tool(f,args)).duplicate,true);assert.equal((await tool(f,{...args,operation:'acceptTV'})).ok,false);
});

test('a later manual activity cannot be interrupted by a delayed television answer',async t=>{
  const {f,offer}=await eveningHome(t);
  const next=(await f.invoke('command',{itemId:'study.desk',actionId:'draw'})).life.current;
  const result=await tool(f,strict({operation:'acceptTV',offerId:offer.id}));
  assert.equal(result.ok,false);assert.equal(f.world.life.state.current.id,next.id);
});

test('returning after midnight shows yesterday’s settled purchases separately across the long DST day',async t=>{
  const f=fixture();
  f.world.ctx.timezone='America/New_York';
  f.setTime(Date.UTC(2026,9,31,16));
  await f.world.start();t.after(()=>f.world.stop());
  await f.invoke('settings',{autonomy:false});
  for(const quantity of [1,2]){
    const result=await f.invoke('commerce',{kind:'buy',lines:[{itemId:'food-milk',quantity}],requestId:f.world.clock()+':journal-milk'});
    assert.equal(result.commerce.accepted,true);
    await done(f);
  }
  const before=await f.invoke('todayJournal');
  assert.equal(before.entries.length,2);
  assert.match(before.entries[0].text,/牛奶 2 .*花了 20 金币/);
  assert.match(before.entries[1].text,/牛奶 1 .*花了 10 金币/);
  f.setTime(Date.UTC(2026,10,2,4,30));
  await f.world.tick();
  await f.world.stop();await f.world.start();
  const order=await f.invoke('commerce',{kind:'buy',lines:[{itemId:'food-milk',quantity:1}],requestId:f.world.clock()+':cancelled-milk'});
  assert.equal(order.commerce.accepted,true);await f.invoke('cancel');
  assert.deepEqual(await f.invoke('todayJournal','today'),{day:'2026-11-01',entries:[]});
  assert.deepEqual(await f.invoke('todayJournal','yesterday'),before);
  assert.equal(f.world.status().life.wallet.balance,70);
});

test('eight-plot plan durably accepts sixteen ordered actions, survives restart and completes exactly once',async()=>{
  const f=fixture();await f.world.start();await f.invoke('settings',{autonomy:false});
  const args=strict({operation:'gardenPlan',plotIds:Array.from({length:8},(_,i)=>`plot-${i+1}`),cropId:'spring-onion'});
  const receipt=await tool(f,args,'garden');assert.equal(receipt.accepted,true);assert.equal(receipt.taskIds.length,16);assert.equal(receipt.outcome,'accepted');
  assert.equal(receipt.life.plans[0].status,'accepted');assert.equal(receipt.life.plans[0].completed,0);assert.equal(f.storage.read().queue.length,15);
  const counter=f.world.life.state.counter;assert.equal((await tool(f,args,'garden')).duplicate,true);assert.equal(f.world.life.state.counter,counter);
  await f.world.stop();await f.world.start();const replay=await tool(f,args,'garden');assert.equal(replay.duplicate,true);assert.equal(replay.planId,receipt.planId);assert.equal(replay.taskIds.length,16);
  await done(f);const state=f.world.status().life;
  assert.equal(state.plans[0].status,'completed');assert.equal(state.plans[0].completed,16);
  assert.ok(state.garden.plots.every(plot=>plot.cropId==='spring-onion'&&plot.cycle===1&&plot.growthStartedAt!==null));
  assert.ok(state.garden.plots.every(plot=>state.items[plot.id].uses===2));
  const again=await tool(f,args,'garden');assert.equal(again.duplicate,true);assert.equal(f.world.life.state.counter,counter);await f.world.stop();
});

test('occupied plots are skipped, seeded matching crops get water, and a manual command cancels all remaining plan steps',async()=>{
  const f=fixture();await f.world.start();await f.invoke('settings',{autonomy:false});
  await f.invoke('commerce',{kind:'buy',lines:[{itemId:'seed-carrot',quantity:1}],requestId:`${f.world.status().life.now}:mixed-seed`});await done(f);
  await f.invoke('command',{itemId:'plot-1',actionId:'sow',cropId:'carrot'});await done(f);
  await f.invoke('command',{itemId:'plot-2',actionId:'sow',cropId:'spring-onion'});await done(f);
  const result=await tool(f,strict({operation:'gardenPlan',plotIds:['plot-1','plot-2','plot-3'],cropId:'spring-onion'}),'mixed');
  assert.deepEqual(result.skipped,[{itemId:'plot-1',cropId:'carrot',reason:'occupied'}]);assert.equal(result.taskIds.length,3);
  assert.equal(f.world.life.state.current.actionId,'浇水');assert.equal(f.world.status().life.garden.plots[0].cropId,'carrot');
  await f.invoke('command',{itemId:'living.tv',actionId:'tv'});assert.equal(f.world.life.state.queue.length,0);
  const plan=f.world.status().life.plans[0];assert.equal(plan.status,'cancelled');assert.equal(plan.cancelled,3);assert.equal(f.world.status().life.garden.plots[2].stage,'empty');await f.world.stop();
});

test('an already planted plan is a durable no-op and never interrupts unrelated work',async()=>{
  const f=fixture();await f.world.start();await f.invoke('settings',{autonomy:false});
  const args=strict({operation:'gardenPlan',plotIds:['plot-1'],cropId:'spring-onion'});
  await tool(f,args,'initial');await done(f);await f.invoke('command',{itemId:'living.tv',actionId:'tv'});
  const currentId=f.world.life.state.current.id,counter=f.world.life.state.counter;
  const skipped=await tool(f,args,'already-planted');assert.equal(skipped.outcome,'no-op');assert.equal(skipped.accepted,false);assert.equal(skipped.planId,null);assert.equal(skipped.skipped[0].reason,'already-growing');assert.deepEqual(skipped.taskIds,[]);
  assert.equal(f.world.life.state.current.id,currentId);await f.world.stop();await f.world.start();
  const replay=await tool(f,args,'already-planted');assert.equal(replay.duplicate,true);assert.equal(replay.outcome,'no-op');assert.equal(replay.accepted,false);assert.equal(f.world.life.state.counter,counter);await f.world.stop();
});

test('invalid or unsaved plans leave current work intact; stale planned steps cancel their whole remaining plan',async()=>{
  const f=fixture();await f.world.start();await f.invoke('settings',{autonomy:false});
  await f.invoke('commerce',{kind:'buy',lines:[{itemId:'seed-carrot',quantity:2}],requestId:`${f.world.status().life.now}:stale-plan-seeds`});await done(f);
  await f.invoke('command',{itemId:'living.tv',actionId:'tv'});const previous=f.world.life.export();
  for(const patch of [{plotIds:['plot-1','plot-1'],cropId:'carrot'},{plotIds:['plot-9'],cropId:'carrot'},{plotIds:['plot-1'],cropId:'unknown'}])assert.equal((await tool(f,strict({operation:'gardenPlan',...patch}),'invalid')).ok,false);
  const unchanged=()=>{const current=f.world.life.export();assert.equal(current.current.id,previous.current.id);assert.deepEqual(current.current.route,previous.current.route);assert.deepEqual(current.garden,previous.garden);assert.deepEqual(current.queue,previous.queue);assert.equal(current.counter,previous.counter);};unchanged();
  f.setFailure(true);assert.equal((await tool(f,strict({operation:'gardenPlan',plotIds:['plot-1'],cropId:'carrot'}),'save-failure')).ok,false);f.setFailure(false);
  unchanged();
  const accepted=await tool(f,strict({operation:'gardenPlan',plotIds:['plot-1','plot-2'],cropId:'carrot'}),'valid');
  applyGardenAction(f.world.life.state.garden,'plot-1','sow',f.world.life.state.updatedAt,0,'carrot'); // Isolated valid newer-cycle fault.
  f.setTime(f.world.life.state.current.endsAt+1);await f.world.tick();
  assert.equal(f.world.status().life.plans.at(-1).id,accepted.planId);assert.equal(f.world.status().life.plans.at(-1).cancelled,4);assert.equal(f.world.life.state.current,null);assert.equal(f.world.life.state.queue.length,0);await f.world.stop();
});

test('successive actions in one chat append, but a newer mouse action prevents the old chat from adding more',async()=>{
  let release,entered;const wait=new Promise(resolve=>{release=resolve;}),ready=new Promise(resolve=>{entered=resolve;}),receipts=[];
  const f=fixture({run:async({tools})=>{
    receipts.push(JSON.parse((await tools[0].handler(strict({operation:'gardenPlan',plotIds:['plot-1'],cropId:'spring-onion'}),{callId:'plan'})).text));
    receipts.push(JSON.parse((await tools[0].handler(strict({operation:'command',itemId:'living.tv',actionId:'tv',enqueue:false}),{callId:'tv'})).text));
    entered();await wait;
    receipts.push(JSON.parse((await tools[0].handler(strict({operation:'command',itemId:'living.sofa',actionId:'sit'}),{callId:'late'})).text));
    return{text:'Neutral sequence accepted.',records:[]};
  }});await f.world.start();await f.invoke('settings',{autonomy:false});await f.invoke('chatSend',{text:'Neutral garden then TV plan.',clientId:'one-turn'});await ready;
  assert.equal(receipts[0].taskIds.length,2);assert.equal(receipts[1].outcome,'queued');assert.equal(f.world.life.state.queue.length,2);
  await f.invoke('command',{itemId:'study.laptop',actionId:'type'});release();await Promise.all([...f.world.chat.pending]);
  assert.equal(receipts[2].ok,false);assert.equal(f.world.life.state.current.itemId,'study.laptop');assert.equal(f.world.life.state.queue.length,0);assert.equal(f.world.status().life.plans[0].status,'cancelled');await f.world.stop();
});
