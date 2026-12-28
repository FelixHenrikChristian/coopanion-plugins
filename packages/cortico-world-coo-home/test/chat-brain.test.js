import { getTool } from './fixtures/tools.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join, dirname, resolve, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { CooHomeWorld } from '../src/index.js';
import { HomeBrain, normalizeBrain } from '../src/brain.js';
import { HomeStore } from '../src/storage.js';
import { normalizeChat } from '../src/chat.js';

const copy = structuredClone;
function memory() {
  let saved = null;
  return {
    recovery: 'new',
    load: async validate => (saved ? validate(saved) : null),
    save: async value => {
      saved = copy(value);
    },
    read: () => copy(saved),
    flush: async () => {},
  };
}
function deferred() {
  let resolve;
  const promise = new Promise(done => {
    resolve = done;
  });
  return { promise, resolve };
}
async function until(fn) {
  for (let i = 0; i < 500; i++) {
    const value = fn();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 2));
  }
  throw Error('Fixture did not settle');
}
function fixture({
  run = async () => ({ text: 'Neutral fixture reply', records: [] }),
  bridgeStart = async () => {},
  chatStorage = memory(),
} = {}) {
  let now = Date.UTC(2026, 0, 2),
    calls = 0,
    closed = 0;
  const storage = memory(),
    brainStorage = memory();
  const world = new CooHomeWorld(
    { botDir: 'isolated-fixture', timezone: 'UTC' },
    {
      storage,
      chatStorage,
      brainStorage,
      clock: () => now,
      modelFactory: () => ({
        run: async options => {
          calls++;
          return run(options);
        },
        close: async () => {
          closed++;
          return true;
        },
      }),
      bridgeFactory: () => ({
        start: bridgeStart,
        stop: async () => {},
        snapshot: () => ({ connected: false, descriptor: null }),
      }),
    }
  );
  return {
    world,
    storage,
    chatStorage,
    brainStorage,
    setTime: value => {
      now = value;
    },
    now: () => now,
    calls: () => calls,
    closed: () => closed,
    invoke: (method, ...args) => world.webUi().invoke('home', method, args),
  };
}

test('chat acknowledgements are durable, duplicate client IDs do not rerun, and history is independent', async () => {
  const held = deferred();
  const f = fixture({
    run: async () => {
      await held.promise;
      return { text: 'Neutral result', records: [] };
    },
  });
  await f.world.start();
  const first = await f.invoke('chatSend', { text: 'Hello fixture', clientId: 'fixture-1' });
  assert.equal(first.phase, 'chat');
  assert.equal(first.chat.job.status, 'running');
  assert.equal(f.chatStorage.read().turns[0].id, first.jobId);
  const duplicate = await f.invoke('chatSend', { text: 'Hello fixture', clientId: 'fixture-1' });
  assert.equal(duplicate.jobId, first.jobId);
  assert.equal(f.calls(), 1);
  const before = f.world.life.state.updatedAt;
  f.setTime(before + 2000);
  await f.world.tick();
  assert.equal(f.world.life.state.updatedAt, before + 2000);
  assert.equal(f.storage.read().turns, undefined);
  held.resolve();
  await until(() => f.world.chat.snapshot().job.status === 'done');
  await f.world.stop();
  await f.world.start();
  assert.equal(f.world.chat.snapshot().messages.at(-1).text, 'Neutral result');
  assert.equal(f.calls(), 1);
  const revision = f.world.chat.snapshot().revision;
  await f.invoke('chatClear');
  assert.ok(f.world.chat.snapshot().revision > revision);
  assert.equal(f.world.chat.snapshot().messages.length, 0);
  await f.invoke('chatSend', { text: 'Hello fixture', clientId: 'fixture-1' });
  assert.equal(f.calls(), 1);
  await f.world.stop();
});

