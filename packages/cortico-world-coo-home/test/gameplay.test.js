import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { HomeLife, normalizeLifeState } from '../src/life.js';
import { DECOR, normalizeDecor } from '../src/decor.js';
import { canonicalAction, interactiveItem } from '../src/activities.js';
import { WISHES, chooseWish, savedWish, liveWish, wishInfo, wishMessage } from '../src/wishes.js';
import { favoriteSkill, skillLevel, collections } from '../src/journal.js';
import { designs } from '../src/postcards.js';
import { BOOKS } from '../src/library.js';
import { atmosphereOptions, resolveAtmosphere } from '../data/season-clock.js';

const layout = JSON.parse(
  await readFile(new URL('../data/home-layout.json', import.meta.url), 'utf8')
);
const start = Date.UTC(2026, 11, 12, 10);
function home(state) {
  let now = state?.updatedAt ?? start,
    serial = 0;
  const life = new HomeLife({ layout, state, timezone: 'UTC', clock: () => now });
  if (!state) life.settings({ autonomy: false });
  function advance(time) {
    now = time;
    return life.advance(now);
  }
  function done() {
    const { endsAt } = life.state.current;
    advance(endsAt + 1);
    return endsAt;
  }
  function trade(kind, itemId, quantity = 1, more = {}) {
    return life.commerce({
      kind,
      lines: [{ itemId, quantity }],
      requestId: now + ':gameplay-' + ++serial,
      ...more,
    });
  }
  const act = (itemId, actionId, more = {}) => life.command({ itemId, actionId, ...more }).current;
  return { life, advance, done, trade, act, now: () => now };
}

test('calendar follows local midnight, rolls over New Year and respects reversible overrides', () => {
  const at = (month, day, hour = 0, options = {}) =>
    resolveAtmosphere(options, new Date(2026, month - 1, day, hour));
  for (let month = 1; month <= 12; month++) {
    const season = [
      'winter',
      'winter',
      'spring',
      'spring',
      'spring',
      'summer',
      'summer',
      'summer',
      'autumn',
      'autumn',
      'autumn',
      'winter',
    ][month - 1];
    assert.equal(at(month, 12).season, season);
  }
  assert.equal(at(11, 30, 23).holiday, 'none');
  const christmas = { season: 'winter', weather: 'snow', holiday: 'christmas' };
  assert.deepEqual(at(12, 1), christmas);
  assert.deepEqual(at(12, 26, 23), christmas);
  assert.equal(at(12, 27).holiday, 'none');
  assert.equal(at(12, 31).holiday, 'newyear');
  assert.equal(at(1, 7, 23).holiday, 'newyear');
  assert.equal(at(1, 8).holiday, 'none');
  assert.deepEqual(at(12, 24, 18, { season: 'summer', weather: 'rain' }), {
    season: 'summer',
    weather: 'rain',
    holiday: 'none',
  });
  assert.deepEqual(at(4, 3, 18, { holiday: 'christmas', season: 'winter' }), christmas);
  assert.deepEqual(at(5, 10, 0), at(5, 10, 5));
  const weather = new Set(Array.from({ length: 7 }, (_, i) => at(5, 10 + i).weather));
  assert.deepEqual(weather, new Set(['clear', 'rain']));
  assert.throws(() => atmosphereOptions({ holiday: 'shop' }));
  assert.throws(() => atmosphereOptions({ weather: 'constructor' }));
  assert.throws(() => atmosphereOptions({ season: 'spring', price: 0 }));
});

