import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HomeLife, normalizeLifeState } from '../src/life.js';
import { CROP_CATALOG } from '../src/garden.js';
import { ECONOMY_CATALOG, quoteCommerce, ECONOMY_LIMIT } from '../src/economy.js';

const layout = JSON.parse(
  readFileSync(new URL('../data/home-layout.json', import.meta.url), 'utf8')
);
// Economy unit tests reuse a known reachable room point; scene/host checks use
// the actual shop entrance, crosswalk, counter and tea cushions.
function action(item, id) {
  const base = structuredClone(item.actions[0]);
  return { ...base, id, canonicalId: id, label: id };
}
const table = layout.items.find(item => item.id === 'dining.dining');
if (!table.actions.some(row => row.id === 'consume')) table.actions.push(action(table, 'consume'));
if (!layout.items.some(item => item.id === 'shop.counter'))
  layout.items.push({
    ...structuredClone(table),
    id: 'shop.counter',
    label: '便利店收银台',
    room: 'shop',
    actions: [action(table, 'buy'), action(table, 'sell')],
  });
for (const id of ['teahouse.cushion.front', 'teahouse.cushion.back'])
  if (!layout.items.some(item => item.id === id))
    layout.items.push({
      ...structuredClone(table),
      id,
      label: '茶房坐垫',
      room: 'teahouse',
      actions: [action(table, 'orderTea'), action(table, 'sit')],
    });
function fixture(state) {
  let now = state?.updatedAt ?? Date.UTC(2030, 0, 1),
    serial = 0;
  const life = new HomeLife({ layout, state, clock: () => now });
  life.settings({ autonomy: false });
  return {
    life,
    now: () => now,
    set(value, { offline = false } = {}) {
      now = value;
      life.advance(now, { offline });
    },
    id() {
      return `${now}:fixture-${++serial}`;
    },
    finish() {
      assert.ok(life.state.current);
      now = life.state.current.endsAt + 1;
      life.advance(now);
    },
    trade(kind, itemId, quantity = 1, extra = {}) {
      return life.commerce({ kind, lines: [{ itemId, quantity }], requestId: this.id(), ...extra });
    },
  };
}
function harvest(f, cropId = 'spring-onion', plotId = 'plot-1') {
  f.life.command({ itemId: plotId, actionId: 'sow', cropId });
  f.finish();
  f.life.command({ itemId: plotId, actionId: 'water' });
  f.finish();
  f.set(f.life.snapshot().garden.plots.find(plot => plot.id === plotId).readyAt);
  f.life.command({ itemId: plotId, actionId: 'harvest' });
  f.finish();
}
const amount = (f, id) =>
  f.life.snapshot().inventory.items.find(item => item.id === id)?.quantity ?? 0;

test('home cooking reserves owned vegetables, settles at the chosen surface, and serves only at the table', () => {
  const recipes = ECONOMY_CATALOG.filter(i => i.recipe);
  assert.ok(recipes.length > 0);
  assert.deepEqual(
    new Set(recipes.flatMap(d => Object.keys(d.recipe.ingredients))),
    new Set(CROP_CATALOG.map(c => c.id))
  );
  for (const dish of recipes) {
    assert.ok(dish.recipe.prepMs > 0);
    assert.ok(
      Object.values(dish.recipe.ingredients).every(
        count => Number.isSafeInteger(count) && count > 0
      )
    );
    const f = fixture();
    const inventory = f.life.state.economy.stock;
    Object.assign(inventory, dish.recipe.ingredients);
    const order = {
      kind: 'cook',
      lines: [{ itemId: dish.id, quantity: 1 }],
      eatAfter: true,
      requestId: f.id(),
    };
    const receipt = f.life.commerce(order);
    assert.equal(f.life.state.current.itemId, dish.recipe.station);
    assert.equal(f.life.state.queue[0].itemId, 'dining.dining');
    assert.ok(f.life.snapshot().inventory.items.every(i => i.available === 0));
    assert.deepEqual(inventory, dish.recipe.ingredients);
    assert.equal(f.life.state.economy.balance, 100);
    const restored = fixture(f.life.export());
    assert.equal(restored.life.commerce(order).transactionId, receipt.transactionId);
    restored.finish();
    assert.equal(restored.life.state.economy.stock[dish.id], 1);
    assert.equal(restored.life.state.current.itemId, 'dining.dining');
    assert.equal(restored.life.state.economy.transactions.at(-1).kind, 'cook');
    const packed = fixture(restored.life.export());
    packed.life.cancel();
    assert.equal(packed.life.state.economy.stock[dish.id], 1);
    restored.finish();
    assert.deepEqual(restored.life.state.economy.stock, {});
    assert.equal(restored.life.state.economy.transactions.at(-1).kind, 'consume');
    assert.ok(
      restored.life.state.moments.some(m => m.kind === 'recipe' && m.text.includes(dish.label))
    );
    f.life.cancel();
    assert.deepEqual(f.life.state.economy.stock, dish.recipe.ingredients);
    assert.ok(f.life.snapshot().inventory.items.every(i => i.reserved === 0));
    assert.throws(() => f.trade('buy', dish.id), /不支持/);
  }
  const empty = fixture();
  assert.throws(() => empty.trade('cook', 'dish-daikon'), /不足/);
  assert.equal(empty.life.state.current, null);
  const f = fixture();
  f.life.state.economy.stock.cucumber = 1;
  f.trade('cook', 'dish-cucumber');
  f.finish();
  assert.deepEqual(f.life.state.economy.stock, { 'dish-cucumber': 1 });
});