test('a follow-up remembers the conversation and the action receipt after a large garden and furniture query', async () => {
  let rawRecords, nextInput;
  const f = fixture({
    run: async ({ records, tools }) => {
      if (rawRecords) {
        nextInput = records;
        return { text: 'Neutral follow-up.', records: [] };
      }
      rawRecords = [];
      // The streamlined furniture list is smaller. Include a second real catalog
      // lookup so this test still crosses the large-tool-history threshold.
      for (const args of [
        { view: 'catalog' },
        { view: 'status' },
        { view: 'catalog' },
        { operation: 'command', itemId: 'living.tv', actionId: 'tv' },
      ]) {
        const name = args.view ? 'coo_home_inspect' : 'coo_home_act';
        const call_id =
          'call_' +
          (args.view ?? args.operation) +
          (args.view === 'catalog' ? rawRecords.length : '');
        const { text: output } = await getTool(tools, name).handler(args, {
          role: 'worlds.coo-home',
          callId: call_id,
        });
        rawRecords.push(
          {
            version: 2,
            item: {
              type: 'function_call',
              name,
              call_id,
              arguments: JSON.stringify(args),
            },
            context: {},
          },
          { version: 2, item: { type: 'function_call_output', call_id, output }, context: {} }
        );
      }
      rawRecords.push({
        version: 2,
        item: {
          type: 'message',
          role: 'assistant',
          content: [{ type: 'output_text', text: 'Neutral TV acknowledgement.' }],
        },
        context: {},
      });
      return { text: 'Neutral TV acknowledgement.', records: rawRecords };
    },
  });
  await f.world.start();
  for (let i = 0; i < 168; i++) {
    f.setTime(f.now() + 3600000);
    f.world.life.advance(f.now(), { visible: false, withSnapshot: false });
  }
  await f.invoke('chatSend', {
    text: 'Neutral request for television.',
    clientId: 'neutral-large-turn',
  });
  await Promise.all([...f.world.chat.pending]);
  assert.ok(JSON.stringify(rawRecords).length > 60000);
  const first = f.chatStorage.read();
  assert.ok(Buffer.byteLength(JSON.stringify(first)) < 8000);
  await f.world.stop();
  // An older, valid save still contains every large tool result. Reopen it
  // normally and keep its dialogue, action receipt and client ID.
  first.turns[0].records = rawRecords;
  await f.chatStorage.save(first);
  await f.world.start();
  const duplicate = await f.invoke('chatSend', { text: 'repeat', clientId: 'neutral-large-turn' });
  assert.equal(duplicate.jobId, 'chat-1');
  await f.invoke('chatSend', { text: 'What was the last request?', clientId: 'neutral-followup' });
  await Promise.all([...f.world.chat.pending]);
  assert.equal(f.world.chat.snapshot().job.status, 'done');
  const dialogue = nextInput
    .filter(row => row.item.type === 'message')
    .map(row => row.item.content[0].text);
  assert.deepEqual(dialogue, [
    'Neutral request for television.',
    'Neutral TV acknowledgement.',
    'What was the last request?',
  ]);
  assert.match(
    JSON.parse(
      nextInput.find(
        row => row.item.type === 'function_call_output' && row.item.call_id === 'call_command'
      ).item.output
    ).taskId,
    /^task-/
  );
  assert.ok(Buffer.byteLength(JSON.stringify(nextInput)) < 8000);
  await f.world.stop();
});

test('stop waits for the in-flight chat abort and closes the model resource', async () => {
  const entered = deferred();
  let aborted = false;
  const f = fixture({
    run: async ({ signal }) => {
      entered.resolve();
      await new Promise(resolve =>
        signal.addEventListener(
          'abort',
          () => {
            aborted = true;
            setTimeout(resolve, 15);
          },
          { once: true }
        )
      );
      return { text: 'late reply', records: [] };
    },
  });
  await f.world.start();
  await f.invoke('chatSend', { text: 'Wait fixture', clientId: 'wait' });
  await entered.promise;
  await f.world.stop();
  assert.equal(aborted, true);
  assert.equal(f.world.chat.pending.size, 0);
  assert.equal(f.world.chat.snapshot().job.status, 'cancelled');
  assert.equal(f.closed(), 1);
  assert.equal(f.world.shutdownVerification()[2].status, 'verified-ended');
});

test('start followed by stop while the watcher is opening leaves no timer or live state', async () => {
  const entered = deferred(),
    release = deferred();
  const f = fixture({
    bridgeStart: async () => {
      entered.resolve();
      await release.promise;
    },
  });
  const starting = f.world.start();
  await entered.promise;
  const stopping = f.world.stop();
  release.resolve();
  await Promise.all([starting, stopping]);
  assert.equal(f.world.started, false);
  assert.equal(f.world.timer, null);
  assert.equal(f.world.bridge, null);
  assert.equal(f.world.chat.started, false);
});

test('a late chat cannot replace a newer manual task, including while its initial save is pending', async () => {
  const saving = deferred(),
    release = deferred(),
    base = memory();
  let pauseSave = false,
    toolResult;
  const chatStorage = {
    ...base,
    save: async value => {
      if (pauseSave && value.turns.at(-1)?.status === 'running') {
        pauseSave = false;
        saving.resolve();
        await release.promise;
      }
      await base.save(value);
    },
  };
  const f = fixture({
    chatStorage,
    run: async ({ tools, signal }) => {
      toolResult = await getTool(tools, 'coo_home_act').handler(
        { operation: 'command', itemId: 'living.sofa', actionId: 'sit' },
        { signal, callId: 'old-chat-action' }
      );
      return { text: 'The newer request takes priority.', records: [] };
    },
  });
  await f.world.start();
  pauseSave = true;
  const sending = f.invoke('chatSend', { text: 'Please sit', clientId: 'late-chat' });
  await saving.promise;
  const manual = await f.invoke('command', { itemId: 'study.laptop', actionId: 'type' });
  release.resolve();
  await sending;
  await until(() => f.world.chat.snapshot().job.status === 'done');
  assert.equal(toolResult.failed, true);
  assert.match(JSON.parse(toolResult.text).error, /更新的手动操作/);
  assert.equal(f.world.life.state.current.id, manual.life.current.id);
  await f.world.stop();
});