test('only purposeful actions are exposed, with dedicated panel-only controls for decor and prints', () => {
  const { life } = home();
  const actions = life.catalog.flatMap(item => item.actions.map(act => act.canonical));
  for (const id of ['wear', 'open', 'take', 'dress', 'store', 'phone', 'heat'])
    assert.ok(!actions.includes(id), id);
  for (const item of layout.items)
    assert.equal(
      interactiveItem(item.id),
      life.panelCatalog.some(i => i.id === item.id),
      item.id
    );
  for (const id of ['bedroom.wardrobe', 'corridor.gallery']) {
    assert.equal(
      life.catalog.find(i => i.id === id),
      undefined
    );
    assert.deepEqual(life.panelCatalog.find(i => i.id === id).actions, []);
  }
  assert.throws(() => life.command({ itemId: 'bedroom.wardrobe', actionId: 'dress' }));
  for (const id of Object.keys(DECOR)) assert.ok(life.panelCatalog.some(i => i.id === id));
  const tasks = Object.keys(WISHES).map(key =>
    wishInfo({ key, plotId: key === 'sow' ? 'plot-1' : undefined })
  );
  assert.equal(tasks.length, 12);
  for (const { itemId, actionId, question } of tasks) {
    assert.match(question, /我/);
    assert.doesNotMatch(question, /一起|陪我/);
    assert.ok(
      life.catalog.find(i => i.id === itemId)?.actions.some(a => a.canonical === actionId),
      itemId + ' ' + actionId
    );
    assert.equal(life.checkAction(itemId, actionId), undefined);
  }
});

test('wish timing is stable, a recently planted crop is not asked for again and legacy offers still resolve', () => {
  const f = home();
  const view = {
    ...f.life.snapshot(),
    schedule: {},
    autonomy: true,
    manualUntil: 0,
    needs: { hunger: 72, energy: 67, hygiene: 74, comfort: 75 },
  };
  const now = start + 9 * 3600000,
    until = now + 1800000;
  const offer = i => chooseWish(view, now, '2026-12-12', 19, i, until, 0);
  const choices = Array.from({ length: 256 }, (_, i) => offer(i));
  assert.ok(!choices.some(c => c.key === 'nap'), 'No late naps');
  const afternoon = Array.from({ length: 128 }, (_, i) =>
    chooseWish(view, now - 4 * 3600000, '2026-12-12', 15, i, until - 4 * 3600000, 0)
  );
  assert.deepEqual(
    new Set([...choices, ...afternoon].filter(Boolean).map(c => c.key)),
    new Set(Object.keys(WISHES))
  );
  assert.deepEqual(offer(5), choices[5]);
  const sow = choices.find(c => c.key === 'sow');
  assert.deepEqual(savedWish(sow), sow);
  assert.match(wishMessage(sow), /小葱/);
  assert.equal(liveWish(sow, view, until, 19), null);
  assert.equal(liveWish(sow, { ...view, paused: true }, now, 19), null);
  assert.equal(liveWish(sow, { ...view, manualUntil: now + 1 }, now, 19), null);
  assert.equal(liveWish(sow, { ...view, queue: [{}] }, now, 19), null);
  view.recent = [{ actionId: '播种', at: now - 100, outcome: 'completed' }];
  for (let i = 0; i < 128; i++) assert.notEqual(offer(i)?.key, 'sow');
  const tv = savedWish({
    id: 'tv-0123456789abcdef0123',
    issuedAt: now,
    expiresAt: until,
    manualUntil: 0,
  });
  assert.equal(wishInfo(tv).itemId, 'living.sofa');
  assert.equal(wishInfo(tv).actionId, 'tv');
  assert.doesNotMatch(wishMessage(tv), /一起|陪我/);
  assert.throws(() => savedWish({ ...sow, plotId: 'plot-9' }));
  assert.throws(() => savedWish({ ...sow, key: 'buy' }));
});