test('free onions, profitable crops and purchasable food are available at startup', () => {
  const f = fixture();
  assert.equal(f.life.state.version, 8);
  assert.deepEqual(f.life.snapshot().wallet, { balance: 100, reserved: 0, available: 100 });
  assert.deepEqual(f.life.snapshot().inventory, { items: [], kindCount: 0 });
  const onion = CROP_CATALOG.find(c => c.id === 'spring-onion');
  assert.equal(onion.seedPrice, 0);
  for (const crop of CROP_CATALOG) {
    assert.ok(Number.isSafeInteger(crop.seedPrice) && crop.seedPrice >= 0);
    assert.ok(crop.yieldCount * crop.sellPrice > crop.seedPrice, crop.id);
  }
  const foods = ECONOMY_CATALOG.filter(item => item.category === 'food' && !item.recipe);
  assert.ok(foods.length > 0);
  for (const item of foods) {
    const quote = quoteCommerce({ kind: 'buy', lines: [{ itemId: item.id, quantity: 1 }] });
    assert.ok(quote.total > 0 && item.usable);
  }
  assert.throws(() => f.trade('buy', 'seed-spring-onion'), /无限免费/);
  assert.throws(
    () => f.life.command({ itemId: 'plot-1', actionId: 'sow', cropId: 'carrot' }),
    /种子包数量不足/
  );
  harvest(f);
  assert.equal(amount(f, 'spring-onion'), onion.yieldCount);
  assert.equal(f.life.state.economy.balance, 100);
});

test('sales, shopping and eating settle only after completion and preserve lifetime harvests', () => {
  const f = fixture();
  harvest(f);
  const requestId = f.id(),
    input = { kind: 'sell', lines: [{ itemId: 'spring-onion', quantity: 6 }], requestId };
  const receipt = f.life.commerce(input);
  assert.equal(receipt.total, 12);
  assert.equal(amount(f, 'spring-onion'), 12);
  assert.equal(f.life.state.economy.balance, 100);
  assert.deepEqual(f.life.snapshot().inventory.items[0], {
    id: 'spring-onion',
    category: 'crop',
    cropId: 'spring-onion',
    label: '小葱',
    quantity: 12,
    reserved: 6,
    available: 6,
    unit: '束',
    usable: false,
  });
  f.finish();
  assert.equal(amount(f, 'spring-onion'), 6);
  assert.equal(f.life.state.economy.balance, 112);
  assert.equal(f.life.state.garden.plots[0].harvestedByCrop['spring-onion'], 12);
  f.trade('buy', 'food-milk', 2);
  assert.deepEqual(f.life.snapshot().wallet, { balance: 112, reserved: 20, available: 92 });
  assert.equal(amount(f, 'food-milk'), 0);
  f.finish();
  assert.equal(amount(f, 'food-milk'), 2);
  assert.equal(f.life.state.economy.balance, 92);
  f.life.state.needs.hunger = 10;
  f.trade('consume', 'food-milk');
  assert.equal(amount(f, 'food-milk'), 2);
  f.finish();
  assert.equal(amount(f, 'food-milk'), 1);
  assert.ok(f.life.state.needs.hunger > 20);
  assert.equal(f.life.snapshot().transactions.length, 3);
  assert.deepEqual(
    f.life.snapshot().transactions.map(t => t.coinDelta),
    [12, -20, 0]
  );
});

