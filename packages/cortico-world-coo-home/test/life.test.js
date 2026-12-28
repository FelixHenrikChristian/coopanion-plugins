import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BOOKS } from '../src/library.js';
import { HomeLife, normalizeLifeState } from '../src/life.js';
const layout = JSON.parse(
  await readFile(new URL('../data/home-layout.json', import.meta.url), 'utf8')
);
function fixture(state = null) {
  let now = Date.UTC(2026, 0, 2, 7);
  const life = new HomeLife({ layout, state, clock: () => now, timezone: 'UTC' });
  return {
    life,
    set: value => {
      now = value;
    },
    add: value => {
      now += value;
    },
    now: () => now,
  };
}

test('households reuse compiled routes but prepare new waypoints independently', () => {
  const first = fixture().life.navigation;
  const position = first.ground([5, 0.18, 7.05]);
  first.prepare(position);
  const second = fixture().life.navigation;
  assert.equal(first.query, second.query);
  assert.equal(first.cost, second.cost);
  assert.throws(() => first.segments.clear(), TypeError);
  assert.equal(first.prepare(layout.spawn), second.prepare(layout.spawn));
  assert.throws(() => second.preparedRoute(layout.spawn, position), /这里没有已准备/);
  second.prepare(position);
  const route = first.preparedRoute(layout.spawn, position);
  assert.deepEqual(second.preparedRoute(layout.spawn, position), route);
  route.points[0][0]++;
  assert.deepEqual(second.preparedRoute(layout.spawn, position).points[0], layout.spawn);
});

test('catalog covers home furniture, shops and every garden plot with usable actions', () => {
  const { life } = fixture();
  assert.ok(life.catalog.some(item => item.id === 'living.sofa'));
  assert.ok(life.catalog.some(item => item.id === 'shop.counter'));
  assert.deepEqual(
    new Set(life.catalog.filter(item => item.kind === 'plot').map(item => item.id)),
    new Set(life.state.garden.plots.map(plot => plot.id))
  );
  for (const item of life.catalog) {
    assert.ok(item.actions.length);
    for (const action of item.actions) {
      assert.equal(typeof action.id, 'string');
      assert.ok(action.stance.position.length === 3);
      assert.ok(action.pose.kind);
    }
  }
  for (const item of life.catalog.filter(i => i.kind === 'plot'))
    assert.deepEqual(
      new Set(item.actions.map(a => a.canonical)),
      new Set(['inspect', 'water', 'harvest', 'sow'])
    );
  assert.throws(() => life.command({ itemId: 'plot-1', actionId: 'sell' }), /暂不支持/);
});

test('upgrading refreshes furniture names on saved and queued activities without restarting them', () => {
  const previousLayout = structuredClone(layout);
  previousLayout.items.find(item => item.id === 'bedroom.bed').label = '桦木床与棉绗被';
  previousLayout.items.find(item => item.id === 'living.sofa').label = '榉木扶手双人沙发';
  let now = Date.UTC(2026, 0, 2, 7);
  const previous = new HomeLife({ layout: previousLayout, clock: () => now });
  previous.settings({ autonomy: false });
  const bed = previous.command({ itemId: 'bedroom.bed', actionId: 'sleep' }).current;
  const sofa = previous.command({ itemId: 'living.sofa', actionId: 'sit', enqueue: true }).queue[0];
  const upgraded = new HomeLife({ layout, state: previous.export(), clock: () => now });
  const current = upgraded.snapshot().current;
  assert.equal(current.id, bed.id);
  assert.equal(current.endsAt, bed.endsAt);
  assert.match(current.label, /^床 · /);
  now = bed.endsAt + 1;
  const next = upgraded.advance();
  assert.equal(next.current.id, sofa.id);
  assert.match(next.current.label, /^沙发 · /);
  assert.equal(next.items['bedroom.bed'].uses, 1);
});

