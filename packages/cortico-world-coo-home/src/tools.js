import { canonicalAction } from './activities.js';
import { CROP_CATALOG, validateCrop } from './garden.js';
import { BOOKS } from './library.js';
import { safeError } from './model.js';

const object = properties => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const cropIds = CROP_CATALOG.map(crop => crop.id);
const bookIds = BOOKS.map(book => book.id);
const seats = ['teahouse.cushion.front', 'teahouse.cushion.back'];
const kinds = ['buy', 'sell', 'tea', 'consume', 'cook'];
const decisions = {
  accept_harvest: 'acceptHarvest',
  accept_wish: 'acceptWish',
  decline_wish: 'declineWish',
};
const operations = ['command', 'walk', 'cancel', 'pause', 'resume'];
const views = ['status', 'catalog'];
const enqueue = { type: ['boolean', 'null'] };
const inspect = {
  name: 'coo_home_inspect',
  strict: true,
  tags: ['read', 'snapshot'],
  summary: {
    zh: '查看家园状态、作息或目录。',
    en: 'Inspect Coo Home status, routine, or catalog.',
  },
  description:
    '先查 catalog 获取合法 ID。status 中 schedule 是作息，current 是当前活动，accepted/queued 仅表示已安排，recent 或 plans 中 completed 才表示完成。回答今天的经历按 localDay 筛选 moments，只转述记录中的事实。',
  parameters: object({
    view: {
      type: 'string',
      enum: views,
      description:
        '查当前状态、需求、菜畦、库存、心愿与近两天片段用 "status"；查家具动作、书籍、作物与商品价格用 "catalog"。',
    },
  }),
};
const act = {
  name: 'coo_home_act',
  strict: true,
  tags: ['act', 'write'],
  summary: {
    zh: '安排家园家具活动、单畦照料、走动或暂停取消。',
    en: 'Schedule furniture actions, single-plot care, walking, or pause/cancel.',
  },
  description:
    'command 指定 itemId 和 actionId，播种需 cropId，read 可选 bookId。walk 指定 position。暂停、继续、取消只填 operation，其余填 null。同一桌面指令有多步时，从第二步起传 enqueue=true。',
  parameters: object({
    operation: { type: 'string', enum: operations },
    itemId: { type: ['string', 'null'] },
    actionId: { type: ['string', 'null'] },
    cropId: { type: ['string', 'null'], enum: [...cropIds, null] },
    bookId: { type: ['string', 'null'], enum: [...bookIds, null] },
    position: { type: ['array', 'null'], items: { type: 'number' }, minItems: 3, maxItems: 3 },
    enqueue,
  }),
};
const gardenPlan = {
  name: 'coo_home_garden_plan',
  strict: true,
  tags: ['act', 'write'],
  summary: {
    zh: '批量安排 1–8 块菜畦的播种与首次浇水。',
    en: 'Plan sowing and initial watering across 1–8 garden beds.',
  },
  description:
    '多畦播种用一次计划，指定不重复的 plotIds 和同一种 cropId。自动补首次浇水，不铲除现有作物。逐项说明 skipped 原因，already-planned 表示已有安排。',
  parameters: object({
    plotIds: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 8 },
    cropId: { type: 'string', enum: cropIds },
    enqueue,
  }),
};
const commerce = {
  name: 'coo_home_commerce',
  strict: true,
  tags: ['act', 'write'],
  summary: {
    zh: '安排便利店买卖、茶房品茶、下厨做菜或享用背包食品。',
    en: 'Schedule convenience-store trades, teahouse visits, cooking, or eating packed food.',
  },
  description:
    '仅按主人明确要求安排。先查 economy 固定价格、wallet 和 inventory 可用量。买卖到便利店结算，tea 可选 seatId；cook 每次选一份带 recipe 的菜，eatAfter=true 表示做好后去吃。transactions 已结算才可报告成交。',
  parameters: object({
    kind: { type: 'string', enum: kinds },
    lines: {
      type: 'array',
      minItems: 1,
      maxItems: 20,
      items: object({
        itemId: { type: 'string' },
        quantity: { type: 'integer', minimum: 1, maximum: 1_000_000_000 },
      }),
    },
    seatId: { type: ['string', 'null'], enum: [...seats, null] },
    eatAfter: { type: ['boolean', 'null'] },
    enqueue,
  }),
};
const offer = {
  name: 'coo_home_offer',
  strict: true,
  tags: ['act', 'write'],
  summary: {
    zh: '在桌面对话中根据主人答复确认采收邀请或家园心愿。',
    en: 'Accept or decline a pending harvest invitation or personal wish in desktop chat.',
  },
  description:
    '仅在主人明确答复刚才的邀请时使用原 offerId。accept_harvest 只采收受邀的成熟作物；accept_wish 或 decline_wish 答复心愿。可查 status 的 life.harvestOffer 和 life.wishOffer。未答、含糊或过期时不派工，禁止代替主人同意。',
  parameters: object({
    decision: { type: 'string', enum: Object.keys(decisions) },
    offerId: { type: 'string' },
  }),
};