test('duplicate requests cannot charge twice, change quantities or restart cancelled work', () => {
  const f = fixture(),
    requestId = f.id(),
    input = { kind: 'buy', lines: [{ itemId: 'food-milk', quantity: 2 }], requestId },
    first = f.life.commerce(input),
    counter = f.life.state.counter;
  assert.equal(f.life.commerce(input).duplicate, true);
  assert.equal(f.life.state.counter, counter);
  assert.throws(
    () => f.life.commerce({ ...input, lines: [{ itemId: 'food-milk', quantity: 1 }] }),
    /同一笔交易/
  );
  f.finish();
  const retry = f.life.commerce(input);
  assert.equal(retry.taskId, first.taskId);
  assert.equal(retry.transactionStatus, 'completed');
  assert.equal(f.life.state.current, null);
  assert.equal(f.life.state.economy.balance, 80);
  assert.equal(amount(f, 'food-milk'), 2);
  const second = {
    kind: 'buy',
    lines: [{ itemId: 'seed-carrot', quantity: 2 }],
    requestId: f.id(),
  };
  f.life.commerce(second);
  f.life.cancel();
  assert.equal(f.life.snapshot().wallet.reserved, 0);
  assert.equal(f.life.commerce(second).transactionStatus, 'cancelled');
  assert.equal(f.life.state.current, null);
});

test('replacing a reservation releases it; rejected orders preserve the current task', () => {
  const f = fixture();
  f.trade('buy', 'seed-pepper', 2);
  const first = f.life.state.current.id;
  assert.throws(() => f.trade('buy', 'seed-pepper', 3), /金币不足/);
  assert.equal(f.life.state.current.id, first);
  assert.equal(f.life.snapshot().wallet.available, 0);
  f.trade('buy', 'food-milk', 2);
  assert.equal(f.life.snapshot().wallet.reserved, 20);
  assert.equal(f.life.state.economy.requests[0].status, 'cancelled');
  f.life.command({ itemId: 'living.sofa', actionId: 'sit' });
  assert.equal(f.life.snapshot().wallet.reserved, 0);
  assert.equal(f.life.state.economy.balance, 100);
  assert.equal(amount(f, 'food-milk'), 0);
});

test('a promised harvest can fund a sale and a home-cooked meal in order, even after reopening', () => {
  const f = fixture();
  f.trade('buy', 'seed-cucumber');
  f.finish();
  f.life.gardenPlan({ plotIds: ['plot-1'], cropId: 'cucumber' });
  f.finish();
  f.finish();
  f.set(f.life.snapshot().garden.plots[0].readyAt);
  f.life.command({ itemId: 'plot-1', actionId: 'harvest' });
  const stale = f.life.export();
  stale.current.harvestCropId = 'tomato';
  const wrongTarget = fixture(stale);
  wrongTarget.finish();
  assert.equal(wrongTarget.life.state.recent.at(-1).outcome, 'cancelled');
  assert.equal(wrongTarget.life.state.garden.plots[0].stage, 'ripe');
  assert.equal(amount(wrongTarget, 'cucumber'), 0);
  assert.throws(() => f.trade('sell', 'cucumber', 11, { enqueue: true }), /数量不足/);
  f.life.command({ itemId: 'plot-1', actionId: 'harvest', enqueue: true });
  assert.throws(() => f.trade('sell', 'cucumber', 11, { enqueue: true }), /数量不足/);
  f.trade('sell', 'cucumber', 9, { enqueue: true });
  f.trade('cook', 'dish-cucumber', 1, { eatAfter: true, enqueue: true });
  const before = f.life.export(),
    cancelled = fixture(before);
  cancelled.life.command({ itemId: 'living.tv', actionId: 'tv' });
  assert.equal(cancelled.life.state.garden.plots[0].stage, 'ripe');
  assert.ok(cancelled.life.state.economy.requests.slice(-3).every(r => r.status === 'cancelled'));
  assert.equal(amount(cancelled, 'cucumber'), 0);
  const restored = fixture(before),
    balance = restored.life.state.economy.balance;
  assert.equal(amount(restored, 'cucumber'), 0);
  restored.finish();
  assert.equal(amount(restored, 'cucumber'), 10);
  assert.equal(restored.life.state.current.itemId, 'shop.counter');
  assert.equal(restored.life.state.economy.balance, balance);
  restored.finish();
  assert.equal(amount(restored, 'cucumber'), 1);
  assert.equal(restored.life.state.economy.balance, balance + 90);
  restored.finish();
  assert.equal(amount(restored, 'dish-cucumber'), 1);
  restored.finish();
  assert.equal(amount(restored, 'dish-cucumber'), 0);
  assert.equal(restored.life.state.garden.plots[0].harvests, 1);
  assert.deepEqual(
    restored.life.state.economy.transactions.map(row => row.kind),
    ['buy', 'sell', 'cook', 'consume']
  );
});