test('every approved action is reachable; arrival is distinct from completion', () => {
  const f = fixture();
  f.life.settings({ autonomy: false });
  let count = 0;
  for (const item of f.life.catalog)
    for (const action of item.actions) {
      if (item.kind === 'plot' && !['look', 'inspect', 'walk'].includes(action.canonical)) continue;
      if (['shop', 'buy', 'sell', 'orderTea', 'consume'].includes(action.canonical)) continue;
      const value = f.life.command({ itemId: item.id, actionId: action.id }),
        task = value.current;
      assert.ok(task.route.length);
      assert.ok(task.endsAt > task.arrivalAt);
      const before = f.life.state.items[item.id]?.uses ?? 0;
      f.set(task.arrivalAt);
      const arrived = f.life.advance();
      assert.equal(arrived.current.phase, 'acting');
      assert.equal(f.life.state.items[item.id]?.uses ?? 0, before);
      assert.ok(
        !arrived.recent.some(event => event.id === task.id && event.outcome === 'completed')
      );
      f.set(task.endsAt);
      const done = f.life.advance();
      assert.equal(done.current, null);
      assert.equal(done.items[item.id].uses, before + 1);
      assert.equal(done.recent.at(-1).outcome, 'completed');
      count++;
    }
  assert.equal(count, 49);
});

test('a finished drawing hangs one postcard, and abandoning the next drawing keeps it framed', () => {
  const f = fixture();
  f.life.settings({ autonomy: false });
  const draw = () => f.life.command({ itemId: 'study.desk', actionId: 'draw' }).current;
  assert.equal(f.life.snapshot().postcard, null);
  const first = draw();
  f.set(first.arrivalAt);
  assert.equal(f.life.advance().postcard, null);
  f.set(first.endsAt);
  const finished = f.life.advance();
  const card = { id: 'rainy-market', completedAt: first.endsAt };
  assert.deepEqual(finished.postcard, card);
  assert.match(finished.moments.at(-1).text, /雨音便利店/);
  const interrupted = draw();
  f.set(interrupted.endsAt - 1);
  f.life.advance();
  assert.throws(() => f.life.command({ itemId: 'corridor.gallery', actionId: 'look' }), /不支持/);
  f.life.cancel();
  f.life.framePostcard(card.id);
  assert.equal(f.life.state.journal.pinned, card.id);
  assert.deepEqual(f.life.export().postcard, card);
  assert.equal(f.life.state.moments.filter(row => row.kind === 'draw').length, 1);
  for (const id of ['tea-eaves', 'evening-crossing', 'rainy-market']) {
    const task = draw();
    f.set(task.endsAt);
    const next = f.life.advance();
    assert.deepEqual(next.postcard, { id, completedAt: task.endsAt });
  }
});

test('v6 in-progress drawing finishes once offline and survives subsequent reloads', () => {
  const f = fixture();
  f.life.settings({ autonomy: false });
  const task = f.life.command({ itemId: 'study.desk', actionId: 'draw' }).current;
  f.set(task.arrivalAt);
  f.life.advance();
  const legacy = f.life.export();
  legacy.version = 6;
  delete legacy.postcard;
  const restored = new HomeLife({ layout, state: legacy, clock: f.now });
  assert.equal(restored.snapshot().postcard, null);
  assert.equal(restored.state.items['study.desk'].active, true);
  f.set(task.endsAt + 7_200_000);
  restored.advance(f.now(), { offline: true });
  const card = { id: 'rainy-market', completedAt: task.endsAt };
  const reread = new HomeLife({ layout, state: restored.export(), clock: f.now });
  assert.deepEqual(reread.advance().postcard, card);
  assert.equal(reread.export().version, 8);
  assert.equal(reread.state.moments.filter(row => row.kind === 'draw').length, 1);
  assert.equal(reread.state.items['study.desk'].uses, 1);
  const invalid = reread.export();
  invalid.postcard.id = 'unknown-card';
  assert.equal(normalizeLifeState(invalid, layout, f.now()).postcard, null);
  delete invalid.postcard;
  assert.equal(normalizeLifeState(invalid, layout, f.now()).postcard, null);
});

