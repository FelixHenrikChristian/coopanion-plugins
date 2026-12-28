import { HomeNavigation, timedRoute, routePosition } from './navigation.js';
import { createNavigationQuery } from '../data/navigation-query.js';
import {
  CROP_CATALOG,
  createGarden,
  normalizeGarden,
  gardenSnapshot,
  advanceGarden,
  validateCrop,
  validateGardenAction,
  applyGardenAction,
  shiftGarden,
  nextGardenCare,
} from './garden.js';
import {
  createEconomy,
  normalizeEconomy,
  economySnapshot,
  economyItem,
  commerceTarget,
  quoteCommerce,
  normalizeQuote,
  quoteFingerprint,
  existingCommerce,
  acceptCommerce,
  cancelCommerce,
  settleCommerce,
  assertResources,
  addHarvest,
  useSeed,
  commerceError,
} from './economy.js';

import { periodAt, routineStep, routineView, wakeTime } from './routine.js';
import { findBook, normalizeLibrary, nextChapter, completeChapter } from './library.js';
import { atmosphereOptions } from '../data/season-clock.js';
import { normalizeDecor, decorStyle, ownsStyle } from './decor.js';
import { playableCatalog, supportedAction, canonicalAction } from './activities.js';
import {
  createJournal,
  normalizeJournal,
  migrateJournal,
  skillLevel,
  practiceTime,
  logCompletion,
  favoriteSkill,
  favorites,
} from './journal.js';
import { rememberMoment, recentMoments } from './moments.js';
import { nextPostcard, normalizePostcard, postcardTitle } from './postcards.js';
const clone = structuredClone,
  clamp = value => Math.max(0, Math.min(100, value));
const NEEDS = ['energy', 'hunger', 'hygiene', 'comfort'];
const RATES = { energy: 0.14, hunger: 0.25, hygiene: 0.1, comfort: 0.12 }; // points per minute
const MAX_QUEUE = 16,
  MAX_EVENTS = 30,
  MAX_TRANSITIONS = 256,
  MAX_OFFLINE = 24 * 60 * 60 * 1000;
const MAX_PLANS = 32,
  PLAN_ID = /^garden-plan-\d+$/,
  TASK_ID = /^task-\d+$/;
const RULES = {
  sit: [35_000, 'rest', { comfort: 10 }],
  nap: [60_000, 'rest', { energy: 25, comfort: 8 }],
  tv: [45_000, 'screen', { comfort: 15 }],
  phone: [25_000, 'screen', { comfort: 6 }],
  rest: [45_000, 'rest', { energy: 8, comfort: 12 }],
  drink: [12_000, 'drink', { hunger: 5, comfort: 6 }],
  read: [50_000, 'reading', { comfort: 16 }],
  inspect: [8_000, 'inspect', { comfort: 2 }],
  toggle: [1800, 'light', {}],
  sleep: [120_000, 'rest', { energy: 55, comfort: 12 }],
  dress: [15_000, 'wardrobe', { comfort: 5 }],
  open: [8_000, 'open', {}],
  look: [10_000, 'look', { comfort: 3 }],
  eat: [40_000, 'meal', { hunger: 40 }],
  tea: [25_000, 'steam', { hunger: 5, comfort: 14 }],
  snack: [18_000, 'meal', { hunger: 20 }],
  wash: [20_000, 'water', { hygiene: 14 }],
  cook: [45_000, 'steam', { hunger: 20, comfort: 6 }],
  heat: [18_000, 'warm', { hunger: 12 }],
  wear: [10_000, 'prepare', { comfort: 4 }],
  take: [8000, 'tidy', {}],
  store: [10_000, 'tidy', { comfort: 4 }],
  laundry: [45_000, 'laundry', { hygiene: 12, comfort: 8 }],
  water: [20_000, 'water', { comfort: 5 }],
  desk: [50_000, 'working', { comfort: 8 }],
  draw: [45_000, 'drawing', { comfort: 14 }],
  type: [45_000, 'screen', { comfort: 8 }],
  shower: [45_000, 'water', { hygiene: 40 }],
  bath: [60_000, 'steam', { hygiene: 40, comfort: 20 }],
  brush: [18_000, 'water', { hygiene: 14 }],
  toilet: [25_000, 'privacy', { hygiene: 8, comfort: 6 }],
  walk: [0, null, {}],
  sow: [15_000, 'garden', { comfort: 4 }],
  harvest: [18_000, 'garden', { comfort: 8 }],
  buy: [10_000, 'checkout', {}],
  sell: [10_000, 'checkout', {}],
  orderTea: [45_000, 'steam', {}],
  consume: [22_000, 'meal', {}],
  shop: [0, null, {}],
  visit: [3000, null, {}],
};
const COMMERCE_ACTIONS = new Set(['buy', 'sell', 'orderTea', 'consume', 'shop']);
const NOTES = {
  draw: '在书桌画一张街角明信片，画好后收进手账。走廊相框默认展示最新作品，也可固定喜欢的一张。',
  dress: '整理衣物，保留当前角色外观。',
  wear: '在玄关准备出门，使用现有动作表示。',
  cook: '模拟简单备餐，以现有动作和独立生活状态表示。',
  laundry: '模拟整理洗衣；未模拟衣物库存。',
  sleep: '使用角色已有休息动作；缺少睡姿时停在床边休息。',
  water: '照看室内植物。',
};
const GARDEN_NOTES = {
  sow: '小葱种子无限免费；其他作物每畦消耗一包对应种子，播种完成才扣除。第一次浇水后开始生长。',
  water: '第一次浇水启动生长，后续浇水只更新湿润状态；不需要反复看管。',
  harvest: '成熟后采收入背包并记录次数，菜畦变空；可以在便利店出售。',
  inspect: '查看作物、湿润状态和距离成熟的时间。',
  look: '查看菜畦的种植进度。',
};
const validPosition = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
const scalar = (value, fallback) => (Number.isFinite(value) ? value : fallback);
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const skippedRows = rows => {
  if (!Array.isArray(rows) || rows.length > 8) throw Error('Invalid skipped garden plots.');
  return rows.map(row => {
    if (
      !plain(row) ||
      !/^plot-[1-8]$/.test(row.itemId) ||
      !CROP_CATALOG.some(crop => crop.id === row.cropId) ||
      !['occupied', 'already-growing', 'already-ripe', 'already-planned'].includes(row.reason)
    )
      throw Error('Invalid skipped garden plot.');
    return { itemId: row.itemId, cropId: row.cropId, reason: row.reason };
  });
};
function checkHarvestTarget(task, plot) {
  if (
    task.harvestCropId &&
    (plot.cropId !== task.harvestCropId || plot.cycle !== task.expectedGardenCycle)
  ) {
    throw Object.assign(Error('原先要采收的作物已变化。'), { code: 'GARDEN_STAGE' });
  }
}
function normalizePlans(raw, stamp) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_PLANS) throw Error('Invalid household plans.');
  const ids = new Set();
  return raw.map(plan => {
    if (
      !plain(plan) ||
      !PLAN_ID.test(plan.id) ||
      ids.has(plan.id) ||
      !CROP_CATALOG.some(crop => crop.id === plan.cropId) ||
      !Array.isArray(plan.taskIds) ||
      plan.taskIds.length < 1 ||
      plan.taskIds.length > 16 ||
      new Set(plan.taskIds).size !== plan.taskIds.length ||
      plan.taskIds.some(id => !TASK_ID.test(id)) ||
      !plain(plan.outcomes) ||
      !Number.isFinite(plan.createdAt)
    )
      throw Error('Invalid garden plan.');
    ids.add(plan.id);
    const outcomes = {};
    for (const [id, outcome] of Object.entries(plan.outcomes)) {
      if (!plan.taskIds.includes(id) || !['completed', 'cancelled', 'superseded'].includes(outcome))
        throw Error('Invalid garden plan outcome.');
      outcomes[id] = outcome;
    }
    return {
      id: plan.id,
      cropId: plan.cropId,
      taskIds: [...plan.taskIds],
      createdAt: stamp(plan.createdAt),
      outcomes,
      skipped: skippedRows(plan.skipped),
    };
  });
}
function planView(plan) {
  const outcomes = Object.values(plan.outcomes),
    completed = outcomes.filter(value => value === 'completed').length,
    cancelled = outcomes.length - completed;
  return {
    ...clone(plan),
    status: completed === plan.taskIds.length ? 'completed' : cancelled ? 'cancelled' : 'accepted',
    completed,
    cancelled,
    total: plan.taskIds.length,
  };
}