test('only ripe yields in the correct cycles fund a mixed sale and subsequent purchase', () => {
  const f = fixture();
  f.trade('buy', 'seed-daikon');
  f.finish();
  for (const [id, crop] of [
    ['plot-1', 'spring-onion'],
    ['plot-2', 'daikon'],
  ]) {
    f.life.gardenPlan({ plotIds: [id], cropId: crop });
    f.finish();
    f.finish();
  }
  f.set(f.life.state.garden.plots[0].readyAt);
  f.life.command({ itemId: 'plot-1', actionId: 'harvest' });
  f.life.command({ itemId: 'plot-2', actionId: 'harvest', enqueue: true });
  assert.throws(() => f.trade('sell', 'daikon', 1, { enqueue: true }), /数量不足/);
  f.life.cancel();
  f.set(f.life.state.garden.plots[1].readyAt);
  f.life.command({ itemId: 'plot-1', actionId: 'harvest' });
  f.life.command({ itemId: 'plot-2', actionId: 'harvest', enqueue: true });
  const sale = f.life.commerce({
    kind: 'sell',
    lines: [
      { itemId: 'spring-onion', quantity: 12 },
      { itemId: 'daikon', quantity: 8 },
    ],
    enqueue: true,
    requestId: f.id(),
  });
  assert.equal(sale.total, 12 * 2 + 8 * 6);
  f.trade('buy', 'food-milk', 12, { enqueue: true });
  const saved = f.life.export(),
    badCycle = structuredClone(saved);
  badCycle.current.expectedGardenCycle++;
  const healed = normalizeLifeState(badCycle, layout, f.now());
  assert.equal(healed.current, null);
  assert.deepEqual(
    healed.queue.map(task => task.itemId),
    ['plot-2']
  );
  assert.ok(healed.economy.requests.every(row => row.status !== 'pending'));
  // Older regular harvest tasks had no invitation binding. Their original
  // current garden cycle is sufficient to restore a valid manual sequence.
  saved.version = 5;
  delete saved.library;
  for (const task of [saved.current, ...saved.queue]) {
    delete task.harvestCropId;
    delete task.expectedGardenCycle;
  }
  const restored = fixture(saved);
  assert.equal(amount(restored, 'spring-onion'), 0);
  assert.equal(amount(restored, 'daikon'), 0);
  while (restored.life.state.current) restored.finish();
  assert.equal(restored.life.state.economy.balance, 100 - 8 + 72 - 120);
  assert.equal(amount(restored, 'food-milk'), 12);
  assert.deepEqual(
    restored.life.state.garden.plots.slice(0, 2).map(p => p.harvests),
    [1, 1]
  );
});

test('queued sale funds a later buy and bought seed supplies a later garden plan', () => {
  const f = fixture();
  harvest(f);
  f.life.state.economy.balance = 0;
  f.trade('sell', 'spring-onion', 12);
  f.trade('buy', 'seed-carrot', 1, { enqueue: true });
  f.life.gardenPlan({ plotIds: ['plot-2'], cropId: 'carrot', enqueue: true });
  assert.equal(f.life.state.economy.balance, 0);
  assert.equal(amount(f, 'seed-carrot'), 0);
  assert.equal(f.life.state.queue.length, 3);
  f.finish();
  assert.equal(f.life.state.economy.balance, 24);
  f.finish();
  assert.equal(f.life.state.economy.balance, 12);
  assert.equal(amount(f, 'seed-carrot'), 1);
  f.finish();
  assert.equal(amount(f, 'seed-carrot'), 0);
  f.finish();
  assert.equal(f.life.snapshot().garden.plots[1].stage, 'seedling');
});