test('screens switch on at the occupied seat, pause preserves it and interrupting releases it', () => {
  for (const [itemId, actionId, screen, seat] of [
    ['living.tv', 'tv', 'living.tv', 'living.sofa'],
    ['study.laptop', 'type', 'study.laptop', 'study.desk'],
    ['living.sofa', 'tv', 'living.tv', 'living.sofa'],
    ['study.desk', 'desk', 'study.laptop', 'study.desk'],
  ]) {
    const f = fixture();
    f.life.settings({ autonomy: false });
    f.life.itemState(screen).on = false;
    const task = f.life.command({ itemId, actionId }).current;
    assert.equal(f.life.snapshot().items[screen].on, false);
    f.set(task.arrivalAt);
    const at = f.life.advance();
    assert.equal(at.items[screen].on, true);
    assert.equal(at.items[seat].active, true);
    f.life.pause();
    const restored = new HomeLife({ layout, state: f.life.export(), clock: f.now });
    assert.equal(restored.snapshot().items[seat].active, true);
    restored.cancel();
    assert.ok(!restored.snapshot().items[seat]?.active);
    assert.equal(restored.state.moments.length, 0);
  }
});

test('bathing and sleeping use their existing pose only at arrival and release the fixture on interruption', () => {
  for (const [itemId, actionId, effect] of [
    ['bedroom.bed', 'sleep', 'rest'],
    ['bathroom.shower', 'bath', 'steam'],
  ]) {
    const f = fixture();
    f.life.settings({ autonomy: false });
    let prior = f.life.snapshot().needs;
    const task = f.life.command({ itemId, actionId }).current;
    f.set(task.arrivalAt - 1);
    assert.ok(!f.life.advance().items[itemId]?.active);
    f.set(task.arrivalAt);
    let state = f.life.advance();
    assert.equal(state.items[itemId].active, true);
    assert.equal(state.items[itemId].effect, effect);
    assert.notEqual(state.current.pose.kind, 'stand');
    state = f.life.pause();
    prior = state.needs;
    f.add(60000);
    assert.deepEqual(f.life.advance().needs, prior);
    const replaced = f.life.command({ itemId: 'living.sofa', actionId: 'sit' });
    assert.ok(!replaced.items[itemId].active);
    assert.ok(replaced.recent.some(e => e.id === task.id && e.outcome === 'superseded'));
  }
});

test('a reading bookmark advances one finished chapter, survives a restart and remembers each book separately', () => {
  const f = fixture();
  f.life.settings({ autonomy: false });
  const read = bookId =>
    f.life.command({ itemId: 'study.books', actionId: 'read', bookId }).current;
  let task = read('last-tram');
  assert.equal(task.chapter, 0);
  f.set(task.arrivalAt + 1000);
  f.life.advance();
  f.life.cancel();
  assert.deepEqual(f.life.state.library.marks, {});
  assert.ok(!f.life.state.moments.length);
  task = read();
  assert.equal(task.bookId, 'last-tram');
  f.set(task.endsAt);
  f.life.advance();
  task = read('tea-notes');
  f.set(task.endsAt);
  f.life.advance();
  task = read('last-tram');
  assert.equal(task.chapter, 1);
  const restored = new HomeLife({ layout, state: f.life.export(), clock: f.now, timezone: 'UTC' });
  f.set(task.endsAt);
  restored.advance();
  task = restored.command({ itemId: 'study.desk', actionId: 'read' }).current;
  assert.equal(task.chapter, 2);
  f.set(task.endsAt);
  const result = restored.advance();
  assert.deepEqual(result.library.marks['last-tram'], { count: 3, finished: true });
  assert.deepEqual(result.library.marks['tea-notes'], { count: 1, finished: false });
  assert.equal(result.moments.filter(m => m.kind === 'book').length, 1);
  assert.match(result.moments.at(-1).text, /头班车/);
  assert.throws(() =>
    restored.command({ itemId: 'bedroom.bed', actionId: 'sleep', bookId: 'last-tram' })
  );
  const legacy = f.life.export();
  legacy.version = 5;
  delete legacy.library;
  delete legacy.current.bookId;
  delete legacy.current.chapter;
  const migrated = new HomeLife({ layout, state: legacy, clock: f.now });
  assert.ok(migrated.snapshot().current.bookId);
  assert.equal(migrated.export().version, 8);
});