export function buildCatalog(layout) {
  return layout.items.map(item => {
    const plot = item.id.startsWith('plot-');
    const actions = item.actions
      .map(action => {
        const value = typeof action === 'string' ? { id: action, label: action } : action;
        const canonical = value.canonicalId ?? value.canonical ?? canonicalAction(value.id),
          rule = RULES[canonical];
        if (
          !rule ||
          (plot && !['look', 'inspect', 'walk', 'sow', 'water', 'harvest'].includes(canonical))
        )
          return null;
        return {
          ...clone(value),
          canonical,
          label: value.label ?? value.id,
          durationMs: rule[0],
          effect: rule[1],
          gains: rule[2],
          description: plot
            ? (GARDEN_NOTES[canonical] ?? '走到菜畦旁。')
            : (NOTES[canonical] ??
              '使用角色已有动作和独立家园状态表示活动；部分电器另有开关效果。'),
          stance: clone(value.stance ?? { position: item.position, facing: [0, 1] }),
          pose: clone(value.pose ?? { kind: 'stand' }),
        };
      })
      .filter(Boolean);
    return {
      id: item.id,
      label: plot ? `菜畦 ${item.id.slice(5)}` : item.label,
      room: item.room,
      position: clone(item.position),
      actions,
      kind: plot ? 'plot' : 'furniture',
    };
  });
}