test('a chat can issue its own consecutive commands; desktop tool receipts survive reload without rerunning', async () => {
  const receipts = [];
  const f = fixture({
    run: async ({ tools, signal }) => {
      receipts.push(
        await getTool(tools, 'coo_home_act').handler(
          { operation: 'command', itemId: 'living.sofa', actionId: 'sit' },
          { signal, callId: 'one' }
        )
      );
      receipts.push(
        await getTool(tools, 'coo_home_act').handler(
          { operation: 'command', itemId: 'study.laptop', actionId: 'type', enqueue: true },
          { signal, callId: 'two' }
        )
      );
      return { text: 'Two tasks queued.', records: [] };
    },
  });
  await f.world.start();
  await f.invoke('chatSend', { text: 'Two activities', clientId: 'two-tasks' });
  await until(() => f.world.chat.snapshot().job.status === 'done');
  assert.equal(JSON.parse(receipts[0].text).outcome, 'accepted');
  assert.equal(JSON.parse(receipts[1].text).outcome, 'queued');
  const args = { operation: 'command', itemId: 'living.sofa', actionId: 'sit' },
    ctx = { role: 'fixture-main', round: 7, callId: 'same-call' };
  const first = JSON.parse(
      (await getTool(f.world.tools(), 'coo_home_act').handler(args, ctx)).text
    ),
    counter = f.world.life.state.counter;
  await f.world.stop();
  await f.world.start();
  const replay = JSON.parse(
    (await getTool(f.world.tools(), 'coo_home_act').handler(args, ctx)).text
  );
  assert.equal(replay.duplicate, true);
  assert.equal(replay.taskId, first.taskId);
  assert.equal(f.world.life.state.counter, counter);
  const next = JSON.parse(
    (await getTool(f.world.tools(), 'coo_home_act').handler(args, { ...ctx, round: 8 })).text
  );
  assert.notEqual(next.taskId, first.taskId);
  const controller = new AbortController();
  controller.abort();
  const denied = await getTool(f.world.tools(), 'coo_home_act').handler(
    { operation: 'cancel' },
    { signal: controller.signal }
  );
  assert.equal(denied.failed, true);
  assert.equal(f.world.life.state.current.id, next.taskId);
  await f.world.stop();
});

test('AI request budget is durable per respond, and different plans may reuse a provider call id', async () => {
  const f = fixture({
    run: async ({ beforeRespond, tools, signal }) => {
      await beforeRespond();
      await getTool(tools, 'coo_home_act').handler(
        { operation: 'command', itemId: 'living.sofa', actionId: 'sit' },
        { signal, callId: 'call_0' }
      );
      await beforeRespond();
      return { text: 'Plan accepted', records: [], calls: 2 };
    },
  });
  await f.world.start();
  // Let lunch finish; optional AI plans run during unstructured daytime.
  f.setTime(Date.UTC(2026, 0, 2, 12, 20));
  await f.world.tick();
  await f.invoke('brainSettings', {
    aiEnabled: true,
    intervalMinutes: 5,
    dailyCalls: 4,
    desktopReports: false,
  });
  f.setTime(f.now() + 6000);
  await f.world.tick();
  await until(() => f.world.brain.job?.status === 'done');
  const first = f.world.life.state.current.id;
  assert.equal(f.world.life.state.current.source, 'autonomous');
  assert.equal(f.world.brain.state.usage.calls, 2);
  assert.equal(f.brainStorage.read().usage.calls, 2);
  f.setTime(f.world.brain.state.nextPlanAt + 1);
  await f.world.tick();
  await until(() => f.world.brain.job?.status === 'done' && f.world.brain.state.usage.calls === 4);
  assert.notEqual(f.world.life.state.current.id, first);
  f.setTime(f.world.brain.state.nextPlanAt + 1);
  await f.world.tick();
  await until(() => f.world.brain.job?.status === 'error');
  assert.equal(f.world.brain.state.usage.calls, 4);
  await f.world.stop();
});

test('legacy delivery drafts and stale invitations do not block loading the brain', async () => {
  const store = memory();
  const brain = new HomeBrain({ store, timezone: 'UTC' });
  await brain.start();
  await brain.stop();
  const raw = store.read();
  raw.outbox = { id: 'obsolete', eventIds: null };
  raw.seen = [null, 'harvest', 'harvest'];
  raw.tvOffer = { id: 'invalid' };
  raw.harvestOffer = { plots: [] };
  raw.lastTvInviteAt = raw.sharingSince;
  delete raw.lastWishAt;
  const restored = normalizeBrain(raw);
  assert.equal(Object.hasOwn(restored, 'outbox'), false);
  assert.deepEqual(restored.seen, ['harvest']);
  assert.equal(restored.wishOffer, null);
  assert.equal(restored.harvestOffer, null);
  assert.equal(restored.lastWishAt, raw.sharingSince);
  raw.tvOffer = {
    id: 'tv-00000000000000000000',
    issuedAt: raw.sharingSince,
    expiresAt: raw.sharingSince + 60000,
    manualUntil: 0,
  };
  assert.equal(normalizeBrain(raw).wishOffer.key, 'tv');
});