test('queued planting extends an existing plan to the other empty beds without sowing or watering twice', () => {
  const f = fixture();
  f.life.settings({ autonomy: false });
  const plotIds = Array.from({ length: 8 }, (_, i) => 'plot-' + (i + 1));
  const first = f.life.gardenPlan({ plotIds: ['plot-1'], cropId: 'spring-onion' });
  const rest = f.life.gardenPlan({ plotIds, cropId: 'spring-onion', enqueue: true });
  assert.equal(rest.taskIds.length, 14);
  assert.deepEqual(rest.skipped, [
    { itemId: 'plot-1', cropId: 'spring-onion', reason: 'already-planned' },
  ]);
  const another = f.life.gardenPlan({ plotIds: ['plot-1'], cropId: 'carrot', enqueue: true });
  assert.equal(another.outcome, 'no-op');
  assert.equal(another.skipped[0].cropId, 'spring-onion');
  assert.ok(f.life.state.garden.plots.every(plot => plot.stage === 'empty'));
  const restored = new HomeLife({ layout, state: f.life.export(), clock: f.now, timezone: 'UTC' });
  while (restored.state.current) {
    f.set(restored.state.current.endsAt + 1);
    restored.advance();
  }
  const state = restored.snapshot();
  assert.deepEqual(
    state.plans.map(p => [p.id, p.status, p.completed]),
    [
      [first.planId, 'completed', 2],
      [rest.planId, 'completed', 14],
    ]
  );
  assert.ok(state.garden.plots.every(plot => plot.stage === 'seedling' && plot.cycle === 1));
  assert.ok(state.garden.plots.every(plot => state.items[plot.id].uses === 2));
});

test('manual tasks supersede autonomy and queued manual work preserves order', () => {
  const f = fixture();
  f.add(20_000);
  f.life.advance();
  assert.equal(f.life.state.current.source, 'autonomous');
  const automatic = f.life.state.current.id;
  const first = f.life.command({ itemId: 'living.sofa', actionId: 'sit' }).current;
  assert.ok(
    f.life.state.recent.some(event => event.id === automatic && event.outcome === 'superseded')
  );
  f.life.command({ itemId: 'bedroom.bed', actionId: 'sleep', enqueue: true });
  assert.equal(f.life.state.current.id, first.id);
  assert.equal(f.life.state.queue.length, 1);
  f.set(first.endsAt + 1);
  f.life.advance();
  assert.equal(f.life.state.current.itemId, 'bedroom.bed');
  assert.equal(f.life.state.current.source, 'manual');
  f.life.cancel();
  assert.equal(f.life.state.current, null);
  assert.equal(f.life.state.queue.length, 0);
  assert.equal(f.life.state.recent.at(-1).outcome, 'cancelled');
  f.add(1000);
  f.life.advance();
  assert.equal(f.life.state.current, null, 'Cancel provides a short quiet interval');
});

test('pause freezes progress and replacing a paused task resumes without extra waiting', () => {
  const f = fixture();
  f.life.command({ itemId: 'bedroom.bed', actionId: 'sleep' });
  f.add(1000);
  f.life.pause();
  const position = f.life.snapshot().position,
    phase = f.life.snapshot().current.phase,
    needs = f.life.snapshot().needs;
  const endsAt = f.life.state.current.endsAt;
  f.set(endsAt + 20_000);
  f.life.advance();
  assert.deepEqual(f.life.snapshot().position, position);
  assert.deepEqual(f.life.snapshot().needs, needs);
  assert.equal(f.life.snapshot().current.phase, phase);
  f.life.command({ itemId: 'living.sofa', actionId: 'sit' });
  const duration = f.life.state.current.arrivalAt - f.life.state.current.startedAt;
  f.add(10_000);
  f.life.resume();
  assert.equal(f.life.state.current.startedAt, f.now());
  assert.equal(f.life.state.current.arrivalAt - f.now(), duration);
  f.add(500);
  f.life.advance();
  assert.notDeepEqual(f.life.snapshot().position, position);
});

test('background rule activities use prepared graph routes without geometry search', () => {
  const f = fixture();
  let prepared = 0;
  const original = f.life.navigation.preparedRoute.bind(f.life.navigation);
  f.life.navigation.preparedRoute = (...args) => {
    prepared++;
    return original(...args);
  };
  f.life.navigation.route = () => {
    throw Error('Detailed navigation must not run in the background');
  };
  f.life.navigation.visible = () => {
    throw Error('Geometry scans must not run in the background');
  };
  f.add(20 * 60_000);
  f.life.advance(f.now(), { visible: false });
  assert.ok(prepared > 3);
  assert.ok(f.life.state.recent.some(event => event.outcome === 'completed'));
  assert.equal(f.life.snapshot().simulation, 'background');
});