test('server prices and pending orders protect the wallet, including on a paused save', () => {
  const f = home(),
    { life } = f;
  const args = { itemId: 'bedroom.bed', styleId: 'indigo', purchase: true };
  for (const change of [
    { price: 1 },
    { purchase: false },
    { purchase: 1 },
    { styleId: 'walnut' },
    { itemId: '__proto__' },
  ]) {
    assert.throws(() => life.setDecor({ ...args, ...change }));
  }
  f.trade('buy', 'food-bento');
  assert.equal(life.snapshot().wallet.available, 72);
  assert.throws(() => life.setDecor(args), /预留/);
  assert.equal(life.snapshot().wallet.balance, 100);
  life.pause();
  const restored = home(life.export());
  assert.throws(() => restored.life.setDecor(args), /预留/);
  restored.life.cancel();
  restored.life.setDecor(args);
  restored.life.setDecor(args);
  assert.equal(restored.life.snapshot().wallet.balance, 24);
  assert.equal(restored.life.snapshot().paused, true);
  const next = home(restored.life.export());
  next.life.setDecor({ ...args, styleId: 'default', purchase: false });
  assert.deepEqual(next.life.state.decor.equipped, {});
  next.life.setDecor({ ...args, purchase: false });
  assert.equal(next.life.snapshot().wallet.available, 24);
  assert.deepEqual(
    normalizeDecor({
      owned: { 'living.rug': ['pine', 'retired', 'pine'], removed: ['old'] },
      equipped: { 'living.rug': 'pine', 'bedroom.bed': 'indigo', removed: 'old' },
    }),
    { owned: { 'living.rug': ['pine'] }, equipped: { 'living.rug': 'pine' } }
  );
});

test('existing living room rugs remain owned when the tatami is uncovered and saved', () => {
  const itemId = 'living.rug',
    { life } = home();
  for (const styleId of ['pine', 'sakura']) life.setDecor({ itemId, styleId, purchase: true });
  const loaded = home(life.export()).life;
  assert.equal(loaded.snapshot().decor.equipped[itemId], 'sakura');
  loaded.setDecor({ itemId, styleId: 'default', purchase: false });
  const restored = home(loaded.export()).life;
  assert.equal(restored.snapshot().decor.equipped[itemId], undefined);
  for (const styleId of ['pine', 'sakura']) {
    restored.setDecor({ itemId, styleId, purchase: false });
    assert.equal(restored.snapshot().decor.equipped[itemId], styleId);
    assert.equal(restored.snapshot().wallet.balance, 2);
  }
});

test('collect only finished experiences, not attempted activities or items in the backpack', () => {
  const f = home(),
    { life } = f;
  const journal = life.state.journal;
  assert.deepEqual(
    collections.map(g => g.items.length),
    [8, 4, 10, 3, 3, 7]
  );
  f.act('study.desk', 'draw');
  life.cancel();
  f.trade('tea', 'tea-sencha');
  life.cancel();
  f.trade('buy', 'food-milk');
  f.done();
  assert.deepEqual(journal.found, {});
  f.trade('consume', 'food-milk');
  const enjoyed = f.done();
  assert.deepEqual(journal.found['food-milk'], { count: 1, at: enjoyed });
  f.trade('tea', 'tea-sencha');
  const served = f.done();
  assert.equal(journal.found['tea-sencha'].at, served);
  life.state.economy.stock.cucumber = 1;
  f.trade('cook', 'dish-cucumber', 1, { eatAfter: true });
  assert.equal(journal.found['dish-cucumber'], undefined);
  const made = f.done();
  f.done();
  assert.deepEqual(journal.found['dish-cucumber'], { count: 1, at: made });
  assert.equal(journal.skills.cooking, 1);
  assert.equal(journal.skills.painting, 0);
  assert.equal(favoriteSkill(journal), 'cooking');
  const book = BOOKS[0];
  for (let i = 0; i < book.chapters.length; i++) {
    f.act('study.books', 'read', { bookId: book.id });
    assert.equal(journal.found[book.id], undefined);
    f.done();
  }
  assert.equal(journal.found[book.id].count, 1);
  assert.equal(favoriteSkill(journal), 'reading');
  assert.deepEqual(home(life.export()).life.state.journal, journal);
});