test('failed predecessor never credits coins and dependent purchase is cancelled', () => {
  const f = fixture();
  harvest(f);
  f.life.state.economy.balance = 0;
  f.trade('sell', 'spring-onion', 12);
  f.trade('buy', 'food-milk', 1, { enqueue: true });
  delete f.life.state.economy.stock['spring-onion'];
  f.finish();
  assert.equal(f.life.state.economy.balance, 0);
  assert.equal(amount(f, 'food-milk'), 0);
  assert.equal(f.life.state.current, null);
  assert.ok(f.life.state.economy.requests.every(row => row.status === 'cancelled'));
});

test('paid seed is reserved by each bed, used once on completion and returned when cancelled', () => {
  const f = fixture();
  f.trade('buy', 'seed-carrot', 2);
  f.finish();
  f.life.gardenPlan({ plotIds: ['plot-1', 'plot-2'], cropId: 'carrot' });
  const seed = f.life.snapshot().inventory.items.find(i => i.id === 'seed-carrot');
  assert.equal(seed.quantity, 2);
  assert.equal(seed.reserved, 2);
  assert.equal(seed.available, 0);
  f.finish();
  assert.equal(amount(f, 'seed-carrot'), 1);
  f.life.cancel();
  assert.equal(f.life.snapshot().inventory.items.find(i => i.id === 'seed-carrot').reserved, 0);
  assert.equal(f.life.snapshot().garden.plots[0].stage, 'seeded');
  assert.equal(f.life.snapshot().garden.plots[1].stage, 'empty');
});

test('tea uses the chosen cushion and only a completed visit costs coins and restores comfort', () => {
  const f = fixture();
  f.life.state.needs.comfort = 10;
  f.trade('tea', 'tea-matcha', 1, { seatId: 'teahouse.cushion.back' });
  assert.equal(f.life.state.current.itemId, 'teahouse.cushion.back');
  assert.equal(f.life.state.current.durationMs, 65_000);
  assert.equal(f.life.snapshot().wallet.reserved, 36);
  f.life.cancel();
  assert.equal(f.life.state.economy.balance, 100);
  assert.equal(f.life.snapshot().wallet.reserved, 0);
  f.trade('tea', 'tea-sencha');
  f.finish();
  assert.equal(f.life.state.economy.balance, 80);
  assert.ok(f.life.state.needs.comfort > 30);
  assert.equal(f.life.snapshot().inventory.kindCount, 0);
});

test('saved pending orders, pause, offline completion and repeated restart preserve exact settlement', () => {
  const f = fixture();
  const input = { kind: 'buy', lines: [{ itemId: 'food-bento', quantity: 2 }], requestId: f.id() };
  f.life.commerce(input);
  f.life.pause();
  const saved = f.life.export();
  const restored = fixture(saved);
  restored.set(saved.updatedAt + 3 * 60 * 60_000, { offline: true });
  assert.equal(restored.life.state.economy.balance, 100);
  assert.equal(amount(restored, 'food-bento'), 0);
  restored.life.resume();
  restored.finish();
  assert.equal(restored.life.state.economy.balance, 44);
  assert.equal(amount(restored, 'food-bento'), 2);
  const again = fixture(restored.life.export());
  again.set(again.now() + 4 * 60 * 60_000, { offline: true });
  assert.equal(again.life.state.economy.balance, 44);
  assert.equal(amount(again, 'food-bento'), 2);
  assert.equal(again.life.commerce(input).transactionStatus, 'completed');
});

test('format 4 known harvests migrate once without clearing crop progress or repeating initial coins', () => {
  const f = fixture();
  harvest(f);
  const old = f.life.export();
  old.version = 4;
  delete old.economy;
  const migrated = fixture(old);
  assert.equal(amount(migrated, 'spring-onion'), 12);
  assert.equal(migrated.life.state.economy.balance, 100);
  migrated.trade('sell', 'spring-onion', 6);
  migrated.finish();
  const again = fixture(migrated.life.export());
  assert.equal(amount(again, 'spring-onion'), 6);
  assert.equal(again.life.state.economy.balance, 112);
  assert.equal(again.life.state.garden.plots[0].harvestedByCrop['spring-onion'], 12);
  const ancient = structuredClone(old);
  ancient.version = 3;
  delete ancient.garden.plots[0].harvestedByCrop;
  for (const plot of ancient.garden.plots) delete plot.harvestedByCrop;
  assert.equal(fixture(ancient).life.snapshot().inventory.kindCount, 0);
});