test('a cancelled mid-route rest point can resume background activities without geometry scans', () => {
  const f = fixture();
  f.life.command({ itemId: 'bedroom.bed', actionId: 'sleep' });
  f.add(1200);
  f.life.cancel();
  f.life.navigation.route = () => {
    throw Error('Unexpected detailed route');
  };
  f.life.navigation.visible = () => {
    throw Error('Unexpected geometry scan');
  };
  f.add(20_000);
  f.life.advance(f.now(), { visible: false });
  assert.equal(f.life.state.current.source, 'autonomous');
});

test('offline completion is idempotent and very long absences have bounded work', () => {
  const f = fixture();
  f.life.settings({ autonomy: false });
  const task = f.life.command({ itemId: 'living.sofa', actionId: 'sit' }).current;
  const saved = f.life.export();
  f.set(task.endsAt + 5_000);
  const restored = new HomeLife({ layout, state: saved, clock: f.now });
  restored.advance(f.now(), { offline: true });
  assert.equal(restored.state.items['living.sofa'].uses, 1);
  restored.advance(f.now(), { offline: true });
  assert.equal(restored.state.items['living.sofa'].uses, 1);
  restored.settings({ autonomy: true });
  const start = performance.now();
  restored.advance(f.now() + 365 * 24 * 60 * 60_000, { offline: true });
  assert.ok(performance.now() - start < 1000);
  assert.equal(restored.offline.approximate, true);
  assert.ok(restored.offline.completed <= 129);
  assert.ok(Object.values(restored.state.needs).every(value => value >= 0 && value <= 100));
});

test('hidden and visible routines cook then eat once across reload; a manual interruption yields to the current time window', () => {
  let now = Date.UTC(2026, 0, 2, 4); // Shanghai noon
  const create = state =>
    new HomeLife({ layout, state, clock: () => now, timezone: 'Asia/Shanghai' });
  let life = create();
  const visible = create();
  now += 20_000;
  assert.equal(life.advance(now, { visible: false }).current.actionId, 'cook');
  assert.equal(visible.advance(now, { visible: true }).current.id, life.state.current.id);
  now = life.state.current.endsAt + 1600;
  life.advance();
  visible.advance();
  assert.equal(life.state.current.actionId, 'eat');
  assert.equal(life.state.moments[0].text, '在厨房准备了午饭');
  const saved = life.export();
  life = create(saved);
  now = life.state.current.endsAt;
  life.advance(now, { offline: true });
  visible.advance();
  assert.deepEqual(life.export(), visible.export());
  assert.deepEqual(
    life.state.moments.map(m => m.text),
    ['在厨房准备了午饭', '在餐桌吃了午饭']
  );
  now = Date.UTC(2026, 0, 2, 6, 15);
  life.advance();
  assert.equal(life.schedule().period, '午后小憩');
  const task = life.command({ itemId: 'engawa.chair', actionId: 'sit' }).current;
  assert.equal(task.source, 'manual');
  life.settings({ autonomy: false });
  now = Date.UTC(2026, 0, 2, 10);
  life.advance();
  assert.equal(life.state.current, null);
  life.settings({ autonomy: true });
  now += 1100;
  assert.equal(life.advance().current.routine.key, '2026-01-02/dinner');
  assert.equal(life.state.economy.balance, 100);
});

