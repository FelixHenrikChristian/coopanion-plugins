import test from 'node:test';
import assert from 'node:assert/strict';
import definition, { CooHomeWorld } from '../src/index.js';

class Bridge {
  constructor(options) {
    this.options = options;
    this.started = 0;
    this.stopped = 0;
    this.value = { connected: false, descriptor: null };
  }
  async start() {
    this.started++;
  }
  async stop() {
    this.stopped++;
    this.value = { connected: false, descriptor: null };
    this.options.onChange();
  }
  snapshot() {
    return structuredClone(this.value);
  }
  changed() {
    this.value = { connected: true, descriptor: { key: 'neutral-fixture-key' } };
    this.options.onChange();
  }
}
class Stream {
  open = true;
  messages = [];
  listeners = [];
  send(text) {
    this.messages.push(JSON.parse(text));
  }
  onClose(listener) {
    this.listeners.push(listener);
  }
  close() {
    this.open = false;
    for (const listener of this.listeners.splice(0)) listener();
  }
}
function fixture() {
  const bridges = [];
  let saved = null,
    time = 1_000_000,
    failSave = false;
  const storage = {
    recovery: 'new',
    load: async validate => (saved ? validate(saved) : null),
    save: async value => {
      if (failSave) throw Error('fixture disk failure');
      saved = structuredClone(value);
    },
    flush: async () => {},
  };
  const memory = () => {
    let value = null;
    return {
      load: async validate => (value ? validate(value) : null),
      save: async next => {
        value = structuredClone(next);
      },
    };
  };
  const world = new CooHomeWorld(
    { botDir: 'isolated-fixture' },
    {
      clock: () => time,
      storage,
      chatStorage: memory(),
      brainStorage: memory(),
      bridgeFactory: options => {
        const bridge = new Bridge(options);
        bridges.push(bridge);
        return bridge;
      },
    }
  );
  return {
    world,
    bridges,
    storage,
    setTime: value => {
      time = value;
    },
    setFailure: value => {
      failSave = value;
    },
    saved: () => saved,
  };
}

test('an hour of hidden paused time writes no redundant household checkpoints', async () => {
  const f = fixture();
  let writes = 0;
  const save = f.storage.save;
  f.storage.save = async value => {
    writes++;
    await save(value);
  };
  await f.world.start();
  try {
    await f.world.control('pause', []);
    const initial = writes;
    for (let i = 1; i <= 3600; i++) {
      f.setTime(1_000_000 + 1000 * i);
      await f.world.tick({ timer: true });
    }
    assert.equal(writes, initial);
    await f.world.tick();
    assert.equal(writes, initial);
    assert.equal(f.world.status().life.paused, true);
    await f.world.control('resume', []);
    assert.equal(writes, initial + 1);
  } finally {
    await f.world.stop();
  }
});

test('a hidden growing bed wakes on time and checkpoints its ripe event exactly once', async () => {
  const f = fixture(),
    world = f.world;
  let writes = 0;
  const save = f.storage.save;
  f.storage.save = async value => {
    writes++;
    await save(value);
  };
  await world.start();
  try {
    await world.control('settings', [{ autonomy: false }]);
    for (const actionId of ['sow', 'water']) {
      const { life } = await world.control('command', [
        { itemId: 'plot-1', actionId, ...(actionId === 'sow' ? { cropId: 'spring-onion' } : {}) },
      ]);
      f.setTime(life.current.endsAt + 1);
      await world.tick({ timer: true });
    }
    const start = world.life.state.updatedAt,
      before = writes;
    const readyAt = world.life.state.garden.plots[0].readyAt;
    for (let sec = 1; sec <= 3600; sec++) {
      f.setTime(start + sec * 1000);
      await world.tick({ timer: true });
    }
    const ripe = f.saved().garden.events.filter(e => e.kind === 'ripe');
    assert.equal(ripe.length, 1);
    assert.equal(ripe[0].at, readyAt);
    assert.ok(writes - before <= 14);
    await world.stop();
    await world.start();
    assert.equal(world.life.state.garden.events.filter(e => e.kind === 'ripe').length, 1);
  } finally {
    await world.stop();
  }
});