test('routine breakfast waits until evening and concurrent reports share one delivery', async t => {
  let now = Date.UTC(2030, 0, 2, 6);
  const moments = [];
  const sent = [];
  const brain = new HomeBrain({
    clock: () => now,
    timezone: 'UTC',
    store: memory(),
    context: () => ({ moments }),
    host: { pushEvent: async event => sent.push(event) },
  });
  await brain.start();
  t.after(() => brain.stop());
  moments.push(
    {
      id: 'task-1',
      at: now,
      kind: 'cook',
      text: '准备了早餐',
      source: 'autonomous',
      routine: true,
    },
    {
      id: 'task-2',
      at: now + 60000,
      kind: 'eat',
      text: '吃了早餐',
      source: 'autonomous',
      routine: true,
    }
  );
  now = Date.UTC(2030, 0, 2, 8);
  await brain.report();
  now = Date.UTC(2030, 0, 2, 17, 59);
  await brain.report();
  assert.equal(sent.length, 0);
  now += 60000;
  await Promise.all([brain.report(), brain.report()]);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /准备了早餐.*吃了早餐/);
  assert.equal(brain.state.usage.reports, 1);
  assert.deepEqual(brain.state.lastTopics, ['cook', 'eat']);
});

test('a ripe batch and daytime highlights share a wake, skipping yesterday’s topics and duplicate kinds', async t => {
  let now = Date.UTC(2030, 0, 2, 9);
  const moments = [];
  const events = [];
  const plots = [];
  const sent = [];
  const brain = new HomeBrain({
    clock: () => now,
    timezone: 'UTC',
    store: memory(),
    context: () => ({ moments, garden: { events, plots } }),
    host: { pushEvent: async event => sent.push(event) },
  });
  await brain.start();
  t.after(() => brain.stop());
  brain.state.lastTopics = ['book'];
  for (const kind of ['recipe', 'teahouse', 'teahouse', 'book']) {
    moments.push({
      id: 'task-' + moments.length,
      at: now++,
      kind,
      text: kind,
      source: 'autonomous',
    });
  }
  for (const id of ['plot-1', 'plot-2']) {
    const plot = { id, stage: 'ripe', cropId: 'tomato', cycle: 1 };
    plots.push(plot);
    events.push({
      id: 'ripe-' + id,
      at: now,
      kind: 'ripe',
      plotId: id,
      cropId: plot.cropId,
      cycle: 1,
    });
    now += 30_000;
    await brain.report();
  }
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /2 块菜畦.*recipe.*teahouse/);
  assert.doesNotMatch(sent[0].text, /book/);
  assert.deepEqual(brain.state.lastTopics, ['recipe', 'teahouse']);
  assert.equal(brain.state.lastDailyAt, now);
  assert.equal(brain.state.harvestOffer.plots.length, 2);
  assert.equal(brain.state.usage.reports, 1);
});

test('a single post-push save failure recovers from the archive without repeating a wake', async () => {
  let now = Date.UTC(2026, 0, 2, 12),
    failSave = false;
  const base = memory(),
    events = [],
    sent = [];
  const store = {
    ...base,
    save: async value => {
      if (failSave) throw Error('Fixture disk failure');
      await base.save(value);
    },
  };
  const host = {
    pushEvent: async (event, options) => {
      sent.push({ event, options });
      return { cursor: sent.length };
    },
    store: {
      range: async ({ senderKey }) =>
        sent
          .filter(value => value.event.senderKey === senderKey)
          .map(({ event }, i) => ({ ...event, cursor: i + 1 })),
    },
  };
  const options = {
    store,
    host,
    clock: () => now,
    timezone: 'UTC',
    context: () => ({ garden: { events } }),
    visible: () => false,
  };
  const brain = new HomeBrain(options);
  await brain.start();
  await brain.settings({ dailyReports: 1 });
  events.push({ id: 'garden:plot-1:1:ripe', at: now, kind: 'ripe', cropId: 'tomato' });
  await brain.report();
  assert.equal(sent.length, 0);
  now += 60_000;
  failSave = true;
  await assert.rejects(brain.report());
  assert.equal(sent[0].options.trigger, 'debounce');
  assert.equal(base.read().usage.reports, 0);
  assert.deepEqual(base.read().seen, []);
  failSave = false;
  await brain.stop();
  const restored = new HomeBrain(options);
  await restored.start(events);
  await restored.report();
  assert.equal(sent.length, 1);
  assert.match(sent[0].event.text, /番茄已成熟/);
  assert.equal(restored.state.usage.reports, 1);
  assert.equal(restored.state.pendingCursor, 1);
  assert.deepEqual(restored.state.seen, [events[0].id]);
  now += 15 * 60_000;
  events.push({ id: 'garden:plot-2:1:harvest', at: now, kind: 'harvest' });
  await restored.report();
  assert.equal(sent.length, 1);
  await restored.stop();
});