test('night sleep persists across midnight and DST, wakes at local seven and stays interruptible', () => {
  // New York skips 02:00 in this night.
  let now = Date.UTC(2026, 2, 8, 4, 10);
  const create = state =>
    new HomeLife({ layout, state, clock: () => now, timezone: 'America/New_York' });
  let life = create();
  now += 20_000;
  life.advance();
  const task = life.state.current;
  assert.equal(task.actionId, 'sleep');
  assert.equal(task.endsAt, Date.UTC(2026, 2, 8, 11));
  const saved = life.export();
  now = Date.UTC(2026, 2, 8, 9);
  life = create(saved);
  life.advance(now, { offline: true });
  assert.equal(life.state.current.id, task.id);
  assert.equal(life.schedule().period, '夜间睡眠');
  assert.equal(life.state.moments.length, 0);
  now = task.endsAt + 2000;
  life.advance();
  assert.equal(life.state.current.actionId, 'brush');
  assert.equal(
    life.state.recent.filter(e => e.id === task.id && e.outcome === 'completed').length,
    1
  );
  assert.equal(life.command({ itemId: 'living.sofa', actionId: 'tv' }).current.source, 'manual');
});

test('paused overnight sleep resumes according to the current civil period', () => {
  let now = Date.UTC(2026, 0, 2, 23, 30);
  const life = new HomeLife({ layout, timezone: 'UTC', clock: () => now });
  now += 20000;
  life.advance();
  life.pause();
  const needs = { ...life.state.needs };
  now += 11 * 3600000;
  life.advance();
  assert.deepEqual(life.state.needs, needs);
  life.resume();
  now += 2000;
  life.advance();
  assert.equal(life.state.current.itemId, 'study.desk');
  assert.equal(
    life.state.recent.filter(r => r.actionId === 'sleep' && r.outcome === 'completed').length,
    0
  );
});

test('paused saves stay paused offline and wall-clock rollback preserves remaining durations', () => {
  const f = fixture();
  f.life.command({ itemId: 'bedroom.bed', actionId: 'sleep' });
  f.add(800);
  f.life.pause();
  const saved = f.life.export(),
    position = f.life.state.position;
  f.add(4 * 60 * 60_000);
  const restored = new HomeLife({ layout, state: saved, clock: f.now });
  restored.advance(f.now(), { offline: true });
  assert.deepEqual(restored.state.position, position);
  assert.equal(restored.state.paused, true);
  restored.resume();
  assert.equal(restored.state.current.endsAt - f.now(), saved.current.endsAt - saved.pausedAt);
  const backwards = normalizeLifeState(saved, layout, saved.updatedAt - 300_000);
  assert.equal(
    backwards.current.endsAt - backwards.updatedAt,
    saved.current.endsAt - saved.updatedAt
  );
});

test('electrical defaults match the scene and toggle changes the saved state once', () => {
  const f = fixture();
  for (const id of ['living.tv', 'study.laptop', 'bedroom.bedside', 'genkan.washer'])
    assert.equal(f.life.state.items[id].on, true, id);
  const task = f.life.command({ itemId: 'bedroom.bedside', actionId: 'toggle' }).current;
  f.set(task.endsAt);
  f.life.advance();
  assert.equal(f.life.state.items['bedroom.bedside'].on, false);
  const restored = new HomeLife({ layout, state: f.life.export(), clock: f.now });
  assert.equal(restored.state.items['bedroom.bedside'].on, false);
});

test('walk validates the floor, ignores client height and rejects blocked/outside destinations', () => {
  const f = fixture();
  const value = f.life.walk({ position: [0.95, 999, 9.45] });
  assert.equal(value.current.destination[1], 0.327);
  assert.throws(() => f.life.walk({ position: [999, 0, 999] }), /地面/);
  assert.throws(() => f.life.walk({ position: [0, 0, NaN] }), /地面/);
  const bed = layout.items.find(i => i.id === 'bedroom.bed').actions[0].target;
  assert.throws(() => f.life.walk({ position: bed }), /地面/);
});

test('migration and saves exclude non-household data and skip malformed jobs', () => {
  const f = fixture();
  const raw = {
    ...f.life.export(),
    version: 0,
    figure: 'private-fixture-sentinel',
    chat: [{ text: 'not-household' }],
    unknown: 'not-household',
  };
  const normalized = normalizeLifeState(raw, layout, f.now());
  assert.equal(normalized.version, 8);
  assert.ok(!JSON.stringify(normalized).includes('private-fixture-sentinel'));
  assert.ok(!JSON.stringify(normalized).includes('not-household'));
  f.life.command({ itemId: 'living.sofa', actionId: 'sit' });
  const bad = f.life.export();
  bad.current.actionId = 'unavailable';
  assert.equal(normalizeLifeState(bad, layout, f.now()).current, null);
  const crossed = f.life.export();
  crossed.current.route = [
    { position: layout.spawn, at: 1 },
    { position: [999, 0, 999], at: 2 },
  ];
  assert.equal(normalizeLifeState(crossed, layout, f.now()).current, null);
});