/** Only public household state is retained; appearance and chat never enter a save. */
export function normalizeLifeState(raw, layout, now) {
  if (plain(raw) && Number.isInteger(raw.version) && raw.version > 8) {
    const error = Error('家园存档来自较新的插件版本。请恢复使用新版插件；现有进度文件已保留。');
    error.code = 'HOME_SAVE_UNSUPPORTED';
    throw error;
  }
  if (!plain(raw) || ![0, 1, 2, 3, 4, 5, 6, 7, 8].includes(raw.version))
    throw Error('Invalid home save version.');
  const migrated =
    raw.version === 0
      ? {
          ...raw,
          version: 1,
          updatedAt: raw.updatedAt ?? raw.lastUpdatedAt,
          current: null,
          queue: [],
          recent: [],
        }
      : raw;
  if (
    !validPosition(migrated.position) ||
    !Number.isFinite(migrated.updatedAt) ||
    !plain(migrated.needs)
  )
    throw Error('Invalid home save.');
  if (migrated.version >= 6 && !plain(migrated.library))
    throw Error('Missing bookshelf in household save.');
  const catalog = buildCatalog(layout),
    itemIds = new Set(layout.items.map(item => item.id)),
    items = {},
    query = createNavigationQuery(layout);
  const allowedActions = new Set([
    'walk',
    ...catalog.flatMap(item => item.actions.map(action => action.id)),
  ]);
  const allowedEffects = new Set(Object.values(RULES).map(rule => rule[1]));
  const offset = Math.min(0, now - migrated.updatedAt),
    stamp = value => scalar(value, now) + offset;
  const plans = normalizePlans(migrated.plans, stamp);
  if (!query.locate(migrated.position)) throw Error('Saved home position is no longer walkable.');
  for (const id of itemIds) {
    const value = migrated.items?.[id];
    if (!plain(value)) continue;
    items[id] = {
      uses: Math.max(0, Math.min(1e8, Math.floor(scalar(value.uses, 0)))),
      lastAction: allowedActions.has(value.lastAction) ? value.lastAction : null,
      effect: allowedEffects.has(value.effect) ? value.effect : null,
      active: false,
      on:
        typeof value.on === 'boolean' ? value.on : layout.defaultFurnitureState?.[id]?.on === true,
    };
  }
  function savedRoutine(value) {
    if (value == null) return null;
    if (!routineStep(value.key, value.index)) throw Error('Invalid saved routine step.');
    return { key: value.key, index: value.index };
  }
  const task = value => {
    if (
      !plain(value) ||
      typeof value.id !== 'string' ||
      !/^task-\d+$/.test(value.id) ||
      !['manual', 'autonomous'].includes(value.source)
    )
      throw Error('Invalid saved task.');
    if (value.itemId !== null && !itemIds.has(value.itemId))
      throw Error('Saved task has an unknown item.');
    if (
      typeof value.actionId !== 'string' ||
      value.actionId.length > 50 ||
      !validPosition(value.destination) ||
      !query.locate(value.destination)
    )
      throw Error('Invalid saved task destination.');
    if (
      value.itemId === null
        ? value.actionId !== 'walk'
        : !catalog.find(i => i.id === value.itemId).actions.some(a => a.id === value.actionId)
    )
      throw Error('Invalid saved furniture action.');
    const gardenCycle = value.gardenCycle ?? null;
    if (gardenCycle !== null && (!Number.isSafeInteger(gardenCycle) || gardenCycle < 0))
      throw Error('Invalid garden task cycle.');
    const sow =
      value.itemId?.startsWith('plot-') &&
      catalog
        .find(item => item.id === value.itemId)
        .actions.find(action => action.id === value.actionId)?.canonical === 'sow';
    const cropId = sow
      ? validateCrop(
          value.cropId ??
            (migrated.version < 3
              ? layout.items.find(item => item.id === value.itemId).cropId
              : undefined)
        )
      : undefined;
    if (!sow && value.cropId !== undefined) throw Error('Unexpected crop selection in saved task.');
    let plan = {};
    if (value.planId !== undefined) {
      const owner = plans.find(plan => plan.id === value.planId);
      if (
        !owner ||
        !owner.taskIds.includes(value.id) ||
        !value.itemId?.startsWith('plot-') ||
        !Number.isSafeInteger(value.expectedGardenCycle) ||
        value.expectedGardenCycle < 0 ||
        value.planCropId !== owner.cropId ||
        owner.outcomes[value.id]
      )
        throw Error('Invalid garden plan task.');
      plan = {
        planId: value.planId,
        planCropId: owner.cropId,
        expectedGardenCycle: value.expectedGardenCycle,
      };
    }
    if (value.harvestCropId !== undefined) {
      if (
        value.planId !== undefined ||
        value.source !== 'manual' ||
        !value.itemId?.startsWith('plot-') ||
        !['harvest', '采收'].includes(value.actionId) ||
        !Number.isSafeInteger(value.expectedGardenCycle) ||
        value.expectedGardenCycle < 1
      )
        throw Error('Invalid harvest invitation task.');
      plan = {
        harvestCropId: validateCrop(value.harvestCropId),
        expectedGardenCycle: value.expectedGardenCycle,
      };
    }
    const paidSeed = sow && cropId !== 'spring-onion',
      seedItemId = paidSeed ? `seed-${cropId}` : null;
    if (migrated.version >= 5 && (value.seedItemId ?? null) !== seedItemId)
      throw Error('Invalid seed reservation.');
    if (value.legacySeedExempt !== undefined && (!paidSeed || value.legacySeedExempt !== true))
      throw Error('Invalid legacy seed allowance.');
    const commerce = value.commerce
      ? { requestId: value.commerce.requestId, quote: normalizeQuote(value.commerce.quote) }
      : null;
    if (commerce) {
      const [target, actionId] = commerceTarget(commerce.quote);
      if (
        migrated.version < 5 ||
        value.source !== 'manual' ||
        value.itemId !== target ||
        value.actionId !== actionId
      )
        throw Error('Invalid saved commerce target.');
    } else if (COMMERCE_ACTIONS.has(value.actionId)) throw Error('Commerce action has no order.');
    const reading = {};
    if (value.bookId !== undefined) {
      const book = findBook(value.bookId);
      if (!book || value.actionId !== 'read') throw Error('Invalid reading selection.');
      reading.bookId = book.id;
      if (value.chapter !== undefined) {
        if (!Number.isInteger(value.chapter) || !book.chapters[value.chapter])
          throw Error('Invalid reading chapter.');
        reading.chapter = value.chapter;
      }
    }
    const routine = savedRoutine(value.routine);
    const legacyDress =
      routine?.key.endsWith('/morning') &&
      routine.index === 1 &&
      value.itemId === 'bedroom.wardrobe' &&
      value.actionId === 'dress';
    if (
      routine &&
      (value.source !== 'autonomous' ||
        (!legacyDress &&
          routineStep(routine.key, routine.index).join('/') !==
            [value.itemId, value.actionId].join('/')))
    )
      throw Error('Invalid routine task.');
    return {
      ...reading,
      ...(routine ? { routine } : {}),
      id: value.id,
      itemId: value.itemId,
      actionId: value.actionId,
      source: value.source,
      destination: clone(value.destination),
      requestedAt: stamp(value.requestedAt),
      gardenCycle,
      ...(sow ? { cropId } : {}),
      ...plan,
      ...(seedItemId ? { seedItemId } : {}),
      ...(paidSeed && (migrated.version < 5 || value.legacySeedExempt)
        ? { legacySeedExempt: true }
        : {}),
      ...(commerce ? { commerce } : {}),
    };
  };
  let current = null;
  if (migrated.current) {
    const value = migrated.current;
    current = task(value);
    if (
      current.itemId?.startsWith('plot-') &&
      ['sow', 'water', 'harvest'].includes(
        catalog
          .find(item => item.id === current.itemId)
          .actions.find(action => action.id === current.actionId).canonical
      ) &&
      current.gardenCycle === null
    )
      throw Error('Missing current garden task cycle.');
    if (
      !Array.isArray(value.route) ||
      value.route.length < 1 ||
      value.route.length > 2050 ||
      value.route.some(p => !validPosition(p.position) || !Number.isFinite(p.at))
    )
      throw Error('Invalid saved route.');
    for (let i = 1; i < value.route.length; i++)
      if (value.route[i].at < value.route[i - 1].at) throw Error('Invalid route clock.');
    for (let i = 0; i < value.route.length; i++)
      if (
        !query.locate(value.route[i].position) ||
        (i && !query.segmentWalkable(value.route[i - 1].position, value.route[i].position))
      )
        throw Error('Saved route is no longer walkable.');
    if (
      !Number.isFinite(value.startedAt) ||
      !Number.isFinite(value.arrivalAt) ||
      !Number.isFinite(value.endsAt) ||
      value.arrivalAt < value.startedAt ||
      value.endsAt < value.arrivalAt ||
      value.endsAt - value.startedAt >
        (current.routine?.key.endsWith('/night') ? 12 : 1) * 60 * 60 * 1000
    )
      throw Error('Invalid saved activity clock.');
    Object.assign(current, {
      startedAt: stamp(value.startedAt),
      arrivalAt: stamp(value.arrivalAt),
      endsAt: stamp(value.endsAt),
      route: value.route.map(point => ({ position: clone(point.position), at: stamp(point.at) })),
    });
  }
  if (migrated.queue !== undefined && !Array.isArray(migrated.queue))
    throw Error('Invalid saved queue.');
  const queue = (migrated.queue ?? []).slice(0, MAX_QUEUE).map(task),
    garden =
      migrated.version < 2
        ? createGarden(layout)
        : normalizeGarden(migrated.garden, layout, offset, {
            legacy: migrated.version === 2,
            quantitiesKnown: migrated.version >= 4,
          });
  const economy =
    migrated.version < 5
      ? createEconomy(garden)
      : normalizeEconomy(migrated.economy, [current, ...queue], offset, garden.plots);
  const library = normalizeLibrary(migrated.library);
  const postcard =
    migrated.version < 7 ? null : normalizePostcard(migrated.postcard, migrated.updatedAt, offset);
  const legacy = migrated.version < 8;
  if (!legacy && (!plain(migrated.decor) || !plain(migrated.atmosphere)))
    throw Error('Missing household customization.');
  const journal = legacy
    ? migrateJournal({ garden, library, postcard, economy })
    : normalizeJournal(migrated.journal, migrated.updatedAt, offset);
  const decor = normalizeDecor(legacy ? undefined : migrated.decor);
  const atmosphere = atmosphereOptions(legacy ? undefined : migrated.atmosphere);
  return {
    version: 8,
    journal,
    decor,
    atmosphere,
    postcard,
    library,
    layoutVersion: layout.layoutVersion ?? 1,
    revision: Math.max(0, Math.floor(scalar(migrated.revision, 0))),
    counter: Math.max(0, Math.floor(scalar(migrated.counter, 0))),
    updatedAt: Math.min(now, migrated.updatedAt),
    plans,
    economy,
    routine: savedRoutine(migrated.routine),
    moments: recentMoments(migrated.moments, now),
    position: clone(migrated.position),
    needs: Object.fromEntries(NEEDS.map(key => [key, clamp(scalar(migrated.needs[key], 75))])),
    paused: migrated.paused === true,
    pausedAt: stamp(migrated.pausedAt),
    autonomy: migrated.autonomy !== false,
    manualUntil: stamp(migrated.manualUntil),
    nextAutoAt: stamp(migrated.nextAutoAt),
    autoIndex: Math.max(0, Math.floor(scalar(migrated.autoIndex, 0))),
    items,
    current,
    queue,
    garden,
    receipts: (Array.isArray(migrated.receipts) ? migrated.receipts : []).slice(-128).map(value => {
      if (
        !plain(value) ||
        typeof value.key !== 'string' ||
        value.key.length > 96 ||
        typeof value.fingerprint !== 'string' ||
        value.fingerprint.length > 1024 ||
        !plain(value.result) ||
        !['accepted', 'queued', 'no-op', 'cancelled', 'paused', 'resumed', 'declined'].includes(
          value.result.outcome
        ) ||
        (value.result.taskId !== undefined && !TASK_ID.test(value.result.taskId))
      )
        throw Error('Invalid home command receipt');
      const result = {
        ok: true,
        outcome: value.result.outcome,
        ...(value.result.taskId ? { accepted: true, taskId: value.result.taskId } : {}),
      };
      if (value.result.transactionId !== undefined) {
        if (
          !/^trade-\d+$/.test(value.result.transactionId) ||
          !['buy', 'sell', 'tea', 'consume', 'cook'].includes(value.result.kind) ||
          !Number.isSafeInteger(value.result.total) ||
          value.result.total < 0 ||
          value.result.total > 1e9 ||
          !['pending', 'completed', 'cancelled'].includes(value.result.transactionStatus)
        )
          throw Error('Invalid commerce tool receipt.');
        Object.assign(result, {
          transactionId: value.result.transactionId,
          kind: value.result.kind,
          total: value.result.total,
          transactionStatus: value.result.transactionStatus,
          ...(value.result.duplicate === true ? { duplicate: true } : {}),
        });
      }
      if (value.result.taskIds !== undefined) {
        if (
          !Array.isArray(value.result.taskIds) ||
          value.result.taskIds.length > 16 ||
          value.result.taskIds.some(id => !TASK_ID.test(id)) ||
          new Set(value.result.taskIds).size !== value.result.taskIds.length ||
          (value.result.planId !== null && !PLAN_ID.test(value.result.planId))
        )
          throw Error('Invalid garden plan receipt');
        Object.assign(result, {
          accepted: value.result.taskIds.length > 0,
          planId: value.result.planId,
          taskIds: [...value.result.taskIds],
          skipped: skippedRows(value.result.skipped),
        });
      }
      return { key: value.key, fingerprint: value.fingerprint, result };
    }),
    recent: (Array.isArray(migrated.recent) ? migrated.recent : [])
      .filter(
        v =>
          plain(v) &&
          /^task-\d+$/.test(v.id) &&
          allowedActions.has(v.actionId) &&
          ['completed', 'cancelled', 'superseded'].includes(v.outcome)
      )
      .slice(-MAX_EVENTS)
      .map(v => ({
        id: v.id,
        itemId: itemIds.has(v.itemId) ? v.itemId : null,
        actionId: v.actionId,
        outcome: v.outcome,
        at: stamp(v.at),
        ...(typeof v.reason === 'string' ? { reason: v.reason.slice(0, 160) } : {}),
      })),
  };
}