test('quiet hours merge stale ripe and harvest facts; daily chat has its own once-a-day limit', async () => {
  let now = Date.UTC(2026, 0, 2, 15); // 23:00 Shanghai
  const events = [],
    plots = [],
    moments = [],
    sent = [];
  const brain = new HomeBrain({
    clock: () => now,
    timezone: 'Asia/Shanghai',
    store: memory(),
    host: { pushEvent: async e => sent.push(e) },
    context: () => ({ garden: { events, plots }, moments }),
  });
  await brain.start();
  events.push({
    id: 'ripe-1',
    kind: 'ripe',
    plotId: 'plot-1',
    cycle: 1,
    cropId: 'tomato',
    at: now,
  });
  now += 60000;
  await brain.report();
  assert.equal(sent.length, 0);
  plots.push({ id: 'plot-1', stage: 'empty', cycle: 1 });
  events.push({ id: 'harvest-1', kind: 'harvest', cropId: 'tomato', at: now });
  now += 9 * 3600000;
  await brain.report();
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /番茄已采收/);
  assert.doesNotMatch(sent[0].text, /已成熟/);
  now += 15 * 60000;
  moments.push({ id: 'task-1', kind: 'teahouse', at: now, text: '在灯乃庭喝了焙茶' });
  await brain.report();
  assert.equal(sent.length, 1);
  moments.push({ id: 'task-2', kind: 'tv', at: now, text: '在客厅看了电视' });
  await brain.report();
  assert.equal(sent[1].type, 'coo-home.life');
  assert.match(sent[1].text, /焙茶/);
  assert.match(sent[1].text, /电视/);
  now += 3 * 3600000;
  moments.push({ id: 'task-3', kind: 'read', at: now, text: '读了一会儿书' });
  await brain.report();
  assert.equal(sent.length, 2);
  await brain.settings({ desktopReports: false });
  now += 24 * 3600000;
  await brain.report();
  assert.equal(sent.length, 2);
  await brain.stop();
});

test('the journal remembers completed everyday actions without a daytime wake-up', async t => {
  const hour = 3_600_000;
  const f = fixture(),
    sent = [];
  f.setTime(Date.UTC(2030, 0, 2, 9));
  await f.world.start({
    pushEvent: async event => {
      sent.push(event);
      return { cursor: sent.length };
    },
  });
  t.after(() => f.world.stop());
  await f.invoke('settings', { autonomy: false });
  const today = async () => (await f.invoke('todayJournal')).entries.map(entry => entry.text);
  const finish = async (itemId, actionId) => {
    const { life } = await f.invoke('command', { itemId, actionId });
    f.setTime(life.current.endsAt);
    await f.world.tick();
  };
  await finish('study.laptop', 'type');
  await finish('study.desk', 'desk');
  const bath = await f.invoke('command', { itemId: 'bathroom.shower', actionId: 'bath' });
  f.setTime(bath.life.current.arrivalAt);
  await f.world.tick();
  await f.invoke('cancel');
  assert.deepEqual(await today(), ['在书房用了一会儿电脑']);
  await finish('bathroom.shower', 'bath');
  await finish('bedroom.bed', 'sleep');
  assert.deepEqual(await today(), ['在卧室睡了一觉', '泡了个澡', '在书房用了一会儿电脑']);
  f.setTime(f.now() + 3 * hour);
  await f.world.brain.report();
  assert.equal(sent.length, 0);
  f.setTime(Date.UTC(2030, 0, 2, 18));
  await f.world.brain.report();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, 'coo-home.life');
});

test('one daily moment waits two hours while startup history and cancelled activities stay out', async () => {
  const f = fixture();
  await f.world.start();
  await f.invoke('settings', { autonomy: false });
  const watch = await f.invoke('command', { itemId: 'living.tv', actionId: 'tv' });
  assert.ok(watch.life.current);
  await f.invoke('cancel');
  assert.deepEqual(f.world.homeView().moments, []);
  const another = await f.invoke('command', { itemId: 'living.tv', actionId: 'tv' });
  f.setTime(another.life.current.endsAt + 1);
  await f.world.tick();
  assert.equal(f.world.homeView().moments[0].text, '在客厅看了电视');
  f.setTime(f.now() + 49 * 3600000);
  await f.world.tick();
  assert.deepEqual(f.world.homeView().moments, []);
  await f.world.stop();
  let now = Date.UTC(2026, 0, 2, 9);
  const sent = [],
    moments = [{ id: 'task-1', kind: 'read', at: now - 86400000, text: '旧记录' }];
  const brain = new HomeBrain({
    clock: () => now,
    timezone: 'UTC',
    store: memory(),
    host: { pushEvent: async e => sent.push(e) },
    context: () => ({ moments }),
  });
  await brain.start();
  moments.push({ id: 'task-2', kind: 'tv', at: now, text: '在客厅看了电视' });
  now += 2 * 3600000 - 1;
  await brain.report();
  assert.equal(sent.length, 0);
  now++;
  await brain.report();
  assert.equal(sent.length, 1);
  assert.doesNotMatch(sent[0].text, /旧记录/);
  await brain.stop();
});

test('a paused host receives one pending summary across two batches', async () => {
  let now = Date.UTC(2026, 0, 2, 12);
  const events = [],
    queue = new Set(),
    stored = new Map();
  const host = {
    pushEvent: async e => {
      const cursor = stored.size + 1;
      stored.set(cursor, e);
      queue.add(cursor);
      return { cursor };
    },
    withdrawPending: async cursor => queue.delete(cursor),
    store: { range: () => [], get: cursor => stored.get(cursor) },
  };
  const brain = new HomeBrain({
    clock: () => now,
    timezone: 'UTC',
    store: memory(),
    host,
    context: () => ({ garden: { events, plots: [] } }),
  });
  await brain.start();
  for (const cropId of ['tomato', 'carrot']) {
    events.push({ id: 'harvest-' + cropId, at: now, kind: 'harvest', cropId });
    await brain.report();
    now += 16 * 60000;
  }
  assert.deepEqual([...queue], [2]);
  assert.match(stored.get(2).text, /胡萝卜/);
  assert.match(stored.get(2).text, /番茄/);
  await brain.stop();
});