const plannerTools = [inspect, act];
const chatTools = [...plannerTools, gardenPlan, commerce];
export const TOOL_SPECS = [...chatTools, offer];

export function toolsFor(source) {
  if (source === 'desktop') return TOOL_SPECS;
  if (source === 'chat') return chatTools;
  if (source === 'autonomous') return plannerTools;
  return [];
}

function invalid(message = '家园操作包含不支持的参数。') {
  throw safeError('HOME_COMMAND', message);
}
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 96;

function actionArgs({ operation, itemId, actionId, cropId, bookId, position, enqueue }) {
  if (!operations.includes(operation)) invalid('请选择有效的家园操作。');
  if (operation === 'command') {
    if (position !== undefined || !validId(itemId) || !validId(actionId))
      invalid('请选择目录中的物件与动作。');
    const args = { operation, itemId, actionId };
    if (bookId !== undefined) {
      if (actionId !== 'read' || !bookIds.includes(bookId)) invalid('请选择书架目录中的书籍。');
      args.bookId = bookId;
    }
    if (canonicalAction(actionId) === 'sow') args.cropId = validateCrop(cropId);
    else if (cropId !== undefined) invalid('只有播种动作可以选择作物。');
    return { ...args, enqueue: enqueue ?? false };
  }
  if ([itemId, actionId, cropId, bookId].some(value => value !== undefined)) invalid();
  if (operation === 'walk') {
    if (!Array.isArray(position) || position.length !== 3 || ![...position].every(Number.isFinite))
      invalid('请选择有效的家园位置。');
    return { operation, position: [...position], enqueue: enqueue ?? false };
  }
  if (position !== undefined || enqueue !== undefined) invalid();
  return { operation };
}

function planArgs({ plotIds, cropId, enqueue }) {
  if (
    !Array.isArray(plotIds) ||
    plotIds.length < 1 ||
    plotIds.length > 8 ||
    new Set(plotIds).size !== plotIds.length ||
    ![...plotIds].every(id => typeof id === 'string' && /^plot-[1-8]$/.test(id))
  )
    invalid('请选择1–8块不重复的菜畦。');
  return {
    operation: 'gardenPlan',
    plotIds: [...plotIds],
    cropId: validateCrop(cropId),
    enqueue: enqueue ?? false,
  };
}

function commerceArgs({ kind, lines, seatId, eatAfter, enqueue }) {
  if (!kinds.includes(kind) || !Array.isArray(lines) || lines.length < 1 || lines.length > 20)
    invalid('请从商品目录选择物品和有效数量。');
  const args = { operation: 'commerce', kind, lines: [] };
  for (const line of lines) {
    if (
      !record(line) ||
      Object.keys(line).length !== 2 ||
      !Object.hasOwn(line, 'itemId') ||
      !Object.hasOwn(line, 'quantity') ||
      !validId(line.itemId) ||
      !Number.isSafeInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > 1_000_000_000
    )
      invalid('请从商品目录选择物品和有效数量。');
    args.lines.push({ itemId: line.itemId, quantity: line.quantity });
  }
  if (eatAfter !== undefined) {
    if (kind !== 'cook' || typeof eatAfter !== 'boolean') invalid('只有做菜可以安排餐后享用。');
    args.eatAfter = eatAfter;
  }
  if (seatId !== undefined) {
    if (kind !== 'tea' || !seats.includes(seatId)) invalid('请选择茶房坐垫。');
    args.seatId = seatId;
  }
  return { ...args, enqueue: enqueue ?? false };
}

function offerArgs({ decision, offerId }) {
  if (
    typeof decision !== 'string' ||
    !Object.hasOwn(decisions, decision) ||
    typeof offerId !== 'string'
  )
    invalid();
  if (decision === 'accept_harvest') {
    if (!/^harvest-[a-f0-9]{20}$/.test(offerId)) invalid('请选择刚刚收到的成熟作物邀请。');
  } else if (!/^(?:wish|tv)-[a-f0-9]{20}$/.test(offerId)) invalid('请选择刚收到的家园心愿。');
  return { operation: decisions[decision], offerId };
}

// Strict Responses sends null slots. Concise callers may omit those same slots.
// Keep the normalized operations stable for existing task receipts.
export function toolArgs(name, raw, source) {
  const spec = toolsFor(source).find(tool => tool.name === name);
  if (!spec || !record(raw)) invalid();
  const { properties } = spec.parameters;
  const args = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!Object.hasOwn(properties, key) || value === undefined) invalid();
    if (value !== null) args[key] = value;
  }
  if (args.enqueue !== undefined && typeof args.enqueue !== 'boolean')
    invalid('排队参数必须是开关。');
  if (spec === inspect) {
    if (!views.includes(args.view)) invalid('请选择要查看的家园信息。');
    return { operation: args.view };
  }
  if (spec === act) return actionArgs(args);
  if (spec === gardenPlan) return planArgs(args);
  if (spec === commerce) return commerceArgs(args);
  if (spec === offer) return offerArgs(args);
  invalid();
}