test('unwalkable or missing positions fall back to spawn without weakening version checks', () => {
  const f = fixture();
  const saved = f.life.export();
  for (const position of [[999, 0, 999], null, [0, 0], undefined]) {
    const raw = { ...saved, position };
    assert.deepEqual(normalizeLifeState(raw, layout, f.now()).position, layout.spawn);
    assert.deepEqual(fixture(raw).life.state.position, layout.spawn);
  }
  for (const raw of [null, 0, [], {}, { ...saved, version: -1 }])
    assert.throws(() => normalizeLifeState(raw, layout, f.now()));
  assert.throws(() => normalizeLifeState({ ...saved, version: 9 }, layout, f.now()), {
    code: 'HOME_SAVE_UNSUPPORTED',
  });
});

test('obsolete tasks and routine steps leave the household and surviving queue intact', () => {
  const f = fixture();
  const { life } = f;
  life.settings({ autonomy: false });
  life.state.economy.stock.carrot = 7;
  life.state.economy.balance = 53;
  life.command({ itemId: 'plot-1', actionId: 'sow', cropId: 'spring-onion' });
  f.set(life.state.current.endsAt + 1);
  life.advance();
  life.command({ itemId: 'living.sofa', actionId: 'sit' });
  life.command({ itemId: 'study.desk', actionId: 'read', enqueue: true });
  life.command({ itemId: 'bedroom.bed', actionId: 'nap', enqueue: true });
  const saved = life.export();
  saved.routine = { key: '2026-01-02/morning', index: 99 };
  saved.queue[0].bookId = 'removed-book';
  for (const change of [
    { itemId: 'removed' },
    { destination: [999, 0, 999] },
    { route: [null] },
    { source: 'autonomous', routine: { key: '2026-01-02/morning', index: 1 } },
    { source: 'autonomous', routine: saved.routine },
  ]) {
    const raw = structuredClone(saved);
    Object.assign(raw.current, change);
    const restored = new HomeLife({ layout, state: raw, clock: f.now });
    assert.equal(restored.state.current, null);
    assert.equal(restored.state.routine, null);
    assert.deepEqual(
      restored.state.queue.map(task => task.id),
      [saved.queue[1].id]
    );
    assert.deepEqual(restored.state.economy, saved.economy);
    assert.deepEqual(restored.state.garden.plots, saved.garden.plots);
    restored.advance();
    assert.equal(restored.state.current.id, saved.queue[1].id);
  }
});

test('retired books and chapters heal without losing valid bookmarks', () => {
  const f = fixture();
  const book = BOOKS[0];
  f.life.command({ itemId: 'study.books', actionId: 'read', bookId: book.id });
  const saved = f.life.export();
  saved.current.chapter = book.chapters.length;
  saved.library = {
    selected: 'gone',
    marks: {
      gone: { count: 1, finished: false },
      [book.id]: { count: book.chapters.length + 1, finished: false },
    },
  };
  const healed = fixture(saved).life.state;
  assert.equal(healed.current, null);
  assert.deepEqual(healed.library, {
    selected: null,
    marks: {
      [book.id]: { count: book.chapters.length, finished: true },
    },
  });
});

test('missing garden plan steps cancel remaining work without consuming seeds', () => {
  const f = fixture();
  f.life.state.economy.stock['seed-carrot'] = 1;
  f.life.gardenPlan({ cropId: 'carrot', plotIds: ['plot-1'] });
  const saved = f.life.export();
  saved.current.planId = 'garden-plan-999';
  const restored = fixture(saved).life;
  assert.equal(restored.state.current, null);
  assert.deepEqual(restored.state.queue, []);
  assert.equal(restored.snapshot().inventory.items[0].available, 1);
  assert.ok(
    saved.plans[0].taskIds.every(id => restored.state.plans[0].outcomes[id] === 'cancelled')
  );
});