test('a queued garden and life report survives replacement, disconnection and restart', async () => {
  let now = Date.UTC(2026, 0, 2, 12),
    fail = false;
  const store = memory(),
    events = [],
    moments = [],
    archive = [],
    queue = new Set();
  const host = {
    store: {
      range: async ({ senderKey }) => archive.filter(row => row.senderKey === senderKey),
      get: async cursor => archive[cursor - 1],
    },
    withdrawPending: async cursor => queue.delete(cursor),
    pushEvent: async event => {
      if (fail) throw Error('Host disconnected');
      const row = { ...event, cursor: archive.length + 1 };
      archive.push(row);
      queue.add(row.cursor);
      return row;
    },
  };
  const options = {
    clock: () => now,
    timezone: 'UTC',
    store,
    host,
    context: () => ({ garden: { events }, moments }),
  };
  let brain = new HomeBrain(options);
  await brain.start();
  moments.push(
    { id: 'task-1', kind: 'teahouse', at: now, text: '在灯乃庭喝了焙茶' },
    { id: 'task-2', kind: 'tv', at: now, text: '在客厅看了电视' }
  );
  events.push({ id: 'harvest-1', kind: 'harvest', at: now, cropId: 'tomato' });
  await brain.report();
  assert.match(archive[0].text, /焙茶/);
  now += 16 * 60000;
  events.push({ id: 'harvest-2', kind: 'harvest', at: now, cropId: 'carrot' });
  fail = true;
  await assert.rejects(brain.report(), /disconnected/);
  await brain.stop();
  fail = false;
  brain = new HomeBrain(options);
  await brain.start(events);
  await brain.report();
  assert.deepEqual([...queue], [2]);
  for (const fact of ['番茄', '胡萝卜', '焙茶', '电视'])
    assert.equal(archive[1].text.split(fact).length - 1, 1, fact);
  await brain.stop();
});

test('retry after quiet hours counts the actual delivery day and keeps new crops out of expired acknowledgements', async () => {
  for (const absentDays of [1, 3]) {
    let now = Date.UTC(2026, 0, 2, 21, 55),
      connected = false;
    const store = memory(),
      events = [],
      sent = [];
    const options = {
      store,
      clock: () => now,
      timezone: 'UTC',
      context: () => ({ garden: { events } }),
      host: {
        pushEvent: async e => {
          if (!connected) throw Error('Host disconnected');
          sent.push(e);
        },
      },
    };
    let brain = new HomeBrain(options);
    await brain.start();
    await brain.settings({ dailyReports: 1 });
    events.push({ id: 'harvest-old', kind: 'harvest', at: now, cropId: 'daikon' });
    await assert.rejects(brain.report(), /disconnected/);
    await brain.stop();
    now = Date.UTC(2026, 0, 2 + absentDays, 7, 58);
    events.push({ id: 'harvest-new', kind: 'harvest', at: now, cropId: 'tomato' });
    connected = true;
    brain = new HomeBrain(options);
    await brain.start(events);
    await brain.report();
    assert.equal(sent.length, 0);
    now += 2 * 60000;
    await brain.report();
    now += 15000;
    await brain.report();
    assert.equal(sent.length, 1);
    assert.match(sent[0].text, /番茄已采收/);
    if (absentDays === 3) assert.doesNotMatch(sent[0].text, /白萝卜/);
    now += 16 * 60000;
    events.push({ id: 'harvest-later', kind: 'harvest', at: now, cropId: 'carrot' });
    await brain.report();
    assert.equal(sent.length, 1);
    assert.equal(brain.state.usage.reports, 1);
    await brain.stop();
  }
});

test('reconciling an archived evening report does not use the next day’s conversation', async () => {
  let now = Date.UTC(2026, 0, 2, 20),
    failSave = false;
  const base = memory(),
    archive = [],
    moments = [];
  const store = {
    ...base,
    save: async value => {
      if (failSave) throw Error('Save interrupted');
      await base.save(value);
    },
  };
  const host = {
    store: {
      range: async ({ senderKey }) => archive.filter(e => !senderKey || e.senderKey === senderKey),
    },
    pushEvent: async e => {
      archive.push(e);
      return { cursor: archive.length };
    },
  };
  const options = { store, host, clock: () => now, timezone: 'UTC', context: () => ({ moments }) };
  let brain = new HomeBrain(options);
  await brain.start();
  moments.push({ id: 'task-1', kind: 'teahouse', at: now, text: '在灯乃庭喝了煎茶' });
  failSave = true;
  await assert.rejects(brain.report());
  await brain.stop();
  now += 15 * 3600000;
  failSave = false;
  brain = new HomeBrain(options);
  await brain.start();
  moments.push(
    { id: 'task-2', kind: 'tv', at: now, text: '在客厅看了电视' },
    { id: 'task-3', kind: 'draw', at: now, text: '画了一会儿画' }
  );
  await brain.report();
  await brain.report();
  assert.equal(archive.length, 2);
  assert.equal(brain.state.usage.reports, 1);
  assert.match(archive[1].text, /电视/);
  assert.doesNotMatch(archive[1].text, /煎茶/);
  await brain.stop();
});

