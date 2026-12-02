import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join,dirname,resolve,basename} from 'node:path';
import {tmpdir} from 'node:os';
import {CooHomeWorld} from '../src/index.js';
import {HomeBrain} from '../src/brain.js';
import {HomeStore} from '../src/storage.js';
import {normalizeChat} from '../src/chat.js';
import {normalizeBrain} from '../src/brain.js';

const copy=structuredClone;
function memory(){let saved=null;return{recovery:'new',load:async validate=>saved?validate(saved):null,save:async value=>{saved=copy(value);},read:()=>copy(saved),flush:async()=>{}};}
function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};}
async function until(fn){for(let i=0;i<500;i++){const value=fn();if(value)return value;await new Promise(resolve=>setTimeout(resolve,2));}throw Error('Fixture did not settle');}
function fixture({run=async()=>({text:'Neutral fixture reply',records:[]}),bridgeStart=async()=>{},chatStorage=memory()}={}){
  let now=Date.UTC(2026,0,2),calls=0,closed=0;const storage=memory(),brainStorage=memory();
  const world=new CooHomeWorld({botDir:'isolated-fixture',timezone:'UTC'},{storage,chatStorage,brainStorage,preferencesStorage:memory(),clock:()=>now,
    modelFactory:()=>({run:async options=>{calls++;return run(options);},close:async()=>{closed++;return true;}}),
    bridgeFactory:()=>({start:bridgeStart,stop:async()=>{},snapshot:()=>({connected:false,descriptor:null})})});
  return{world,storage,chatStorage,brainStorage,setTime:value=>{now=value;},now:()=>now,calls:()=>calls,closed:()=>closed,invoke:(method,...args)=>world.webUi().invoke('home',method,args)};
}

test('chat acknowledgements are durable, duplicate client IDs do not rerun, and history is independent',async()=>{
  const held=deferred();const f=fixture({run:async()=>{await held.promise;return{text:'Neutral result',records:[]};}});await f.world.start();
  const first=await f.invoke('chatSend',{text:'Hello fixture',clientId:'fixture-1'});
  assert.equal(first.phase,'chat');assert.equal(first.chat.job.status,'running');assert.equal(f.chatStorage.read().turns[0].id,first.jobId);
  const duplicate=await f.invoke('chatSend',{text:'Hello fixture',clientId:'fixture-1'});assert.equal(duplicate.jobId,first.jobId);assert.equal(f.calls(),1);
  const before=f.world.life.state.updatedAt;f.setTime(before+2000);await f.world.tick();assert.equal(f.world.life.state.updatedAt,before+2000);
  assert.equal(f.storage.read().turns,undefined);held.resolve();await until(()=>f.world.chat.snapshot().job.status==='done');
  await f.world.stop();await f.world.start();assert.equal(f.world.chat.snapshot().messages.at(-1).text,'Neutral result');assert.equal(f.calls(),1);
  const revision=f.world.chat.snapshot().revision;await f.invoke('chatClear');assert.ok(f.world.chat.snapshot().revision>revision);assert.equal(f.world.chat.snapshot().messages.length,0);
  await f.invoke('chatSend',{text:'Hello fixture',clientId:'fixture-1'});assert.equal(f.calls(),1);await f.world.stop();
});

test('stop waits for the in-flight chat abort and closes the model resource',async()=>{
  const entered=deferred();let aborted=false;
  const f=fixture({run:async({signal})=>{entered.resolve();await new Promise(resolve=>signal.addEventListener('abort',()=>{aborted=true;setTimeout(resolve,15);},{once:true}));return{text:'late reply',records:[]};}});
  await f.world.start();await f.invoke('chatSend',{text:'Wait fixture',clientId:'wait'});await entered.promise;await f.world.stop();
  assert.equal(aborted,true);assert.equal(f.world.chat.pending.size,0);assert.equal(f.world.chat.snapshot().job.status,'cancelled');assert.equal(f.closed(),1);assert.equal(f.world.shutdownVerification()[2].status,'verified-ended');
});