test('the hallway and journal keep their previous picture until the drawing is durably saved', async t => {
  const f = fixture(),
    world = f.world;
  await world.start();
  t.after(() => world.stop());
  const ui = (method, ...args) => world.webUi().invoke('home', method, args);
  const draw = async () =>
    (await ui('command', { itemId: 'study.desk', actionId: 'draw' })).life.current;
  await ui('settings', { autonomy: false });
  const first = await draw();
  f.setTime(first.endsAt);
  await world.tick();
  const second = await draw();
  f.setTime(second.endsAt);
  f.setFailure(true);
  await assert.rejects(world.tick(), { code: 'HOME_SAVE' });
  assert.equal(world.status().life.postcard.id, 'rainy-market');
  assert.equal(f.saved().postcard.id, 'rainy-market');
  assert.equal(world.status().life.moments.filter(row => row.kind === 'draw').length, 1);
  f.setFailure(false);
  await world.tick();
  await world.stop();
  await world.start();
  assert.deepEqual(world.status().life.postcard, { id: 'tea-eaves', completedAt: second.endsAt });
  assert.equal(world.status().life.moments.filter(row => row.kind === 'draw').length, 2);
});

test('ripe harvest button binds the displayed beds and survives duplicate clicks, replacement and restart', async t => {
  const f = fixture(),
    w = f.world;
  await w.start();
  t.after(() => w.stop());
  const ui = (name, ...args) => w.webUi().invoke('home', name, args);
  const finish = async () => {
    f.setTime(w.life.state.current.endsAt + 1);
    await w.tick();
  };
  const quote = () => {
    const state = w.status().life;
    return {
      stamp: state.harvestStamp,
      plots: state.garden.plots
        .filter(p => p.stage === 'ripe')
        .map(p => ({ itemId: p.id, cropId: p.cropId, cycle: p.cycle })),
    };
  };
  await ui('settings', { autonomy: false });
  for (const itemId of ['plot-1', 'plot-2', 'plot-3']) {
    await ui('command', { itemId, actionId: 'sow', cropId: 'spring-onion' });
    await finish();
    await ui('command', { itemId, actionId: 'water' });
    await finish();
  }
  f.setTime(w.life.state.garden.plots[1].readyAt + 1);
  await w.tick();
  const abandoned = quote();
  assert.equal(abandoned.plots.length, 2);
  const reading = await ui('command', { itemId: 'study.desk', actionId: 'read' });
  assert.ok((await ui('harvestBatch', abandoned)).harvestBatch.stale);
  assert.equal(w.life.state.current.id, reading.life.current.id);
  const shown = quote();
  f.setTime(w.life.state.garden.plots[2].readyAt + 1);
  await w.tick();
  assert.equal(quote().plots.length, 3);
  f.setFailure(true);
  await assert.rejects(ui('harvestBatch', shown));
  f.setFailure(false);
  assert.equal(w.life.state.current?.actionId, 'read');
  const [first, retry] = await Promise.all([ui('harvestBatch', shown), ui('harvestBatch', shown)]);
  assert.equal(first.harvestBatch.taskIds.length, 2);
  assert.ok(retry.harvestBatch.duplicate);
  assert.deepEqual(
    w.life.state.queue.map(t => t.itemId),
    ['plot-2']
  );
  await finish();
  assert.equal(w.life.state.garden.plots[0].harvests, 1);
  const tv = (await ui('command', { itemId: 'living.tv', actionId: 'tv' })).life.current.id;
  await w.stop();
  await w.start();
  assert.ok((await ui('harvestBatch', shown)).harvestBatch.duplicate);
  assert.equal(w.life.state.current.id, tv);
  assert.equal(w.life.state.queue.length, 0);
  await ui('command', { itemId: 'plot-2', actionId: 'harvest' });
  const last = quote();
  assert.equal(last.plots.length, 2);
  await finish();
  const next = (await ui('harvestBatch', last)).harvestBatch;
  assert.equal(next.taskIds.length, 1);
  assert.equal(w.life.state.current.itemId, 'plot-3');
  await finish();
  assert.deepEqual(
    w.life.state.garden.plots.slice(0, 3).map(p => p.harvests),
    [1, 1, 1]
  );
  assert.equal(w.life.state.economy.stock['spring-onion'], 36);
});

test('home declares its limited tool and garden reports without changing persona prompts', () => {
  assert.equal(definition.id, 'coo-home');
  assert.equal(definition.describe.tools[0].name, 'coo_home');
  assert.equal(definition.describe.events[0].type, 'coo-home.garden');
  assert.equal(definition.defaults().enabled, false);
  assert.equal(definition.defaults().aiEnabled, false);
  const { world } = fixture();
  assert.equal(world.tools()[0].name, 'coo_home');
  assert.deepEqual(Object.keys(world.envPromptVars()), [
    'home.activity',
    'home.needs',
    'home.garden',
    'home.inventory',
    'home.wallet',
  ]);
  assert.equal(world.webUi().panels[0].id, 'home');
  assert.equal(world.status().phase, 'life');
  assert.equal(world.status().appearance.connected, false);
});