export class HomeLife {
  constructor({
    layout,
    state = null,
    pendingWish = () => null,
    clock = () => Date.now(),
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  } = {}) {
    this.layout = layout;
    this.clock = clock;
    this.timezone = timezone;
    this.navigation = new HomeNavigation(layout);
    this.pendingWish = pendingWish;
    const full = buildCatalog(layout);
    this.catalog = playableCatalog(full);
    this.panelCatalog = playableCatalog(full, true);
    this.itemMap = new Map(full.map(item => [item.id, item]));
    const now = clock();
    this.state = state
      ? normalizeLifeState(state, layout, now)
      : {
          version: 8,
          journal: createJournal(),
          decor: normalizeDecor(),
          atmosphere: atmosphereOptions(),
          postcard: null,
          library: normalizeLibrary(),
          layoutVersion: layout.layoutVersion ?? 1,
          revision: 0,
          counter: 0,
          updatedAt: now,
          position: clone(layout.spawn),
          needs: { energy: 80, hunger: 75, hygiene: 85, comfort: 75 },
          paused: false,
          pausedAt: now,
          autonomy: true,
          manualUntil: 0,
          nextAutoAt: now + 15_000,
          autoIndex: 0,
          items: {},
          moments: [],
          routine: null,
          current: null,
          queue: [],
          recent: [],
          receipts: [],
          plans: [],
          garden: createGarden(layout),
        };
    if (!state) this.state.economy = createEconomy(this.state.garden);
    const grounded = this.navigation.ground(this.state.position);
    if (!grounded) throw Error('Saved home position is no longer walkable.');
    this.state.position = grounded;
    this.navigation.prepare(grounded);
    for (const id of Object.keys(layout.defaultFurnitureState ?? {})) this.itemState(id);
    if (this.state.current) {
      if (this.state.current.actionId === 'read' && this.state.current.chapter === undefined)
        Object.assign(
          this.state.current,
          nextChapter(this.state.library, this.state.current.bookId)
        );
      this.decorate(this.state.current);
      if (
        (this.state.paused ? this.state.pausedAt : this.state.updatedAt) >=
        this.state.current.arrivalAt
      )
        this.arrive(this.state.current);
    }
    for (const queued of this.state.queue) this.definition(queued);
    this.offline = { elapsedMs: 0, simulatedMs: 0, approximate: false, completed: 0 };
    this.visible = false;
  }
  definition(task) {
    if (task.itemId === null && task.actionId === 'walk')
      return {
        canonical: 'walk',
        id: 'walk',
        label: '走到这里',
        durationMs: 0,
        effect: null,
        gains: {},
        pose: { kind: 'stand' },
        stance: { position: task.destination, facing: [0, 1] },
      };
    const item = this.itemMap.get(task.itemId),
      action = item?.actions.find(a => a.id === task.actionId || a.canonical === task.actionId);
    if (!action) throw Error('这个物件暂不支持此动作。');
    if (task.commerce?.quote.kind === 'cook') {
      const meal = economyItem(task.commerce.quote.lines[0].itemId);
      return { ...action, label: '做菜', durationMs: meal.recipe.prepMs, gains: {} };
    }
    if (task.commerce && ['tea', 'consume'].includes(task.commerce.quote.kind)) {
      const product = economyItem(task.commerce.quote.lines[0].itemId);
      return { ...action, durationMs: product.durationMs, gains: {} };
    }
    return action;
  }
  decorate(task) {
    const action = this.definition(task),
      item = this.itemMap.get(task.itemId);
    const word =
      action.pose.kind === 'lying'
        ? 'sleep'
        : action.pose.kind === 'seated'
          ? 'sit'
          : ['nap', 'sleep'].includes(action.canonical)
            ? 'sleep'
            : 'stand';
    Object.assign(task, {
      label: item ? `${item.label} · ${action.label}` : action.label,
      word,
      pose: clone(action.pose),
      effect: action.effect,
      stance: clone(action.stance),
      approach: clone(action.stance.position),
      fallback: clone(
        action.fallback ?? {
          kind: 'standing',
          position: action.stance.position,
          facing: action.stance.facing ?? [0, 1],
        }
      ),
      target: clone(action.target ?? item?.position ?? task.destination),
      facing: clone(action.stance.facing ?? [0, 1]),
      durationMs: task.endsAt === undefined ? action.durationMs : task.endsAt - task.arrivalAt,
    });
    const cropId =
      task.cropId ?? this.state.garden.plots.find(plot => plot.id === task.itemId)?.cropId;
    if (task.bookId && task.chapter !== undefined) {
      const book = findBook(task.bookId);
      task.label = book.title + ' · ' + book.chapters[task.chapter].title;
    }
    if (task.itemId === 'corridor.gallery' && task.actionId === 'look' && this.state.postcard)
      task.label = `欣赏明信片《${postcardTitle(this.state.postcard)}》`;
    if (cropId) task.label += ` · ${CROP_CATALOG.find(crop => crop.id === cropId).label}`;
    if (task.commerce)
      task.label += ` · ${task.commerce.quote.lines.map(row => `${economyItem(row.itemId).label} × ${row.quantity}`).join('、')}`;
    return task;
  }
  export() {
    const task = value =>
      value
        ? Object.fromEntries(
            [
              'id',
              'itemId',
              'actionId',
              'source',
              'destination',
              'requestedAt',
              'startedAt',
              'arrivalAt',
              'endsAt',
              'route',
              'gardenCycle',
              'cropId',
              'planId',
              'planCropId',
              'expectedGardenCycle',
              'harvestCropId',
              'bookId',
              'chapter',
              'seedItemId',
              'legacySeedExempt',
              'commerce',
              'routine',
            ]
              .filter(key => value[key] !== undefined)
              .map(key => [key, clone(value[key])])
          )
        : null;
    return {
      ...clone(this.state),
      current: task(this.state.current),
      queue: this.state.queue.map(task),
    };
  }
  schedule() {
    return routineView(
      this.state.paused ? this.state.pausedAt : this.state.updatedAt,
      this.timezone,
      this.state
    );
  }
  snapshot() {
    const state = clone(this.state),
      now = state.updatedAt,
      time = state.paused ? state.pausedAt : now;
    delete state.receipts;
    delete state.economy;
    if (state.current && time >= state.current.arrivalAt) {
      const { itemId, actionId } = state.current;
      // A request made at the screen can use the same physical seat as a request at the seat.
      const seat =
        actionId === 'tv'
          ? 'living.sofa'
          : itemId === 'study.laptop' && ['type', 'desk'].includes(actionId)
            ? 'study.desk'
            : itemId;
      const device =
        actionId === 'tv'
          ? 'living.tv'
          : ['desk', 'type'].includes(actionId)
            ? 'study.laptop'
            : null;
      for (const id of new Set([seat, device, itemId].filter(Boolean))) {
        state.items[id] = {
          uses: 0,
          lastAction: null,
          on: this.layout.defaultFurnitureState?.[id]?.on === true,
          ...state.items[id],
          active: true,
          effect: state.current.effect,
        };
      }
    }
    if (state.current) {
      state.current.phase = time < state.current.arrivalAt ? 'walking' : 'acting';
      state.current.progress =
        time < state.current.arrivalAt
          ? Math.min(
              1,
              (time - state.current.startedAt) /
                Math.max(1, state.current.arrivalAt - state.current.startedAt)
            )
          : Math.min(
              1,
              (time - state.current.arrivalAt) /
                Math.max(1, state.current.endsAt - state.current.arrivalAt)
            );
    }
    return {
      ...state,
      schedule: this.schedule(),
      plans: state.plans.map(planView),
      garden: gardenSnapshot(this.state.garden, time),
      ...economySnapshot(this.state.economy, [this.state.current, ...this.state.queue]),
      now,
      simulation: this.visible ? 'visible' : 'background',
      offline: clone(this.offline),
    };
  }
  touch() {
    this.state.revision++;
  }
  decay(duration) {
    if (duration <= 0) return;
    for (const key of NEEDS)
      this.state.needs[key] = clamp(this.state.needs[key] - (RATES[key] * duration) / 60_000);
  }
  record(task, outcome, time, reason = null) {
    if (outcome !== 'completed') cancelCommerce(this.state.economy, task, time);
    this.state.recent.push({
      id: task.id,
      itemId: task.itemId,
      actionId: task.actionId,
      outcome,
      at: time,
      ...(reason ? { reason: String(reason).slice(0, 160) } : {}),
    });
    this.state.recent = this.state.recent.slice(-MAX_EVENTS);
    const plan = task.planId && this.state.plans.find(value => value.id === task.planId);
    if (plan) {
      plan.outcomes[task.id] = outcome;
      if (outcome !== 'completed') {
        const remaining = this.state.queue.filter(value => value.planId === plan.id);
        this.state.queue = this.state.queue.filter(value => value.planId !== plan.id);
        for (const next of remaining) this.record(next, outcome, time, '同一园艺计划已停止。');
      }
    }
  }
  itemState(id) {
    return (this.state.items[id] ??= {
      uses: 0,
      lastAction: null,
      effect: null,
      active: false,
      on: this.layout.defaultFurnitureState?.[id]?.on === true,
    });
  }
  makeTask(itemId, actionId, source, time, destination, cropId) {
    const task = {
      id: `task-${++this.state.counter}`,
      itemId,
      actionId,
      source,
      requestedAt: time,
      destination: destination ?? [0, 0, 0],
    };
    const action = this.definition(task);
    if (itemId?.startsWith('plot-') && action.canonical === 'sow') {
      task.cropId = validateCrop(cropId);
      if (cropId !== 'spring-onion') task.seedItemId = `seed-${cropId}`;
    } else if (cropId !== undefined) throw Error('只有播种动作可以选择作物。');
    task.actionId = action.id;
    task.destination = clone(destination ?? action.stance.position);
    return task;
  }
  begin(task, time) {
    // The next action needs resources that have actually settled. Later actions
    // check their own requirements when they start.
    assertResources(this.state.economy, [task], this.state.garden.plots);
    advanceGarden(this.state.garden, time);
    if (task.itemId?.startsWith('plot-')) {
      const action = this.definition(task).canonical,
        plot = validateGardenAction(
          this.state.garden,
          task.itemId,
          action,
          task.expectedGardenCycle ?? null,
          task.cropId
        );
      if (task.planId && action !== 'sow' && plot.cropId !== task.planCropId) {
        const error = Error('菜畦作物已变化，旧园艺计划已停止。');
        error.code = 'GARDEN_STAGE';
        throw error;
      }
      checkHarvestTarget(task, plot);
      task.gardenCycle = plot.cycle;
    }
    const route = this.navigation.preparedRoute(this.state.position, task.destination),
      points = timedRoute(route, time);
    task.route = points;
    task.startedAt = time;
    task.arrivalAt = points.at(-1).at;
    const workMs = practiceTime(this.state.journal, task, this.definition(task).durationMs);
    task.endsAt = task.arrivalAt + workMs;
    if (
      task.source === 'autonomous' &&
      !task.routine &&
      ['read', 'desk', 'rest', 'sit', 'draw', 'cook'].includes(task.actionId)
    ) {
      task.endsAt = task.arrivalAt + practiceTime(this.state.journal, task, 10 * 60_000);
    }
    if (task.routine) {
      task.endsAt = task.routine.key.endsWith('/night')
        ? Math.max(task.arrivalAt, wakeTime(time, this.timezone))
        : task.arrivalAt + workMs * 3;
    }
    if (task.actionId === 'read') Object.assign(task, nextChapter(this.state.library, task.bookId));
    this.decorate(task);
    this.state.current = task;
    if (time >= task.arrivalAt) this.arrive(task);
    this.touch();
  }
  arrive(task) {
    if (!task.itemId) return;
    const item = this.itemState(task.itemId);
    item.active = true;
    if (task.actionId === 'read') this.state.library.selected = task.bookId;
    item.effect = task.effect;
    const screen =
      task.actionId === 'tv'
        ? 'living.tv'
        : ['desk', 'type'].includes(task.actionId)
          ? 'study.laptop'
          : null;
    if (screen) this.itemState(screen).on = true;
  }
  finish(time) {
    const task = this.state.current;
    if (!task) return;
    const action = this.definition(task);
    let harvested = null,
      gains = task.routine?.key.endsWith('/night') ? {} : action.gains;
    try {
      if (task.itemId?.startsWith('plot-')) {
        const garden = clone(this.state.garden),
          economy = clone(this.state.economy),
          plot = garden.plots.find(row => row.id === task.itemId),
          harvestCrop = plot.cropId;
        checkHarvestTarget(task, plot);
        if (action.canonical === 'sow') useSeed(economy, task);
        applyGardenAction(
          garden,
          task.itemId,
          action.canonical,
          time,
          task.gardenCycle,
          task.cropId
        );
        if (action.canonical === 'harvest') {
          addHarvest(
            economy,
            harvestCrop,
            CROP_CATALOG.find(crop => crop.id === harvestCrop).yieldCount
          );
          harvested = harvestCrop;
        }
        this.state.garden = garden;
        this.state.economy = economy;
      }
      if (task.commerce) gains = settleCommerce(this.state.economy, task, time);
    } catch (error) {
      if (!['GARDEN_STAGE', 'HOME_COMMERCE'].includes(error.code)) throw error;
      if (task.itemId) this.itemState(task.itemId).active = false;
      this.state.position = clone(task.route.at(-1).position);
      this.record(task, 'cancelled', time, error.message);
      this.state.current = null;
      this.state.nextAutoAt = time + 12_000;
      this.touch();
      return false;
    }
    if (task.routine) this.state.routine = { ...task.routine };
    let completedDetail =
      task.actionId === 'read' ? completeChapter(this.state.library, task) : null;
    if (task.itemId === 'study.desk' && action.canonical === 'draw') {
      const { skills, found } = this.state.journal;
      this.state.postcard = nextPostcard(
        this.state.postcard,
        time,
        skillLevel(skills.painting + 1),
        found
      );
      completedDetail = {
        kind: 'draw',
        text: `画了一张《${postcardTitle(this.state.postcard)}》明信片${this.state.journal.pinned ? '，收进了手账' : '，挂在了走廊'}`,
      };
    }
    if (action.canonical === 'read' && completedDetail)
      gains = {
        ...gains,
        comfort: gains.comfort + 2 * (skillLevel(this.state.journal.skills.reading) - 1),
      };
    logCompletion(this.state, task, action.canonical, time, harvested, completedDetail);
    rememberMoment(
      this.state.moments,
      task,
      time,
      this.state.economy.transactions.at(-1),
      completedDetail
    );
    for (const [key, gain] of Object.entries(gains))
      this.state.needs[key] = clamp(this.state.needs[key] + gain);
    if (task.itemId) {
      const item = this.itemState(task.itemId);
      item.uses++;
      item.lastAction = task.actionId;
      item.active = false;
      item.effect = task.effect;
      if (action.canonical === 'toggle') item.on = !item.on;
    }
    this.state.position = clone(task.route.at(-1).position);
    this.record(task, 'completed', time);
    this.state.current = null;
    this.state.nextAutoAt = time + (task.routine ? 1500 : 12_000);
    this.touch();
    return true;
  }
  abandon(outcome, time, clearQueue = true) {
    // A user can stop between graph nodes; prepare that new rest point once
    // during the explicit control, so later background activities stay cheap.
    this.navigation.prepare(this.state.position);
    const task = this.state.current;
    if (task) {
      this.record(task, outcome, time);
      if (task.itemId) this.itemState(task.itemId).active = false;
      this.state.current = null;
    }
    if (clearQueue) {
      const pending = this.state.queue;
      this.state.queue = [];
      for (const queued of pending) this.record(queued, outcome, time);
    }
    this.touch();
  }
  automatic(time) {
    if (!this.state.autonomy || time < Math.max(this.state.manualUntil, this.state.nextAutoAt))
      return null;
    const { key, period } = periodAt(time, this.timezone);
    const index = this.state.routine?.key === key ? this.state.routine.index + 1 : 0;
    const step = period.steps[index];
    const needs = this.state.needs;
    const night = period.id === 'night';
    if (
      !night &&
      needs.energy >= 38 &&
      needs.hunger >= 40 &&
      needs.hygiene >= 40 &&
      needs.comfort >= 45
    ) {
      const plot = nextGardenCare(this.state.garden, time);
      if (plot) return this.makeTask(plot, 'water', 'autonomous', time);
    }
    if (step && (night || (needs.energy >= 15 && needs.hunger >= 15 && needs.hygiene >= 15))) {
      const task = this.makeTask(step[0], step[1], 'autonomous', time);
      task.routine = { key, index };
      return task;
    }
    const preferred =
      needs.energy < 38
        ? ['sleep', 'nap', 'rest']
        : needs.hunger < 40
          ? ['eat', 'snack', 'cook']
          : needs.hygiene < 40
            ? ['shower', 'wash', 'bath']
            : needs.comfort < 45
              ? ['tea', 'read', 'rest']
              : ['read', 'rest', 'tea', 'look', 'desk', 'drink', 'sit'];
    const avoid = this.pendingWish(time);
    const choices = this.catalog.flatMap(item =>
      item.actions
        .filter(
          a =>
            preferred.includes(a.canonical) &&
            a.canonical !== avoid &&
            !COMMERCE_ACTIONS.has(a.canonical) &&
            item.kind !== 'plot'
        )
        .map(action => ({ item, action }))
    );
    if (!choices.length) return null;
    choices.sort(
      (a, b) => preferred.indexOf(a.action.canonical) - preferred.indexOf(b.action.canonical)
    );
    const priority =
      needs.energy < 38 || needs.hunger < 40 || needs.hygiene < 40 || needs.comfort < 45;
    const favorite = favoriteSkill(this.state.journal);
    const bias = favorites[favorite];
    if (!priority && bias && this.state.autoIndex % 5 === 4 && bias[1] !== avoid) {
      this.state.autoIndex++;
      return this.makeTask(...bias, 'autonomous', time);
    }
    const chosen = choices[priority ? 0 : this.state.autoIndex++ % choices.length];
    return this.makeTask(chosen.item.id, chosen.action.id, 'autonomous', time);
  }
  advance(
    now = this.clock(),
    { visible = this.visible, offline = false, withSnapshot = true } = {}
  ) {
    if (!Number.isFinite(now)) throw Error('Invalid household clock.');
    now = Math.max(this.state.updatedAt, now);
    this.visible = visible;
    if (this.state.moments.length && this.state.moments[0].at < now - 48 * 3_600_000)
      this.state.moments = recentMoments(this.state.moments, now);
    const start = this.state.updatedAt,
      elapsed = now - start;
    if (this.state.paused) {
      this.state.updatedAt = now;
      if (offline)
        this.offline = { elapsedMs: elapsed, simulatedMs: 0, approximate: false, completed: 0 };
      return withSnapshot ? this.snapshot() : undefined;
    }
    const cutoff = Math.min(now, start + MAX_OFFLINE);
    let time = start,
      transitions = 0,
      completed = 0;
    while (time <= cutoff && transitions < MAX_TRANSITIONS) {
      advanceGarden(this.state.garden, time);
      let task = this.state.current;
      if (!task) {
        const queued = this.state.queue.shift(),
          next = queued ?? this.automatic(time);
        if (next) {
          try {
            this.begin(next, time);
          } catch (error) {
            this.record(next, 'cancelled', time, error.message);
            this.state.nextAutoAt = time + 30_000;
            this.touch();
          }
          transitions++;
          task = this.state.current;
          if (!task) continue;
        } else {
          const due = this.state.autonomy
            ? Math.max(this.state.manualUntil, this.state.nextAutoAt)
            : Infinity;
          const target = due > time ? Math.min(cutoff, due) : cutoff;
          this.decay(target - time);
          time = target;
          if (time === cutoff) break;
          continue;
        }
      }
      const target = Math.min(cutoff, task.endsAt);
      if (task.routine?.key.endsWith('/night')) {
        const sleeping = Math.max(0, target - Math.max(time, task.arrivalAt));
        this.decay(target - time - sleeping + sleeping * 0.2);
        this.state.needs.energy = clamp(this.state.needs.energy + (sleeping / 60_000) * 0.22);
      } else this.decay(target - time);
      time = target;
      this.state.position = routePosition(task.route, Math.min(time, task.arrivalAt));
      this.state.position[1] =
        this.navigation.query.surfaceAt(this.state.position[0], this.state.position[2])?.y ??
        this.state.position[1];
      if (time >= task.arrivalAt) this.arrive(task);
      if (time >= task.endsAt) {
        if (this.finish(task.endsAt)) completed++;
        transitions++;
        if (time === cutoff) break;
      } else break;
    }
    const approximate = time < now;
    if (approximate) {
      // Long absences are bounded: finish the small manual queue exactly, then
      // settle the remaining need drift without hundreds of simulated routes.
      this.decay(now - time);
      if (
        this.state.current &&
        this.state.current.endsAt <= now &&
        this.finish(this.state.current.endsAt)
      )
        completed++;
      if (this.state.autonomy && !this.state.queue.length)
        for (const key of NEEDS) this.state.needs[key] = Math.max(this.state.needs[key], 55);
      if (this.state.autonomy && !this.state.current && !this.state.queue.length) {
        this.state.nextAutoAt = now;
        const next = this.automatic(now);
        if (next) this.begin(next, now);
      }
    }
    advanceGarden(this.state.garden, now);
    this.state.updatedAt = now;
    if (elapsed > 0) this.touch();
    if (offline)
      this.offline = { elapsedMs: elapsed, simulatedMs: time - start, approximate, completed };
    return withSnapshot ? this.snapshot() : undefined;
  }
  gardenAfterPending() {
    const garden = clone(this.state.garden);
    const time = this.state.paused ? this.state.pausedAt : this.state.updatedAt;
    const cancelledPlans = new Set();
    for (const task of [this.state.current, ...this.state.queue]) {
      if (!task?.itemId?.startsWith('plot-') || cancelledPlans.has(task.planId)) continue;
      const action = this.definition(task).canonical;
      if (!['sow', 'water', 'harvest'].includes(action)) continue;
      try {
        checkHarvestTarget(
          task,
          garden.plots.find(plot => plot.id === task.itemId)
        );
        applyGardenAction(
          garden,
          task.itemId,
          action,
          time,
          task.expectedGardenCycle ?? task.gardenCycle ?? null,
          task.cropId
        );
      } catch (error) {
        if (error.code !== 'GARDEN_STAGE') throw error;
        if (task.planId) cancelledPlans.add(task.planId);
      }
    }
    return garden;
  }
  setDecor(input) {
    if (
      !plain(input) ||
      Object.keys(input).some(k => !['itemId', 'styleId', 'purchase'].includes(k))
    )
      throw commerceError('请选择家具和款式。');
    const { itemId, styleId, purchase } = input;
    const style = decorStyle(itemId, styleId);
    if (!style || typeof purchase !== 'boolean') throw commerceError('款式不存在。');
    const { decor, economy, current, queue } = this.state;
    if (!ownsStyle(decor, itemId, styleId)) {
      if (!purchase) throw commerceError('尚未购买这款家具。');
      const { wallet } = economySnapshot(economy, [current, ...queue]);
      if (wallet.available < style.price)
        throw commerceError('可用金币不足，正在结算的订单会预留金币。');
      economy.balance -= style.price;
      (decor.owned[itemId] ??= []).push(styleId);
      // A direct purchase settles now. It has a journal entry but no walking task.
      rememberMoment(
        this.state.moments,
        { id: 'task-' + ++this.state.counter, itemId, source: 'manual' },
        this.state.updatedAt,
        null,
        {
          kind: 'furniture',
          text:
            '为' +
            this.itemMap.get(itemId).label +
            '添了「' +
            style.label +
            '」，花了 ' +
            style.price +
            ' 金币',
        }
      );
    }
    if (styleId === 'default') delete decor.equipped[itemId];
    else decor.equipped[itemId] = styleId;
    this.touch();
  }
  framePostcard(id) {
    if (id !== null && (!postcardTitle({ id }) || !Object.hasOwn(this.state.journal.found, id)))
      throw Error('请先画好这张明信片。');
    this.state.journal.pinned = id;
    this.touch();
  }
  setAtmosphere(options) {
    this.state.atmosphere = atmosphereOptions(options);
    this.touch();
  }
  checkAction(itemId, actionId) {
    const action = this.definition({ itemId, actionId });
    if (!supportedAction(itemId, action.canonical)) throw Error('这个物件暂不支持此动作。');
  }
  command({ itemId, actionId, enqueue = false, cropId, bookId } = {}) {
    if (typeof itemId !== 'string' || typeof actionId !== 'string' || typeof enqueue !== 'boolean')
      throw Error('请选择物件和动作。');
    this.checkAction(itemId, actionId);
    this.advance();
    const now = this.state.updatedAt,
      task = this.makeTask(itemId, actionId, 'manual', now, undefined, cropId);
    if (bookId !== undefined) {
      if (task.actionId !== 'read' || !findBook(bookId)) throw Error('请从书架上选一本书。');
      task.bookId = bookId;
    }
    if (COMMERCE_ACTIONS.has(this.definition(task).canonical))
      throw commerceError('请从购物、出售、茶单或背包中选择具体商品。');
    const queued = enqueue && this.state.current?.source === 'manual';
    if (itemId.startsWith('plot-')) {
      const action = this.definition(task).canonical;
      // A queued action can depend on work still underway. It is validated
      // again when it reaches the front of the queue.
      const plot = queued
        ? this.gardenAfterPending().plots.find(p => p.id === itemId)
        : validateGardenAction(this.state.garden, itemId, action, null, task.cropId);
      if (action === 'harvest' && plot.cropId)
        Object.assign(task, { harvestCropId: plot.cropId, expectedGardenCycle: plot.cycle });
    }
    // Validate reachability before superseding a working manual task.
    this.navigation.route(this.state.position, task.destination);
    assertResources(
      this.state.economy,
      queued ? [this.state.current, ...this.state.queue, task] : [task],
      this.state.garden.plots
    );
    if (queued) {
      if (this.state.queue.length >= MAX_QUEUE)
        throw Error('家园队列已满，请先完成或取消一些任务。');
      this.state.queue.push(task);
    } else {
      this.abandon('superseded', now);
      this.rebasePause(now);
      this.begin(task, now);
    }
    this.state.manualUntil = (this.state.paused ? this.state.pausedAt : now) + 15_000;
    this.touch();
    return this.snapshot();
  }
  commerce({ kind, lines, requestId, enqueue = false, seatId, eatAfter } = {}) {
    if (typeof enqueue !== 'boolean') throw commerceError('交易排队选项无效。');
    const quote = quoteCommerce({ kind, lines, seatId, eatAfter }),
      fingerprint = quoteFingerprint(quote),
      at = Math.max(this.state.updatedAt, this.clock());
    const duplicate = existingCommerce(this.state.economy, requestId, fingerprint, at);
    if (duplicate) return duplicate;
    this.advance();
    const now = this.state.updatedAt,
      queued = enqueue && this.state.current?.source === 'manual';
    const orders = [{ requestId, quote }];
    if (quote.eatAfter)
      orders.push({
        requestId: `${Math.floor(now)}:meal-${this.state.counter + 1}-at-table`,
        quote: quoteCommerce({ kind: 'consume', lines }),
      });
    if (queued && this.state.queue.length + orders.length > MAX_QUEUE)
      throw commerceError('家园队列已满，请先完成或取消一些任务。');
    const tasks = orders.map(order => {
      const [itemId, actionId] = commerceTarget(order.quote),
        task = this.makeTask(itemId, actionId, 'manual', now);
      task.commerce = order;
      this.navigation.route(this.state.position, task.destination);
      return task;
    });
    assertResources(
      this.state.economy,
      queued ? [this.state.current, ...this.state.queue, ...tasks] : tasks,
      this.state.garden.plots
    );
    const receipts = tasks.map((task, i) => ({
      ...task.commerce,
      taskId: task.id,
      time: now,
      queued: queued || i > 0,
    }));
    const check = clone(this.state.economy);
    for (const record of receipts) acceptCommerce(check, record);
    if (!queued) {
      this.abandon('superseded', now);
      this.rebasePause(now);
    }
    const [receipt] = receipts.map(record => acceptCommerce(this.state.economy, record));
    if (queued) this.state.queue.push(...tasks);
    else {
      this.state.queue.push(...tasks.slice(1));
      this.begin(tasks[0], now);
    }
    this.state.manualUntil = (this.state.paused ? this.state.pausedAt : now) + 15_000;
    this.touch();
    return receipt;
  }
  acceptHarvest(offer, enqueue = false) {
    this.advance();
    const now = this.state.updatedAt,
      tasks = [];
    for (const row of offer.plots) {
      const plot = this.state.garden.plots.find(p => p.id === row.itemId);
      if (!plot || plot.stage !== 'ripe' || plot.cropId !== row.cropId || plot.cycle !== row.cycle)
        continue;
      const task = this.makeTask(plot.id, 'harvest', 'manual', now);
      this.navigation.route(this.state.position, task.destination);
      tasks.push(
        Object.assign(task, { expectedGardenCycle: plot.cycle, harvestCropId: plot.cropId })
      );
    }
    if (!tasks.length)
      return {
        ok: true,
        outcome: 'no-op',
        accepted: false,
        taskIds: [],
        planId: null,
        skipped: [],
      };
    const queued = enqueue && this.state.current?.source === 'manual';
    if (queued) {
      if (this.state.queue.length + tasks.length > MAX_QUEUE)
        throw commerceError('家园队列已满，请稍后采收。');
      this.state.queue.push(...tasks);
    } else {
      this.abandon('superseded', now);
      this.rebasePause(now);
      this.begin(tasks[0], now);
      this.state.queue.push(...tasks.slice(1));
    }
    this.state.manualUntil = (this.state.paused ? this.state.pausedAt : now) + 15_000;
    this.touch();
    return {
      ok: true,
      outcome: queued ? 'queued' : 'accepted',
      accepted: true,
      taskId: tasks[0].id,
      taskIds: tasks.map(t => t.id),
      planId: null,
      skipped: [],
    };
  }
  gardenPlan({ plotIds, cropId, enqueue = false } = {}) {
    validateCrop(cropId);
    if (
      !Array.isArray(plotIds) ||
      plotIds.length < 1 ||
      plotIds.length > 8 ||
      new Set(plotIds).size !== plotIds.length ||
      typeof enqueue !== 'boolean'
    )
      throw Error('请选择1–8块不重复的菜畦。');
    this.advance();
    const now = this.state.updatedAt,
      steps = [],
      skipped = [];
    const queued = enqueue && this.state.current?.source === 'manual';
    const garden = queued ? this.gardenAfterPending() : this.state.garden;
    for (const itemId of plotIds) {
      const plot = garden.plots.find(value => value.id === itemId);
      if (!plot) throw Error('找不到计划中的菜畦。');
      const current = this.state.garden.plots.find(value => value.id === itemId);
      const planned = plot.cycle !== current.cycle || plot.stage !== current.stage;
      if (plot.stage !== 'empty' && plot.cropId !== cropId) {
        skipped.push({
          itemId,
          cropId: plot.cropId,
          reason: planned ? 'already-planned' : 'occupied',
        });
        continue;
      }
      if (plot.stage === 'empty')
        steps.push(
          { itemId, actionId: 'sow', cropId, expectedGardenCycle: plot.cycle },
          { itemId, actionId: 'water', expectedGardenCycle: plot.cycle + 1 }
        );
      else if (plot.stage === 'seeded')
        steps.push({ itemId, actionId: 'water', expectedGardenCycle: plot.cycle });
      else
        skipped.push({
          itemId,
          cropId,
          reason: planned
            ? 'already-planned'
            : plot.stage === 'ripe'
              ? 'already-ripe'
              : 'already-growing',
        });
    }
    if (!steps.length)
      return { ok: true, accepted: false, outcome: 'no-op', planId: null, taskIds: [], skipped };
    if (queued && this.state.queue.length + steps.length > MAX_QUEUE)
      throw Error('家园队列已满，请先完成或取消一些任务。');
    // Validate every destination before replacing any running task or modifying
    // a plot. Later stages are validated again at their actual start and finish.
    for (const step of steps) {
      const action = this.definition(step);
      this.navigation.route(this.state.position, action.stance.position);
    }
    const planId = `garden-plan-${this.state.counter + 1}`;
    const tasks = steps.map(step =>
      Object.assign(
        this.makeTask(step.itemId, step.actionId, 'manual', now, undefined, step.cropId),
        { planId, planCropId: cropId, expectedGardenCycle: step.expectedGardenCycle }
      )
    );
    assertResources(
      this.state.economy,
      queued ? [this.state.current, ...this.state.queue, ...tasks] : tasks,
      this.state.garden.plots
    );
    if (!queued) {
      this.abandon('superseded', now);
      this.rebasePause(now);
    }
    this.state.plans.push({
      id: planId,
      cropId,
      taskIds: tasks.map(task => task.id),
      createdAt: now,
      outcomes: {},
      skipped,
    });
    this.state.plans = this.state.plans.slice(-MAX_PLANS);
    if (queued) this.state.queue.push(...tasks);
    else {
      this.begin(tasks[0], now);
      this.state.queue.push(...tasks.slice(1));
    }
    this.state.manualUntil = (this.state.paused ? this.state.pausedAt : now) + 15_000;
    this.touch();
    return {
      ok: true,
      accepted: true,
      outcome: queued ? 'queued' : 'accepted',
      planId,
      taskId: tasks[0].id,
      taskIds: tasks.map(task => task.id),
      skipped,
    };
  }
  autonomous({ operation = 'command', itemId, actionId, position, cropId, bookId } = {}) {
    this.advance();
    const now = this.state.updatedAt;
    if (
      this.state.paused ||
      !this.state.autonomy ||
      now < this.state.manualUntil ||
      this.state.current?.source === 'manual' ||
      this.state.queue.some(task => task.source === 'manual')
    )
      throw Error('手动任务优先，AI 计划已过期。');
    let task;
    if (operation === 'walk') {
      const grounded = this.navigation.ground(position);
      if (!grounded) throw Error('请选择可以行走的地面。');
      task = this.makeTask(null, 'walk', 'autonomous', now, grounded);
    } else if (
      operation === 'command' &&
      typeof itemId === 'string' &&
      typeof actionId === 'string'
    ) {
      this.checkAction(itemId, actionId);
      task = this.makeTask(itemId, actionId, 'autonomous', now, undefined, cropId);
      if (bookId !== undefined) {
        if (actionId !== 'read' || !findBook(bookId)) throw Error('请选择可以阅读的书籍。');
        task.bookId = bookId;
      }
      if (COMMERCE_ACTIONS.has(this.definition(task).canonical) || task.seedItemId)
        throw commerceError('自主生活不会购买、出售或消耗付费物品，请由使用者明确安排。');
      if (itemId.startsWith('plot-'))
        validateGardenAction(
          this.state.garden,
          itemId,
          this.definition(task).canonical,
          null,
          task.cropId
        );
    } else throw Error('AI 只能安排当前家园支持的动作。');
    this.navigation.route(this.state.position, task.destination);
    this.abandon('superseded', now);
    this.begin(task, now);
    this.touch();
    return this.snapshot();
  }
  walk({ position, enqueue = false } = {}) {
    this.advance();
    const grounded = this.navigation.ground(position);
    if (!grounded) throw Error('请选择可以行走的地面。');
    if (typeof enqueue !== 'boolean') throw Error('Invalid walk queue option.');
    this.navigation.route(this.state.position, grounded);
    const now = this.state.updatedAt,
      task = this.makeTask(null, 'walk', 'manual', now, grounded);
    if (enqueue && this.state.current?.source === 'manual') {
      if (this.state.queue.length >= MAX_QUEUE) throw Error('家园队列已满。');
      this.state.queue.push(task);
    } else {
      this.abandon('superseded', now);
      this.rebasePause(now);
      this.begin(task, now);
    }
    this.state.manualUntil = (this.state.paused ? this.state.pausedAt : now) + 15_000;
    this.touch();
    return this.snapshot();
  }
  cancel() {
    this.advance();
    this.abandon('cancelled', this.state.updatedAt);
    this.state.manualUntil =
      (this.state.paused ? this.state.pausedAt : this.state.updatedAt) + 15_000;
    return this.snapshot();
  }
  pause() {
    this.advance();
    if (!this.state.paused) {
      this.state.paused = true;
      this.state.pausedAt = this.state.updatedAt;
      this.touch();
    }
    return this.snapshot();
  }
  rebasePause(now) {
    if (!this.state.paused) return;
    const shift = now - this.state.pausedAt;
    shiftGarden(this.state.garden, shift);
    this.state.nextAutoAt += shift;
    this.state.pausedAt = now;
  }
  resume() {
    const now = Math.max(this.state.updatedAt, this.clock());
    if (this.state.paused) {
      const shift = now - this.state.pausedAt,
        task = this.state.current;
      if (task) {
        for (const key of ['startedAt', 'arrivalAt', 'endsAt']) task[key] += shift;
        for (const point of task.route) point.at += shift;
      }
      if (task?.routine?.key.endsWith('/night')) {
        const { period, key } = periodAt(now, this.timezone);
        if (period.id === 'night') {
          if (task.arrivalAt <= now) {
            task.startedAt = task.arrivalAt = now;
            task.route = [{ at: now, position: clone(this.state.position) }];
          }
          task.routine.key = key;
          task.endsAt = Math.max(task.arrivalAt, wakeTime(now, this.timezone));
        } else {
          this.abandon('superseded', now);
          this.state.nextAutoAt = this.state.pausedAt;
        }
      }
      shiftGarden(this.state.garden, shift);
      this.state.manualUntil += shift;
      this.state.nextAutoAt += shift;
      this.state.paused = false;
      this.state.updatedAt = now;
      this.touch();
    }
    return this.snapshot();
  }
  settings({ autonomy } = {}) {
    if (typeof autonomy !== 'boolean') throw Error('请选择是否开启自主生活。');
    this.advance();
    this.state.autonomy = autonomy;
    if (!autonomy && this.state.current?.source === 'autonomous')
      this.abandon('cancelled', this.state.updatedAt, false);
    this.state.nextAutoAt = (this.state.paused ? this.state.pausedAt : this.state.updatedAt) + 1000;
    this.touch();
    return this.snapshot();
  }
}