test('start followed by stop while the watcher is opening leaves no timer or live state',async()=>{
  const entered=deferred(),release=deferred();const f=fixture({bridgeStart:async()=>{entered.resolve();await release.promise;}});
  const starting=f.world.start();await entered.promise;const stopping=f.world.stop();release.resolve();await Promise.all([starting,stopping]);
  assert.equal(f.world.started,false);assert.equal(f.world.timer,null);assert.equal(f.world.bridge,null);assert.equal(f.world.chat.started,false);
});

test('a late chat cannot replace a newer manual task, including while its initial save is pending',async()=>{
  const saving=deferred(),release=deferred(),base=memory();let pauseSave=false,toolResult;
  const chatStorage={...base,save:async value=>{if(pauseSave&&value.turns.at(-1)?.status==='running'){pauseSave=false;saving.resolve();await release.promise;}await base.save(value);}};
  const f=fixture({chatStorage,run:async({tools,signal})=>{toolResult=await tools[0].handler({operation:'command',itemId:'living.sofa',actionId:'sit'},{signal,callId:'old-chat-action'});return{text:'The newer request takes priority.',records:[]};}});
  await f.world.start();pauseSave=true;
  const sending=f.invoke('chatSend',{text:'Please sit',clientId:'late-chat'});await saving.promise;
  const manual=await f.invoke('command',{itemId:'study.laptop',actionId:'type'});release.resolve();await sending;await until(()=>f.world.chat.snapshot().job.status==='done');
  assert.equal(toolResult.failed,true);assert.match(JSON.parse(toolResult.text).error,/更新的手动操作/);assert.equal(f.world.life.state.current.id,manual.life.current.id);await f.world.stop();
});

test('a chat can issue its own consecutive commands; desktop tool receipts survive reload without rerunning',async()=>{
  const receipts=[];const f=fixture({run:async({tools,signal})=>{
    receipts.push(await tools[0].handler({operation:'command',itemId:'living.sofa',actionId:'sit'},{signal,callId:'one'}));
    receipts.push(await tools[0].handler({operation:'command',itemId:'study.laptop',actionId:'type',enqueue:true},{signal,callId:'two'}));return{text:'Two tasks queued.',records:[]};
  }});await f.world.start();await f.invoke('chatSend',{text:'Two activities',clientId:'two-tasks'});await until(()=>f.world.chat.snapshot().job.status==='done');
  assert.equal(JSON.parse(receipts[0].text).outcome,'accepted');assert.equal(JSON.parse(receipts[1].text).outcome,'queued');
  const args={operation:'command',itemId:'living.sofa',actionId:'sit'},ctx={role:'fixture-main',round:7,callId:'same-call'};
  const first=JSON.parse((await f.world.tools()[0].handler(args,ctx)).text),counter=f.world.life.state.counter;
  await f.world.stop();await f.world.start();const replay=JSON.parse((await f.world.tools()[0].handler(args,ctx)).text);
  assert.equal(replay.duplicate,true);assert.equal(replay.taskId,first.taskId);assert.equal(f.world.life.state.counter,counter);
  const next=JSON.parse((await f.world.tools()[0].handler(args,{...ctx,round:8})).text);assert.notEqual(next.taskId,first.taskId);
  const controller=new AbortController();controller.abort();const denied=await f.world.tools()[0].handler({operation:'cancel'},{signal:controller.signal});assert.equal(denied.failed,true);assert.equal(f.world.life.state.current.id,next.taskId);await f.world.stop();
});

test('AI request budget is durable per respond, and different plans may reuse a provider call id',async()=>{
  const f=fixture({run:async({beforeRespond,tools,signal})=>{
    await beforeRespond();await tools[0].handler({operation:'command',itemId:'living.sofa',actionId:'sit'},{signal,callId:'call_0'});await beforeRespond();return{text:'Plan accepted',records:[],calls:2};
  }});await f.world.start();
  // Let lunch finish; optional AI plans run during unstructured daytime.
  f.setTime(Date.UTC(2026,0,2,12,20));await f.world.tick();
  await f.invoke('brainSettings',{aiEnabled:true,intervalMinutes:5,dailyCalls:4,desktopReports:false});
  f.setTime(f.now()+6000);await f.world.tick();await until(()=>f.world.brain.job?.status==='done');const first=f.world.life.state.current.id;
  assert.equal(f.world.life.state.current.source,'autonomous');assert.equal(f.world.brain.state.usage.calls,2);assert.equal(f.brainStorage.read().usage.calls,2);
  f.setTime(f.world.brain.state.nextPlanAt+1);await f.world.tick();await until(()=>f.world.brain.job?.status==='done'&&f.world.brain.state.usage.calls===4);assert.notEqual(f.world.life.state.current.id,first);
  f.setTime(f.world.brain.state.nextPlanAt+1);await f.world.tick();await until(()=>f.world.brain.job?.status==='error');assert.equal(f.world.brain.state.usage.calls,4);await f.world.stop();
});