test('old accepted paid crop sowing gets one task-bound exemption and never grants reusable seeds', () => {
  const f = fixture();
  f.life.state.economy.stock['seed-carrot'] = 2;
  f.life.gardenPlan({ plotIds: ['plot-1', 'plot-2'], cropId: 'carrot' });
  const old = f.life.export();
  old.version = 4;
  delete old.economy;
  for (const task of [old.current, ...old.queue]) delete task.seedItemId;
  const migrated = fixture(old);
  assert.equal(migrated.life.state.current.legacySeedExempt, true);
  assert.equal(amount(migrated, 'seed-carrot'), 0);
  migrated.finish();
  assert.equal(migrated.life.snapshot().garden.plots[0].stage, 'seeded');
  const again = fixture(migrated.life.export());
  while (again.life.state.current) again.finish();
  assert.equal(again.life.snapshot().garden.plots[1].stage, 'seedling');
  assert.equal(amount(again, 'seed-carrot'), 0);
  assert.throws(
    () => again.life.command({ itemId: 'plot-3', actionId: 'sow', cropId: 'carrot' }),
    /数量不足/
  );
});

test('paid goods cannot be acquired or consumed through plain or autonomous actions', () => {
  const f = fixture();
  for (const [itemId, actionId] of [
    ['shop.counter', 'buy'],
    ['shop.counter', 'sell'],
    ['teahouse.cushion.front', 'orderTea'],
    ['dining.dining', 'consume'],
  ])
    assert.throws(() => f.life.command({ itemId, actionId }), /选择具体商品/);
  f.life.settings({ autonomy: true });
  f.set(f.now() + 1000);
  for (const [itemId, actionId, cropId] of [
    ['shop.counter', 'buy'],
    ['dining.dining', 'consume'],
    ['plot-1', 'sow', 'carrot'],
  ])
    assert.throws(() => f.life.autonomous({ itemId, actionId, cropId }), /不会购买|手动任务优先/);
  const before = structuredClone(f.life.state.economy);
  f.set(f.now() + 7 * 24 * 60 * 60_000, { offline: true });
  assert.deepEqual(f.life.state.economy, before);
});

test('server catalog rejects price injection, unknown products, excessive totals and expired replay', () => {
  const f = fixture();
  assert.throws(
    () =>
      quoteCommerce({ kind: 'buy', lines: [{ itemId: 'food-milk', quantity: 1, unitPrice: 0 }] }),
    /商品或数量无效/
  );
  assert.throws(() => f.trade('sell', 'food-milk'), /不支持/);
  assert.throws(() => f.trade('buy', 'food-unknown'), /目录/);
  assert.throws(() => f.trade('buy', 'food-milk', 100), /数量无效/);
  assert.throws(() => f.trade('sell', 'pepper', ECONOMY_LIMIT), /金额过大/);
  const input = { kind: 'buy', lines: [{ itemId: 'food-milk', quantity: 1 }], requestId: f.id() };
  f.life.commerce(input);
  f.finish();
  f.set(f.now() + 3 * 24 * 60 * 60_000);
  f.trade('buy', 'food-milk');
  f.finish();
  assert.throws(() => f.life.commerce(input), /已过期/);
  const saved = f.life.export();
  saved.economy.balance = -1;
  assert.throws(() => normalizeLifeState(saved, layout, f.now()));
});

test('sell all supports more than 99 crops without selling reserved purchases or changing history', () => {
  const f = fixture();
  f.life.state.economy.stock.carrot = 120;
  f.trade('sell', 'carrot', 120);
  assert.equal(f.life.snapshot().inventory.items.find(i => i.id === 'carrot').reserved, 120);
  f.finish();
  assert.equal(amount(f, 'carrot'), 0);
  assert.equal(f.life.state.economy.balance, 700);
  const saved = f.life.export(),
    again = fixture(saved);
  assert.equal(again.life.state.economy.balance, 700);
  assert.equal(amount(again, 'carrot'), 0);
  assert.equal(again.life.snapshot().transactions[0].lines[0].quantity, 120);
});

