import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,cp} from 'node:fs/promises';
import {join} from 'node:path';

// Only the isolated copy of the World runs on a controllable clock. Core,
// event delivery, the desktop receiver and model tool dispatch run normally.
export async function installReportFixture(root,target,clockFile){
  const manifest=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
  await mkdir(target,{recursive:true});
  for(const part of ['src','web','data','describe.json','prompts','assets'])await cp(join(root,part),join(target,part),{recursive:true});
  manifest.main=manifest.exports='./fixture.js';
  await writeFile(join(target,'package.json'),JSON.stringify(manifest));
  await writeFile(clockFile,String(Date.UTC(2026,0,2,12)));
  await writeFile(join(target,'fixture.js'),`import world,{CooHomeWorld} from './src/index.js';
import {readFileSync} from 'node:fs';
export default {...world,create(ctx){return new CooHomeWorld(Object.assign(Object.create(ctx),{timezone:'UTC'}),{clock:()=>Number(readFileSync(${JSON.stringify(clockFile)},'utf8'))});}};`);
}

export async function verifyHostChatReport({provider,invoke,json,origin,feed,original,until,clockFile}){
  let now=Number(await readFile(clockFile,'utf8'));
  async function advance(time){now=time;await writeFile(clockFile,String(now));await until(async()=>(await invoke('status')).life.now===now,'World advanced');}
  async function finish(method,args){
    const state=await invoke(method,[args]);const task=state.life.current;
    assert.ok(task);await advance(task.endsAt+1);
    assert.ok((await invoke('status')).life.recent.some(r=>r.id===task.id&&r.outcome==='completed'));
  }
  const history=async(source)=>(await json(origin,'/api/events?source='+source+'&limit=1000&archive=1')).events;
  async function expectSpeech(type,match,spoken,planId=type){
    const event=await until(async()=>(await history('coo-home')).find(e=>e.type===type&&match.test(e.text)),'Core stored '+type);
    assert.match(event.text,match);
    await until(async()=>(await provider.audit()).some(r=>r.kind==='request'&&r.plan===planId&&!r.sessionId?.startsWith('coo-home/')),'Core desktop model turn');
    await until(async()=>(await history('desktop-pet')).some(e=>e.meta?.kind==='say'&&e.meta.beats?.some(b=>b.text===spoken)),'Core speech event');
    await until(()=>original.values.some(m=>m.t==='say'&&JSON.stringify(m).includes(spoken)),'desktop speech bubble payload');
    return event.senderKey;
  }
  async function plan(type,match,text){await provider.plan({id:type,match,steps:[{calls:[{id:type+'-say',name:'pet_say',args:{script:text}}]},{text:'Done.'}]});}
  const privateMarker='NEUTRAL_PRIVATE_HOME_HISTORY';
  await provider.plan({id:'private-home-chat',steps:[{text:'Neutral private reply.'}]});
  await invoke('chatSend',[{text:privateMarker,clientId:'home-private-report-test'}]);
  await until(async()=>(await invoke('status')).chat.job?.status==='done','private home history');
  feed.send(JSON.stringify({type:'presence',visible:false}));
  await invoke('brainSettings',[{aiEnabled:false,desktopReports:true,dailyReports:4}]);
  await json(origin,'/api/run/resume',{});
  await plan('coo-home.garden','家园菜园近况','两块菜畦的小葱都成熟了。');
  for(const itemId of ['plot-7','plot-8']){
    await finish('command',{itemId,actionId:'sow',cropId:'spring-onion'});
    await finish('command',{itemId,actionId:'water'});
  }
  const ready=(await invoke('status')).life.garden.plots.slice(-2).map(p=>p.readyAt);
  await advance(Math.max(...ready)+60001);
  const senderKey=await expectSpeech('coo-home.garden',/2 块菜畦的小葱已成熟/,'两块菜畦的小葱都成熟了。');
  await plan('coo-home.life','家园生活片段','今天去灯乃庭喝了焙茶，也在家看了电视。');
  await finish('commerce',{kind:'tea',lines:[{itemId:'tea-hojicha',quantity:1}],requestId:now+':fixture-teahouse'});
  await finish('command',{itemId:'living.tv',actionId:'tv'});
  await advance(now+15*60000);
  await expectSpeech('coo-home.life',/焙茶/,'今天去灯乃庭喝了焙茶，也在家看了电视。');
  const events=await history('coo-home');assert.match(events.find(e=>e.type==='coo-home.life').text,/看了电视/);
  assert.ok(!JSON.stringify(events).includes(privateMarker));
  for(const row of (await provider.audit()).filter(r=>r.kind==='request'&&r.plan?.startsWith('coo-home.')))assert.ok(!JSON.stringify(row.input).includes(privateMarker));
  assert.equal((await invoke('status')).brain.usage.reports,2);
  // Start a new local day with the panel hidden. Only the host timer advances
  // this lunch: no panel status RPC, task commands or home model calls.
  await advance(Date.UTC(2026,0,3,12));
  await invoke('settings',[{autonomy:true}]);
  const lunch='我刚在家做好午饭，在餐桌上吃完了。';
  await plan('coo-home.lunch','在餐桌吃了午饭',lunch);
  await writeFile(clockFile,String(now+10*60000));
  await expectSpeech('coo-home.life',/在厨房准备了午饭.*在餐桌吃了午饭/,lunch,'coo-home.lunch');
  assert.equal((await invoke('status')).brain.usage.calls,0);
  await invoke('settings',[{autonomy:false}]);
  now+=10*60000;
  await json(origin,'/api/run/pause',{});
  return {senderKey,hiddenWithAIOff:true,autonomousLunchToDesktop:true,combinedRipeBeds:2,completedTeaAndTelevision:true,coreEvents:true,desktopModelTurns:true,speechBubblesReceived:true};
}