test('reports use a separate wake budget, recover the outbox and do not duplicate an archived report',async()=>{
  let now=Date.UTC(2026,0,2,12),failSave=false;const base=memory(),events=[],sent=[];
  const store={...base,save:async value=>{if(failSave&&value.outbox===null)throw Error('Fixture disk failure');await base.save(value);}};
  const host={pushEvent:async(event,options)=>sent.push({event,options}),store:{range:async({senderKey})=>sent.filter(value=>value.event.senderKey===senderKey)}};
  const options={store,host,clock:()=>now,timezone:'UTC',context:()=>({garden:{events}}),visible:()=>false};
  const brain=new HomeBrain(options);await brain.start();await brain.settings({dailyReports:1});
  events.push({id:'garden:plot-1:1:ripe',at:now,kind:'ripe',cropId:'tomato'});
  await brain.report();assert.equal(sent.length,0);
  now+=60_000;failSave=true;await assert.rejects(brain.report());assert.equal(sent[0].options.trigger,'debounce');assert.ok(base.read().outbox);
  failSave=false;await brain.stop();const restored=new HomeBrain(options);await restored.start(events);await restored.report();assert.equal(sent.length,1);
  assert.match(sent[0].event.text,/番茄已成熟/);assert.equal(restored.state.usage.reports,1);
  now+=15*60_000;events.push({id:'garden:plot-2:1:harvest',at:now,kind:'harvest'});await restored.report();assert.equal(sent.length,1);await restored.stop();
});

test('quiet hours merge stale ripe and harvest facts; daily chat has its own once-a-day limit',async()=>{
  let now=Date.UTC(2026,0,2,15); // 23:00 Shanghai
  const events=[],plots=[],moments=[],sent=[];
  const brain=new HomeBrain({clock:()=>now,timezone:'Asia/Shanghai',store:memory(),host:{pushEvent:async e=>sent.push(e)},context:()=>({garden:{events,plots},moments})});
  await brain.start();events.push({id:'ripe-1',kind:'ripe',plotId:'plot-1',cycle:1,cropId:'tomato',at:now});
  now+=60000;await brain.report();assert.equal(sent.length,0);
  plots.push({id:'plot-1',stage:'empty',cycle:1});events.push({id:'harvest-1',kind:'harvest',cropId:'tomato',at:now});
  now+=9*3600000;await brain.report();assert.equal(sent.length,1);assert.match(sent[0].text,/番茄已采收/);assert.doesNotMatch(sent[0].text,/已成熟/);
  now+=15*60000;moments.push({id:'task-1',kind:'teahouse',at:now,text:'在灯乃庭喝了焙茶'});
  await brain.report();assert.equal(sent.length,1);
  moments.push({id:'task-2',kind:'tv',at:now,text:'在客厅看了电视'});await brain.report();
  assert.equal(sent[1].type,'coo-home.life');assert.match(sent[1].text,/焙茶/);assert.match(sent[1].text,/电视/);
  now+=3*3600000;moments.push({id:'task-3',kind:'read',at:now,text:'读了一会儿书'});await brain.report();assert.equal(sent.length,2);
  await brain.settings({desktopReports:false});now+=24*3600000;await brain.report();assert.equal(sent.length,2);await brain.stop();
});