test('stale or unaffordable pending orders release reservations without losing later work', () => {
  const f = fixture();
  f.trade('buy', 'food-milk', 2);
  f.life.command({ itemId: 'living.sofa', actionId: 'sit', enqueue: true });
  for (const change of [
    saved => {
      saved.current = null;
    },
    saved => {
      saved.current.commerce.quote.lines[0].itemId = 'retired';
    },
    saved => {
      saved.current.destination = [999, 0, 999];
    },
    saved => {
      saved.economy.requests = [];
    },
    saved => {
      saved.economy.balance = 1;
    },
  ]) {
    const saved = f.life.export();
    change(saved);
    const restored = fixture(saved).life;
    assert.equal(restored.state.current.id, saved.queue[0].id);
    assert.deepEqual(restored.state.queue, []);
    assert.equal(restored.snapshot().wallet.reserved, 0);
    assert.equal(restored.state.economy.balance, saved.economy.balance);
    assert.ok(restored.state.economy.requests.every(row => row.status === 'cancelled'));
  }
});

test('accepted prices survive retries and settlement while historical receipts are catalog independent', () => {
  const f = fixture();
  const order = { kind: 'buy', lines: [{ itemId: 'food-milk', quantity: 2 }], requestId: f.id() };
  f.life.commerce(order);
  const saved = f.life.export();
  const quote = saved.current.commerce.quote;
  quote.lines[0].unitPrice += 1;
  quote.total = quote.lines[0].unitPrice * 2;
  const restored = fixture(saved);
  const retry = restored.life.commerce(order);
  assert.equal(retry.duplicate, true);
  assert.equal(retry.total, quote.total);
  assert.equal(restored.life.snapshot().wallet.reserved, quote.total);
  restored.finish();
  assert.equal(restored.life.state.economy.balance, saved.economy.balance - quote.total);
  const settled = restored.life.export();
  const row = settled.economy.transactions[0];
  assert.equal(row.lines[0].unitPrice, quote.lines[0].unitPrice);
  Object.assign(row.lines[0], { itemId: 'retired', label: '旧商品', unit: '盒', unitPrice: 17 });
  Object.assign(row, { total: 27, coinDelta: -22, balance: 41 });
  settled.economy.transactions.push(null, {
    ...row,
    id: 'trade-99',
    taskId: 'task-99',
    lines: [null],
  });
  Object.assign(settled.economy.stock, { retired: 5, carrot: 2.7, pepper: -3, cucumber: 1e12 });
  const reloaded = fixture(settled).life;
  assert.deepEqual(reloaded.state.economy.transactions, [row]);
  assert.deepEqual(reloaded.state.economy.stock, {
    'food-milk': 2,
    carrot: 2,
    cucumber: ECONOMY_LIMIT,
  });
  assert.equal(reloaded.commerce(order).transactionStatus, 'completed');
});

test('old and new receipt lists keep pending work and the latest retries within 64 entries', () => {
  const f = fixture();
  f.trade('buy', 'food-milk');
  const saved = f.life.export();
  const pending = saved.economy.requests[0];
  for (let n = 2; n <= 100; n++) {
    saved.economy.requests.push({
      ...pending,
      requestId: f.now() + ':previous-' + n,
      taskId: 'task-' + n,
      transactionId: 'trade-' + n,
      status: 'completed',
      acceptedAt: f.now() - 101 + n,
      settledAt: f.now() - 101 + n,
    });
  }
  saved.counter = 100;
  const restored = fixture(saved);
  const { economy } = restored.life.state;
  assert.equal(economy.requests.length, 64);
  assert.deepEqual(economy.requests[0], pending);
  assert.equal(economy.requests.at(-1).taskId, 'task-100');
  restored.trade('buy', 'food-milk', 1, { enqueue: true, requestId: f.now() + ':added-order' });
  assert.equal(economy.requests.length, 64);
  assert.equal(economy.requests.filter(row => row.status === 'pending').length, 2);
  assert.ok(!economy.requests.some(row => row.taskId === 'task-38'));
  restored.finish();
  restored.finish();
  assert.equal(amount(restored, 'food-milk'), 2);
});