test('turning off desktop reports withdraws queued and in-flight reminders', async () => {
  let now = Date.UTC(2026, 0, 2, 14),
    gate = null;
  const events = [],
    queue = new Set(),
    entered = deferred();
  const host = {
    pushEvent: async () => {
      if (gate) {
        entered.resolve();
        await gate.promise;
      }
      queue.add(1);
      return { cursor: 1 };
    },
    withdrawPending: async cursor => queue.delete(cursor),
  };
  const brain = new HomeBrain({
    host,
    store: memory(),
    clock: () => now,
    timezone: 'UTC',
    context: () => ({ garden: { events } }),
  });
  await brain.start();
  events.push({ id: 'a', kind: 'harvest', at: now, cropId: 'carrot' });
  await brain.report();
  await brain.settings({ desktopReports: false });
  assert.equal(queue.size, 0);
  now += 20 * 60000;
  await brain.settings({ desktopReports: true });
  events.push({ id: 'b', kind: 'harvest', at: now, cropId: 'tomato' });
  gate = deferred();
  const delivery = brain.report();
  await entered.promise;
  await brain.settings({ desktopReports: false });
  gate.resolve();
  await delivery;
  assert.equal(queue.size, 0);
  assert.equal(brain.state.harvestOffer, null);
  await brain.stop();
});

test('personal wishes respect evening leisure, quiet hours, offline expiry and the shared daily report budget', async t => {
  const hour = 3_600_000,
    start = Date.UTC(2030, 0, 2, 18);
  let now = start;
  const archive = [],
    queue = new Set(),
    store = memory(),
    view = {
      autonomy: true,
      paused: false,
      manualUntil: 0,
      current: null,
      queue: [],
      schedule: { next: null },
      needs: { energy: 80, hunger: 80, hygiene: 80, comfort: 80 },
      moments: [],
      garden: { plots: [], events: [] },
    };
  const options = {
    clock: () => now,
    timezone: 'UTC',
    store,
    context: () => view,
    model: {
      run() {
        assert.fail('A home model is not needed');
      },
    },
    host: {
      pushEvent: async e => {
        const cursor = archive.length + 1;
        archive.push({ ...e, cursor });
        queue.add(cursor);
        return { cursor };
      },
      withdrawPending: async id => queue.delete(id),
      store: {
        get: id => archive.find(e => e.cursor === id),
        range: ({ senderKey }) => archive.filter(e => !senderKey || e.senderKey === senderKey),
      },
    },
  };
  let brain = new HomeBrain(options);
  await brain.start();
  t.after(() => brain.stop());
  now = start + 30 * 60000;
  await brain.report();
  assert.equal(archive.length, 0);
  now = start + hour;
  await brain.settings({ dailyReports: 0 });
  await brain.report();
  assert.equal(archive.length, 0);
  await brain.settings({ dailyReports: 1 });
  view.paused = true;
  await brain.report();
  view.paused = false;
  view.autonomy = false;
  await brain.report();
  view.autonomy = true;
  view.current = { source: 'manual', actionId: 'read' };
  await brain.report();
  view.current = null;
  view.needs.hunger = 20;
  await brain.report();
  view.needs.hunger = 80;
  view.schedule.next = { itemId: 'dining.dining', actionId: 'eat' };
  await brain.report();
  view.schedule.next = null;
  assert.equal(archive.length, 0);
  await brain.report();
  assert.equal(archive.length, 1);
  assert.equal(brain.state.usage.reports, 1);
  assert.ok(brain.pendingWish(view));
  await brain.stop();
  brain = new HomeBrain(options);
  await brain.start();
  await brain.report();
  assert.equal(archive.length, 1);
  now += 30 * 60000;
  await brain.report();
  assert.equal(queue.size, 0);
  assert.equal(brain.pendingWish(view), null);
  now = start + 2 * hour + 30 * 60000;
  await brain.report();
  assert.equal(archive.length, 1, 'one wish per day');
  now = start + 48 * hour + 4 * hour;
  await brain.report();
  assert.equal(archive.length, 1);
  now = start + 72 * hour + 2 * hour + 55 * 60000;
  await brain.report();
  assert.equal(archive.length, 2);
  assert.equal(
    archive[1].meta.wishOffer.expiresAt - now,
    5 * 60000,
    'the displayed deadline ends at 21:00'
  );
  assert.notEqual(archive[0].meta.wishOffer.id, archive[1].meta.wishOffer.id);
  await brain.settings({ desktopReports: false });
  assert.equal(queue.size, 0);
  assert.equal(brain.state.wishOffer, null);
});