test('all seven drawings unlock over time and pinning never consumes a drawing or changes the latest design', () => {
  const f = home(),
    { life } = f;
  const journal = life.state.journal;
  assert.throws(() => life.framePostcard('rainy-market'));
  const milestones = {
    1: 'rainy-market',
    2: 'tea-eaves',
    3: 'evening-crossing',
    5: 'sakura-path',
    8: 'summer-lights',
    12: 'maple-moon',
    16: 'snowy-tree',
  };
  let first;
  for (let count = 1; count <= 18; count++) {
    f.act('study.desk', 'draw');
    const stamp = f.done();
    if (count === 1) {
      first = stamp;
      life.framePostcard('rainy-market');
    }
    if (milestones[count]) assert.equal(life.state.postcard.id, milestones[count]);
    assert.equal(journal.pinned, 'rainy-market');
  }
  assert.equal(journal.found['rainy-market'].at, first);
  assert.equal(journal.recent.length, 10);
  assert.equal(skillLevel(journal.skills.painting), 5);
  assert.deepEqual(new Set(Object.keys(journal.found)), new Set(designs.map(d => d.id)));
  const previous = life.state.postcard.id;
  life.framePostcard(null);
  assert.equal(life.state.postcard.id, previous);
});

test('first harvest, higher skill effects and a v7 upgrade preserve real work and avoid invented dates', () => {
  const f = home(),
    { life } = f;
  f.act('plot-1', 'sow', { cropId: 'spring-onion' });
  f.done();
  f.act('plot-1', 'water');
  f.done();
  f.advance(life.state.garden.plots[0].readyAt + 1);
  assert.deepEqual(life.state.journal.found, {});
  f.act('plot-1', 'harvest');
  const at = f.done();
  assert.deepEqual(life.state.journal.found['spring-onion'], { at, count: 1 });
  assert.equal(favoriteSkill(life.state.journal), 'gardening');
  f.act('study.desk', 'draw');
  f.done();
  f.trade('tea', 'tea-matcha');
  f.done();
  f.act('study.desk', 'read');
  const v7 = life.export();
  v7.version = 7;
  for (const name of ['journal', 'decor', 'atmosphere']) delete v7[name];
  const copied = home(v7);
  const restored = copied.life.snapshot();
  assert.equal(restored.current.id, v7.current.id);
  assert.equal(restored.wallet.balance, 64);
  assert.equal(restored.journal.skills.gardening, 1);
  for (const id of ['spring-onion', 'rainy-market', 'tea-matcha'])
    assert.equal(restored.journal.found[id].at, null);
  copied.done();
  assert.equal(copied.life.state.journal.skills.reading, 1);
  const { journal } = copied.life.state;
  journal.skills.gardening = journal.skills.cooking = journal.skills.reading = 16;
  const planting = copied.act('plot-2', 'sow', { cropId: 'spring-onion' });
  assert.equal(planting.endsAt - planting.arrivalAt, 12000);
  copied.done();
  const meal = copied.act('kitchen.stove', 'cook');
  assert.equal(meal.endsAt - meal.arrivalAt, 36000);
  copied.done();
  copied.life.state.needs.comfort = 5;
  copied.act('study.desk', 'read');
  copied.done();
  assert.ok(copied.life.state.needs.comfort > 28);
  const older = copied.life.export();
  older.journal.pinned = 'retired';
  older.journal.recent.unshift('made-up');
  older.journal.found.retired = { count: 1, at: null };
  const healed = normalizeLifeState(older, layout, copied.now()).journal;
  assert.equal(healed.pinned, null);
  assert.deepEqual(healed.found, journal.found);
  assert.deepEqual(healed.recent, journal.recent);
});

test('recent manual pursuits can influence idle choices without overriding needs or spending money', () => {
  const f = home(),
    { life } = f;
  f.act('study.desk', 'draw');
  f.done();
  const time = f.now() + 20000;
  Object.assign(life.state, {
    autonomy: true,
    routine: { key: '2026-12-12/study', index: 1 },
    autoIndex: 4,
  });
  assert.equal(life.automatic(time).actionId, 'draw');
  life.state.needs.hunger = 10;
  life.state.autoIndex = 9;
  assert.equal(life.automatic(time).actionId, 'eat');
  assert.equal(life.snapshot().wallet.balance, 100);
});