test('the journal remembers completed everyday actions without a daytime wake-up',async t=>{
  const hour=3_600_000;
  const f=fixture(),sent=[];
  f.setTime(Date.UTC(2030,0,2,9));
  await f.world.start({pushEvent:async event=>{sent.push(event);return {cursor:sent.length};}});
  t.after(()=>f.world.stop());
  await f.invoke('settings',{autonomy:false});
  const today=async()=>(await f.invoke('todayJournal')).entries.map(entry=>entry.text);
  const finish=async(itemId,actionId)=>{
    const {life}=await f.invoke('command',{itemId,actionId});
    f.setTime(life.current.endsAt);await f.world.tick();
  };
  await finish('study.laptop','type');
  await finish('study.desk','desk');
  const bath=await f.invoke('command',{itemId:'bathroom.shower',actionId:'bath'});
  f.setTime(bath.life.current.arrivalAt);await f.world.tick();await f.invoke('cancel');
  assert.deepEqual(await today(),['在书房用了一会儿电脑']);
  await finish('bathroom.shower','bath');
  await finish('bedroom.bed','sleep');
  assert.deepEqual(await today(),['在卧室睡了一觉','泡了个澡','在书房用了一会儿电脑']);
  f.setTime(f.now()+3*hour);await f.world.brain.report();
  assert.equal(sent.length,0);
  f.setTime(Date.UTC(2030,0,2,18));await f.world.brain.report();
  assert.equal(sent.length,1);assert.equal(sent[0].type,'coo-home.life');
});

test('one daily moment waits two hours while startup history and cancelled activities stay out',async()=>{
  const f=fixture();await f.world.start();await f.invoke('settings',{autonomy:false});
  const watch=await f.invoke('command',{itemId:'living.tv',actionId:'tv'});assert.ok(watch.life.current);
  await f.invoke('cancel');assert.deepEqual(f.world.homeView().moments,[]);
  const another=await f.invoke('command',{itemId:'living.tv',actionId:'tv'});f.setTime(another.life.current.endsAt+1);await f.world.tick();
  assert.equal(f.world.homeView().moments[0].text,'在客厅看了电视');
  f.setTime(f.now()+49*3600000);await f.world.tick();assert.deepEqual(f.world.homeView().moments,[]);await f.world.stop();
  let now=Date.UTC(2026,0,2,9);const sent=[],moments=[{id:'task-1',kind:'read',at:now-86400000,text:'旧记录'}];
  const brain=new HomeBrain({clock:()=>now,timezone:'UTC',store:memory(),host:{pushEvent:async e=>sent.push(e)},context:()=>({moments})});
  await brain.start();moments.push({id:'task-2',kind:'tv',at:now,text:'在客厅看了电视'});
  now+=2*3600000-1;await brain.report();assert.equal(sent.length,0);
  now++;await brain.report();assert.equal(sent.length,1);assert.doesNotMatch(sent[0].text,/旧记录/);
  await brain.stop();
});

test('a paused host receives one pending summary across two batches',async()=>{
  let now=Date.UTC(2026,0,2,12);const events=[],queue=new Set(),stored=new Map();
  const host={pushEvent:async e=>{const cursor=stored.size+1;stored.set(cursor,e);queue.add(cursor);return{cursor};},
    withdrawPending:async cursor=>queue.delete(cursor),store:{range:()=>[],get:cursor=>stored.get(cursor)}};
  const brain=new HomeBrain({clock:()=>now,timezone:'UTC',store:memory(),host,context:()=>({garden:{events,plots:[]}})});
  await brain.start();
  for(const cropId of ['tomato','carrot']){
    events.push({id:'harvest-'+cropId,at:now,kind:'harvest',cropId});await brain.report();now+=16*60000;
  }
  assert.deepEqual([...queue],[2]);assert.match(stored.get(2).text,/胡萝卜/);assert.match(stored.get(2).text,/番茄/);await brain.stop();
});

test('future chat and brain versions block writes and preserve all original files',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'home-chat-save-'));t.after(async()=>{assert.equal(dirname(resolve(dir)),resolve(tmpdir()));assert.ok(basename(dir).startsWith('home-chat-save-'));await rm(dir,{recursive:true,force:true});});
  await mkdir(join(dir,'coo-home'));
  for(const [name,validator] of [['chat',normalizeChat],['brain',normalizeBrain]]){
    const file=join(dir,'coo-home',`${name}.json`),original=JSON.stringify({version:99,fixture:'preserve'});await writeFile(file,original);const store=new HomeStore(dir,{name});
    await assert.rejects(store.load(validator),error=>error.code==='HOME_SAVE_UNSUPPORTED');await assert.rejects(store.save({version:1}));assert.equal(await readFile(file,'utf8'),original);
  }
});