test('an archived personal wish with an unacknowledged save is withdrawn during quiet hours after restart', async t => {
  const start = Date.UTC(2030, 0, 2, 18);
  let now = start,
    fail = false;
  const archive = [],
    queued = new Set(),
    disk = memory();
  const options = {
    clock: () => now,
    timezone: 'UTC',
    store: {
      ...disk,
      save: async state => {
        if (fail) throw Error('disk unavailable');
        await disk.save(state);
      },
    },
    context: () => ({
      autonomy: true,
      manualUntil: 0,
      needs: { energy: 70, hunger: 70, hygiene: 70, comfort: 70 },
    }),
    host: {
      pushEvent: async e => {
        archive.push({ ...e, cursor: 1 });
        queued.add(1);
        return { cursor: 1 };
      },
      withdrawPending: async id => queued.delete(id),
      store: {
        range: ({ senderKey }) => archive.filter(e => !senderKey || e.senderKey === senderKey),
      },
    },
  };
  let brain = new HomeBrain(options);
  await brain.start();
  now += 3_600_000;
  fail = true;
  await assert.rejects(brain.report());
  assert.equal(queued.size, 1);
  assert.equal(disk.read().wishOffer, null);
  await brain.stop();
  fail = false;
  now += 4 * 3_600_000;
  brain = new HomeBrain(options);
  await brain.start();
  t.after(() => brain.stop());
  await brain.report();
  assert.equal(queued.size, 0);
  assert.equal(archive.length, 1);
  assert.equal(brain.state.pendingCursor, null);
  assert.equal(brain.state.lastWishAt, start + 3_600_000);
  assert.equal(brain.pendingWish(options.context()), null);
});

test('a queued story survives a wish opportunity without repeatedly replacing itself', async t => {
  let now = Date.UTC(2030, 0, 2, 18);
  const queue = new Set();
  const archive = [];
  const events = [];
  const brain = new HomeBrain({
    clock: () => now,
    timezone: 'UTC',
    store: memory(),
    context: () => ({
      autonomy: true,
      manualUntil: 0,
      needs: { energy: 90, hunger: 90, hygiene: 90, comfort: 90 },
      garden: { events },
    }),
    host: {
      pushEvent: async event => {
        const cursor = archive.length + 1;
        archive.push({ ...event, cursor });
        queue.add(cursor);
        return { cursor };
      },
      withdrawPending: async cursor => queue.delete(cursor),
      store: {
        get: cursor => archive[cursor - 1],
        range: ({ senderKey }) => archive.filter(event => event.senderKey === senderKey),
      },
    },
  });
  await brain.start();
  t.after(() => brain.stop());
  events.push({ id: 'harvest', kind: 'harvest', at: now, cropId: 'tomato' });
  await brain.report();
  now += 3_600_000;
  await brain.report();
  now += 16 * 60000;
  await brain.report();
  assert.equal(queue.size, 1);
  assert.equal(archive.length, 2);
  assert.match(archive.at(-1).text, /番茄已采收/);
  assert.equal(brain.state.wishOffer, null);
  assert.equal(brain.state.lastWishAt, 0);
});

test('a mature crop question takes priority over a queued personal wish', async t => {
  let now = Date.UTC(2030, 0, 2, 18);
  const queue = new Set(),
    archive = [],
    view = {
      autonomy: true,
      manualUntil: 0,
      current: null,
      needs: { energy: 90, hunger: 90, hygiene: 90, comfort: 90 },
      garden: { events: [], plots: [] },
    };
  const brain = new HomeBrain({
    clock: () => now,
    timezone: 'UTC',
    store: memory(),
    context: () => view,
    host: {
      pushEvent: async e => {
        const cursor = archive.length + 1;
        archive.push(e);
        queue.add(cursor);
        return { cursor };
      },
      withdrawPending: async id => queue.delete(id),
      store: { range: () => [], get: cursor => archive[cursor - 1] },
    },
  });
  await brain.start();
  t.after(() => brain.stop());
  now += 3_600_000;
  await brain.report();
  assert.ok(brain.pendingWish(view));
  assert.equal(queue.size, 1);
  view.garden.plots.push({ id: 'plot-2', cycle: 1, cropId: 'tomato', stage: 'ripe' });
  view.garden.events.push({
    id: 'garden:plot-2:1:ripe',
    kind: 'ripe',
    plotId: 'plot-2',
    cycle: 1,
    cropId: 'tomato',
    at: now,
  });
  now += 16 * 60000;
  await brain.report();
  assert.equal(archive.length, 2);
  assert.equal(queue.size, 1);
  assert.ok(archive[1].meta.harvestOffer?.id);
  assert.equal(archive[1].meta.wishOffer, undefined);
  assert.equal(brain.pendingWish(view), null);
});

test('future chat and brain versions block writes and preserve all original files', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'home-chat-save-'));
  t.after(async () => {
    assert.equal(dirname(resolve(dir)), resolve(tmpdir()));
    assert.ok(basename(dir).startsWith('home-chat-save-'));
    await rm(dir, { recursive: true, force: true });
  });
  await mkdir(join(dir, 'coo-home'));
  for (const [name, validator] of [
    ['chat', normalizeChat],
    ['brain', normalizeBrain],
  ]) {
    const file = join(dir, 'coo-home', `${name}.json`),
      original = JSON.stringify({ version: 99, fixture: 'preserve' });
    await writeFile(file, original);
    const store = new HomeStore(dir, { name });
    await assert.rejects(store.load(validator), error => error.code === 'HOME_SAVE_UNSUPPORTED');
    await assert.rejects(store.save({ version: 1 }));
    assert.equal(await readFile(file, 'utf8'), original);
  }
});
