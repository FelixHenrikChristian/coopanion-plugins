import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, cp } from 'node:fs/promises';
import { canonicalAction } from '../../src/activities.js';
import { wishInfo } from '../../src/wishes.js';
import { join } from 'node:path';

// Only the isolated copy of the World runs on a controllable clock. Core,
// event delivery, the desktop receiver and model tool dispatch run normally.
export async function installReportFixture(root, target, clockFile) {
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  await mkdir(target, { recursive: true });
  for (const part of ['src', 'web', 'data', 'describe.json', 'prompts', 'assets'])
    await cp(join(root, part), join(target, part), { recursive: true });
  manifest.main = manifest.exports = './fixture.js';
  await writeFile(join(target, 'package.json'), JSON.stringify(manifest));
  await writeFile(clockFile, String(Date.UTC(2026, 0, 2, 12)));
  await writeFile(
    join(target, 'fixture.js'),
    `import world,{CooHomeWorld} from './src/index.js';
import {readFileSync} from 'node:fs';
export default {...world,create(ctx){return new CooHomeWorld(Object.assign(Object.create(ctx),{timezone:'UTC'}),{clock:()=>Number(readFileSync(${JSON.stringify(clockFile)},'utf8'))});}};`
  );
}

export async function verifyHostChatReport({
  provider,
  invoke,
  json,
  origin,
  stream,
  feed,
  original,
  until,
  clockFile,
}) {
  let now = Number(await readFile(clockFile, 'utf8'));
  async function advance(time) {
    now = time;
    await writeFile(clockFile, String(now));
    await until(async () => (await invoke('status')).life.now === now, 'World advanced');
  }
  async function finish(method, args) {
    const state = await invoke(method, [args]);
    const task = state.life.current;
    assert.ok(task);
    await advance(task.endsAt + 1);
    assert.ok(
      (await invoke('status')).life.recent.some(r => r.id === task.id && r.outcome === 'completed')
    );
  }
  const history = async source =>
    (await json(origin, '/api/events?source=' + source + '&limit=1000&archive=1')).events;
  async function expectSpeech(type, match, spoken, planId = type) {
    const event = await until(
      async () => (await history('coo-home')).find(e => e.type === type && match.test(e.text)),
      'Core stored ' + type
    );
    assert.match(event.text, match);
    await until(
      async () =>
        (await provider.audit()).some(
          r => r.kind === 'request' && r.plan === planId && !r.sessionId?.startsWith('coo-home/')
        ),
      'Core desktop model turn'
    );
    await until(
      async () =>
        (await history('desktop-pet')).some(
          e => e.meta?.kind === 'say' && e.meta.beats?.some(b => b.text === spoken)
        ),
      'Core speech event'
    );
    await until(
      () => original.values.some(m => m.t === 'say' && JSON.stringify(m).includes(spoken)),
      'desktop speech bubble payload'
    );
    return event.senderKey;
  }
  async function plan(type, match, text) {
    await provider.plan({
      id: type,
      match,
      steps: [
        { calls: [{ id: type + '-say', name: 'pet_say', args: { script: text } }] },
        { text: 'Done.' },
      ],
    });
  }
  const privateMarker = 'NEUTRAL_PRIVATE_HOME_HISTORY';
  await provider.plan({ id: 'private-home-chat', steps: [{ text: 'Neutral private reply.' }] });
  await invoke('chatSend', [{ text: privateMarker, clientId: 'home-private-report-test' }]);
  await until(
    async () => (await invoke('status')).chat.job?.status === 'done',
    'private home history'
  );
  feed.send(JSON.stringify({ type: 'presence', visible: false }));
  await invoke('brainSettings', [{ aiEnabled: false, desktopReports: true, dailyReports: 4 }]);
  await json(origin, '/api/run/resume', {});
  const invitation = '两块菜畦的小葱都成熟了，要我去收吗？';
  await plan('coo-home.garden', '家园菜园近况', invitation);
  for (const itemId of ['plot-7', 'plot-8']) {
    await finish('command', { itemId, actionId: 'sow', cropId: 'spring-onion' });
    await finish('command', { itemId, actionId: 'water' });
  }
  const ready = (await invoke('status')).life.garden.plots.slice(-2).map(p => p.readyAt);
  await advance(Math.max(...ready) + 60001);
  const senderKey = await expectSpeech('coo-home.garden', /2 块菜畦的小葱已成熟/, invitation);
  const offer = (await history('coo-home')).find(e => e.senderKey === senderKey).meta.harvestOffer;
  assert.deepEqual(offer.plots.map(p => p.itemId).sort(), ['plot-7', 'plot-8']);
  const desktop = stream(
    origin.replace('http:', 'ws:') + '/ws/providers/world%3Adesktop-pet/panels/chat'
  );
  await until(() => desktop.readyState === WebSocket.OPEN, 'official desktop reply channel');
  await provider.plan({
    id: 'coo-home.accept-harvest',
    match: '去吧',
    steps: [
      {
        calls: [
          {
            id: 'accept-ripe-plots',
            name: 'coo_home_offer',
            args: { decision: 'accept_harvest', offerId: offer.id },
          },
        ],
      },
      { text: '我这就去菜畦。' },
    ],
  });
  desktop.send(JSON.stringify({ t: 'send', id: 'confirm-garden-invitation', text: '去吧' }));
  await until(
    async () => (await invoke('status')).life.current?.harvestCropId === 'spring-onion',
    'desktop response starts harvest'
  );
  const coins = (await invoke('status')).life.wallet.balance;
  for (const plot of offer.plots) {
    const { current } = (await invoke('status')).life;
    assert.equal(current.itemId, plot.itemId);
    await advance(current.endsAt + 1);
  }
  const harvested = (await invoke('status')).life;
  assert.equal(harvested.inventory.items.find(i => i.id === 'spring-onion').quantity, 24);
  assert.equal(harvested.wallet.balance, coins);
  const harvestSpeech = '刚收好两畦小葱，带回家了。';
  await plan('coo-home.harvest', '小葱已采收', harvestSpeech);
  await advance(now + 16 * 60_000);
  await expectSpeech('coo-home.garden', /小葱已采收/, harvestSpeech, 'coo-home.harvest');
  await plan('coo-home.life', '家园生活片段', '今天去灯乃庭喝了焙茶，也在家看了电视。');
  await finish('commerce', {
    kind: 'tea',
    lines: [{ itemId: 'tea-hojicha', quantity: 1 }],
    requestId: now + ':fixture-teahouse',
  });
  await finish('command', { itemId: 'living.tv', actionId: 'tv' });
  await advance(now + 15 * 60000);
  await expectSpeech('coo-home.life', /焙茶/, '今天去灯乃庭喝了焙茶，也在家看了电视。');
  const events = await history('coo-home');
  assert.match(events.find(e => e.type === 'coo-home.life').text, /看了电视/);
  assert.ok(!JSON.stringify(events).includes(privateMarker));
  for (const row of (await provider.audit()).filter(
    r => r.kind === 'request' && r.plan?.startsWith('coo-home.')
  ))
    assert.ok(!JSON.stringify(row.input).includes(privateMarker));
  assert.equal((await invoke('status')).brain.usage.reports, 3);
  // Start a new local day with the panel hidden. Only the host timer advances
  // this lunch: no panel status RPC, task commands or home model calls.
  await advance(Date.UTC(2026, 0, 3, 12));
  await invoke('settings', [{ autonomy: true }]);
  const lunch = '午饭是我在家里做的。';
  await writeFile(clockFile, String(now + 10 * 60000));
  await until(
    async () =>
      (await invoke('todayJournal')).entries.some(row => row.text.includes('在餐桌吃了午饭')),
    'hidden lunch recorded'
  );
  assert.equal((await history('coo-home')).filter(e => e.type === 'coo-home.life').length, 1);
  await invoke('settings', [{ autonomy: false }]);
  await plan('coo-home.lunch', '在餐桌吃了午饭', lunch);
  now = Date.UTC(2026, 0, 3, 18);
  await writeFile(clockFile, String(now));
  await expectSpeech('coo-home.life', /在厨房准备了午饭.*在餐桌吃了午饭/, lunch, 'coo-home.lunch');
  assert.equal((await invoke('status')).brain.usage.calls, 0);

  // Let the dinner routine finish first. No manual order or home-planning
  // model call prompts the desktop invitation.
  await json(origin, '/api/run/pause', {});
  await invoke('settings', [{ autonomy: true }]);
  await advance(Date.UTC(2026, 0, 3, 18, 12));
  await advance(Date.UTC(2026, 0, 3, 19, 25));
  const wishEvent = await until(
    async () => (await history('coo-home')).find(e => e.meta?.wishOffer),
    'Core stored a personal wish'
  );
  const { id: offerId, itemId, actionId, question } = wishInfo(wishEvent.meta.wishOffer);
  assert.doesNotMatch(wishEvent.text, /一起|陪我/);
  // Even if the proactive model calls the tool while composing its question,
  // only a subsequent desktop input can answer the invitation.
  await provider.plan({
    id: 'coo-home.wish',
    match: '家园心愿',
    steps: [
      {
        calls: [
          {
            id: 'premature-wish-approval',
            name: 'coo_home_offer',
            args: { decision: 'accept_wish', offerId },
          },
        ],
      },
      { calls: [{ id: 'ask-about-wish', name: 'pet_say', args: { script: question } }] },
      { text: 'Done.' },
    ],
  });
  await json(origin, '/api/run/resume', {});
  await expectSpeech('coo-home.life', /家园心愿/, question, 'coo-home.wish');
  const automaticTurn = (await provider.audit()).find(
    r => r.kind === 'request' && r.plan === 'coo-home.wish' && r.index === 1
  );
  assert.match(JSON.stringify(automaticTurn?.input ?? []), /还没有收到心愿之后的桌面答复/);
  const before = (await invoke('status')).life;
  assert.ok(
    !(
      before.current?.source === 'manual' && canonicalAction(before.current?.actionId) === actionId
    ),
    'An invitation cannot accept itself'
  );
  await provider.plan({
    id: 'coo-home.accept-wish',
    match: '好呀',
    steps: [
      {
        calls: [
          {
            id: 'accept-wish-invitation',
            name: 'coo_home_offer',
            args: { decision: 'accept_wish', offerId },
          },
        ],
      },
      { text: '好，我这就去。' },
    ],
  });
  desktop.send(JSON.stringify({ t: 'send', id: 'confirm-wish-invitation', text: '好呀' }));
  const accepted = await until(async () => {
    const { current } = (await invoke('status')).life;
    return (
      current?.itemId === itemId &&
      canonicalAction(current?.actionId) === actionId &&
      current.source === 'manual' &&
      current
    );
  }, 'desktop reply starts the approved wish');
  await advance(accepted.arrivalAt + 1);
  const doing = (await invoke('status')).life;
  assert.equal(doing.current.phase, 'acting');
  assert.equal(doing.current.id, accepted.id);
  await advance(accepted.endsAt + 1);
  const completed = (await invoke('status')).life;
  assert.ok(completed.recent.some(r => r.id === accepted.id && r.outcome === 'completed'));
  if (actionId === 'sow') {
    assert.equal(canonicalAction(completed.current?.actionId), 'water');
    assert.equal(completed.current.itemId, itemId);
    await advance(completed.current.endsAt + 1);
    const watered = (await invoke('status')).life;
    assert.equal(watered.garden.plots.find(plot => plot.id === itemId).stage, 'seedling');
    assert.equal(watered.wallet.balance, before.wallet.balance);
  }
  assert.equal((await invoke('status')).brain.usage.calls, 0);
  await invoke('settings', [{ autonomy: false }]);
  await json(origin, '/api/run/pause', {});
  return {
    senderKey,
    hiddenWithAIOff: true,
    autonomousLunchToDesktop: true,
    combinedRipeBeds: 2,
    completedTeaAndTelevision: true,
    replyHarvestedOriginalPlots: true,
    personalWishSpoken: true,
    desktopReplyStartedWish: true,
    coreEvents: true,
    desktopModelTurns: true,
    speechBubblesReceived: true,
  };
}