test('start and stop are idempotent; reenable creates a fresh watcher', async () => {
  const { world, bridges } = fixture();
  await Promise.all([world.start(), world.start()]);
  assert.equal(bridges.length, 1);
  assert.equal(bridges[0].started, 1);
  assert.equal(world.shutdownVerification()[0].status, 'still-live');
  await Promise.all([world.stop(), world.stop()]);
  assert.equal(bridges[0].stopped, 1);
  assert.equal(world.shutdownVerification()[0].status, 'verified-ended');
  await world.start();
  assert.equal(bridges.length, 2);
  assert.equal(bridges[1].started, 1);
  await world.stop();
});

test('status and stream share the same schema; stop releases all clients', async () => {
  const { world, bridges } = fixture();
  await world.start();
  const ui = world.webUi();
  const stream = new Stream();
  ui.stream('home', stream);
  assert.deepEqual(stream.messages[0], await ui.invoke('home', 'status', []));
  bridges[0].changed();
  assert.equal(stream.messages.at(-1).appearance.connected, true);
  const copy = await ui.invoke('home', 'status', []);
  copy.appearance.descriptor.key = 'changed';
  assert.equal(world.status().appearance.descriptor.key, 'neutral-fixture-key');
  await world.stop();
  assert.equal(stream.open, false);
  assert.equal(world.clients.size, 0);
  assert.equal(stream.listeners.length, 0);
  assert.equal(stream.messages.at(-1).appearance.connected, false);
});

test('closed clients are removed; unknown panel and method cannot invoke any other action', async () => {
  const { world } = fixture();
  const before = new Stream();
  world.webUi().stream('home', before);
  assert.equal(before.open, false);
  await world.start();
  const ui = world.webUi();
  const stream = new Stream();
  ui.stream('home', stream);
  stream.close();
  assert.equal(world.clients.size, 0);
  const bad = new Stream();
  ui.stream('other', bad);
  assert.equal(bad.open, false);
  for (const args of [
    ['other', 'status', []],
    ['home', 'move', []],
    ['home', 'status', [{}]],
    ['home', 'status', null],
  ])
    await assert.rejects(ui.invoke(...args), /Unsupported/);
  await world.stop();
});

test('one broken stream cannot break watcher updates or healthy clients', async () => {
  const { world, bridges } = fixture();
  await world.start();
  const broken = new Stream(),
    healthy = new Stream();
  const ui = world.webUi();
  ui.stream('home', broken);
  ui.stream('home', healthy);
  broken.send = () => {
    throw Error('closed transport');
  };
  bridges[0].changed();
  assert.equal(healthy.messages.at(-1).appearance.connected, true);
  assert.equal(world.clients.size, 1);
  await world.stop();
});

test('lifecycle never calls desktop control, model, logging or event host methods', async () => {
  const { world, bridges } = fixture();
  const host = new Proxy(
    {},
    {
      get() {
        throw Error('Unexpected host access');
      },
    }
  );
  await world.start(host);
  bridges[0].changed();
  await world.webUi().invoke('home', 'status', []);
  await world.stop();
});

test('life-only streams omit figure models and use per-connection visibility', async () => {
  const f = fixture();
  await f.world.start();
  const stream = new Stream();
  stream.onMessage = handler => {
    stream.receive = handler;
  };
  f.world.webUi().stream('home', stream);
  stream.receive(JSON.stringify({ type: 'presence', visible: true }));
  f.setTime(1_001_000);
  await f.world.tick();
  assert.equal(stream.messages.at(-1).appearance, undefined);
  assert.equal(stream.messages.at(-1).life.simulation, 'visible');
  stream.close();
  assert.equal(f.world.presence.size, 0);
  await f.world.stop();
});

test('visible timers send idle snapshots every five seconds and task changes immediately', async t => {
  const f = fixture();
  await f.world.start();
  t.after(() => f.world.stop());
  const stream = new Stream();
  stream.onMessage = handler => {
    stream.receive = handler;
  };
  f.world.webUi().stream('home', stream);
  stream.receive(JSON.stringify({ type: 'presence', visible: true }));
  await f.world.control('settings', [{ autonomy: false }]);
  const tick = async time => {
    f.setTime(time);
    await f.world.tick({ timer: true });
  };
  const snapshots = () => stream.messages.filter(message => message.life);
  const start = snapshots().length;
  for (let i = 1; i < 5; i++) await tick(1_000_000 + 1000 * i);
  assert.equal(snapshots().length, start);
  await tick(1_005_000);
  assert.equal(snapshots().length, start + 1);
  await f.world.tick();
  assert.equal(snapshots().length, start + 2);
  const { life } = await f.world.control('command', [{ itemId: 'living.sofa', actionId: 'sit' }]);
  await tick(life.current.arrivalAt - 1);
  const walking = snapshots().length;
  await tick(life.current.arrivalAt);
  assert.equal(snapshots().length, walking + 1);
  assert.equal(snapshots().at(-1).life.current.phase, 'acting');
  await tick(life.current.endsAt - 1);
  await tick(life.current.endsAt);
  assert.equal(snapshots().at(-1).life.current, null);
  await f.world.control('pause', []);
  const paused = snapshots().length;
  await tick(life.current.endsAt + 1000);
  assert.equal(snapshots().length, paused);
  await tick(life.current.endsAt + 5000);
  assert.equal(snapshots().length, paused + 1);
});

test('save failures are broadcast, commands roll back, and retry can recover', async () => {
  const f = fixture();
  await f.world.start();
  const stream = new Stream();
  f.world.webUi().stream('home', stream);
  const before = f.world.life.export();
  f.setFailure(true);
  await assert.rejects(
    f.world.webUi().invoke('home', 'command', [{ itemId: 'living.sofa', actionId: 'sit' }]),
    /保存/
  );
  assert.equal(f.world.life.state.current, null);
  assert.equal(f.world.life.state.counter, before.counter);
  assert.equal(stream.messages.at(-1).life.storage.ok, false);
  f.setTime(1_006_000);
  await assert.rejects(f.world.tick(), /保存/);
  assert.equal(stream.messages.at(-1).life.storage.ok, false);
  f.setFailure(false);
  await f.world.tick();
  assert.equal(stream.messages.at(-1).life.storage.ok, true);
  await f.world.stop();
});

test('world command is durable before returning and restart restores progress', async () => {
  const f = fixture();
  await f.world.start();
  const first = await f.world
    .webUi()
    .invoke('home', 'command', [{ itemId: 'living.sofa', actionId: 'sit' }]);
  assert.equal(f.saved().current.id, first.life.current.id);
  f.setTime(first.life.current.arrivalAt + 1000);
  await f.world.tick();
  const position = f.world.status().life.position;
  await f.world.stop();
  await f.world.start();
  assert.deepEqual(f.world.status().life.position, position);
  assert.equal(f.world.status().life.current.phase, 'acting');
  await f.world.stop();
});

test('furniture purchase is atomic across failed saves, duplicate clicks, and a restart', async t => {
  const f = fixture(),
    world = f.world;
  await world.start();
  t.after(() => world.stop());
  const home = (method, options) => world.webUi().invoke('home', method, [options]);
  const args = { itemId: 'bedroom.bed', styleId: 'indigo', purchase: true };
  const current = (await home('command', { itemId: 'study.desk', actionId: 'draw' })).life.current;
  const epoch = world.manualEpoch;
  f.setFailure(true);
  await assert.rejects(home('setDecor', args), /保存/);
  assert.deepEqual(world.status().life.decor, { owned: {}, equipped: {} });
  assert.equal(world.status().life.wallet.balance, 100);
  assert.equal(f.saved().economy.balance, 100);
  const purchases = () => world.todayJournal().entries.filter(row => row.text.includes('靛蓝七宝'));
  assert.equal(purchases().length, 0);
  f.setFailure(false);
  const results = await Promise.all([home('setDecor', args), home('setDecor', args)]);
  for (const { life } of results) assert.equal(life.wallet.balance, 24);
  assert.deepEqual(f.saved().decor.owned[args.itemId], ['indigo']);
  assert.equal(purchases().length, 1);
  assert.match(purchases()[0].text, /76 金币/);
  assert.equal(world.homeView().roomStyles['床'], '靛蓝七宝');
  assert.match((await home('setDecor', { ...args, itemId: [args.itemId] })).decorError, /不存在/);
  assert.equal(world.manualEpoch, epoch);
  assert.equal(world.status().life.current.id, current.id);
  const failed = await home('setDecor', { ...args, styleId: 'camellia' });
  assert.match(failed.decorError, /不足/);
  assert.equal(failed.life.decor.equipped[args.itemId], args.styleId);
  await home('setAtmosphere', { season: 'autumn', weather: 'clear', holiday: 'none' });
  await world.stop();
  await world.start();
  assert.deepEqual(world.homeView().atmosphere, {
    season: 'autumn',
    weather: 'clear',
    holiday: 'none',
  });
  assert.equal(world.status().life.decor.equipped[args.itemId], args.styleId);
  assert.equal(purchases().length, 1);
  assert.equal(world.status().life.wallet.balance, 24);
  assert.equal(world.status().life.current.id, current.id);
  await assert.rejects(home('framePostcard', 'rainy-market'), /先画/);
  assert.equal(world.status().life.journal.pinned, null);
  await assert.rejects(home('setAtmosphere', { season: 'fifth' }), /atmosphere/);
  assert.equal(world.status().life.atmosphere.season, 'autumn');
});
