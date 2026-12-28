import { ECONOMY_CATALOG } from './economy.js';
import { BOOKS } from './library.js';
import { designs } from './postcards.js';

export const SKILLS = { gardening: '园艺', cooking: '料理', reading: '阅读', painting: '绘画' };
export const STEPS = [0, 5, 8, 12, 16];
export const skillLevel = count => STEPS.filter(n => count >= n).length;
export const favorites = {
  reading: ['study.books', 'read'],
  painting: ['study.desk', 'draw'],
  cooking: ['kitchen.stove', 'cook'],
};
export const collections = [
  {
    id: 'crop',
    name: '菜园收成',
    verb: '采收',
    items: ECONOMY_CATALOG.filter(i => i.category === 'crop'),
  },
  { id: 'recipe', name: '亲手料理', verb: '做好', items: ECONOMY_CATALOG.filter(i => i.recipe) },
  {
    id: 'food',
    name: '便利店风味',
    verb: '尝过',
    items: ECONOMY_CATALOG.filter(i => i.category === 'food' && !i.recipe),
  },
  {
    id: 'tea',
    name: '灯乃庭',
    verb: '品过',
    items: ECONOMY_CATALOG.filter(i => i.category === 'tea'),
  },
  {
    id: 'book',
    name: '读完的书',
    verb: '读完',
    items: BOOKS.map(b => ({ id: b.id, label: b.title })),
  },
  {
    id: 'painting',
    name: '街角明信片',
    verb: '画好',
    items: designs.map(d => ({ ...d, label: d.title })),
  },
];
const validIds = new Set(collections.flatMap(g => g.items.map(i => i.id)));
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const counted = value => Number.isSafeInteger(value) && value >= 0 && value <= 1e9;
export function createJournal() {
  return {
    skills: { gardening: 0, cooking: 0, reading: 0, painting: 0 },
    recent: [],
    found: {},
    pinned: null,
  };
}
// A missing date is deliberate. A pre-upgrade bookmark can prove that a
// book was finished without saying when that happened.
function discover(journal, id, at) {
  if (!validIds.has(id)) return;
  if (!Object.hasOwn(journal.found, id)) journal.found[id] = { at, count: 0 };
  const item = journal.found[id];
  item.count = Math.min(1e9, item.count + 1);
}
function credit(journal, key, manual) {
  journal.skills[key] = Math.min(1e9, journal.skills[key] + 1);
  if (manual) journal.recent = [key, ...journal.recent.slice(0, 9)];
}
export function favoriteSkill(journal) {
  const recent = journal?.recent ?? [];
  if (!recent.length) return null;
  const count = k => recent.filter(v => v === k).length;
  return recent.reduce((best, k) => (count(k) > count(best) ? k : best));
}
export function skillSummary(journal) {
  const favorite = favoriteSkill(journal);
  return {
    favorite: SKILLS[favorite] ?? null,
    levels: Object.fromEntries(
      Object.entries(journal.skills).map(([k, n]) => [SKILLS[k], skillLevel(n)])
    ),
  };
}
export function practiceTime(journal, task, baseMs) {
  const key =
    task.actionId === 'cook' ? 'cooking' : task.itemId?.startsWith('plot-') ? 'gardening' : null;
  return key ? Math.round(baseMs * (1 - 0.05 * (skillLevel(journal.skills[key]) - 1))) : baseMs;
}
export function logCompletion(state, task, canonical, at, harvestCrop, detail) {
  const { journal } = state,
    manual = task.source === 'manual',
    order = task.commerce?.quote;
  if (harvestCrop) {
    credit(journal, 'gardening', manual);
    discover(journal, harvestCrop, at);
  } else if (canonical === 'cook') {
    credit(journal, 'cooking', manual);
    if (order?.kind === 'cook') discover(journal, order.lines[0].itemId, at);
  } else if (canonical === 'read' && detail) {
    credit(journal, 'reading', manual);
    if (detail.kind === 'book') discover(journal, task.bookId, at);
  } else if (canonical === 'draw' && detail) {
    credit(journal, 'painting', manual);
    discover(journal, state.postcard.id, at);
  } else if (order?.kind === 'tea' || order?.kind === 'consume') {
    const id = order.lines[0].itemId;
    if (!id.startsWith('dish-')) discover(journal, id, at);
  }
}
export function migrateJournal({ garden, library, postcard, economy }) {
  const journal = createJournal();
  for (const plot of garden.plots) {
    journal.skills.gardening = Math.min(1e9, journal.skills.gardening + plot.harvests);
    for (const [id, amount] of Object.entries(plot.harvestedByCrop))
      if (amount && !journal.found[id]) discover(journal, id, null);
  }
  for (const row of economy.transactions) {
    const id = row.lines[0]?.itemId;
    if (row.kind === 'cook') credit(journal, 'cooking', false);
    if (
      row.kind === 'cook' ||
      row.kind === 'tea' ||
      (row.kind === 'consume' && !id.startsWith('dish-'))
    )
      discover(journal, id, null);
  }
  for (const book of BOOKS) {
    const mark = library.marks[book.id];
    if (!mark) continue;
    journal.skills.reading += mark.finished ? book.chapters.length : mark.count;
    if (mark.finished) discover(journal, book.id, null);
  }
  if (postcard) {
    discover(journal, postcard.id, null);
    journal.skills.painting = 1;
  }
  return journal;
}
export function normalizeJournal(raw, savedAt, offset) {
  if (
    !plain(raw) ||
    !plain(raw.skills) ||
    !plain(raw.found) ||
    !Array.isArray(raw.recent) ||
    raw.recent.length > 10 ||
    raw.recent.some(key => typeof key !== 'string' || !Object.hasOwn(SKILLS, key))
  )
    throw Error('Invalid home journal.');
  const result = createJournal();
  for (const key of Object.keys(SKILLS)) {
    if (!counted(raw.skills[key])) throw Error('Invalid home skill.');
    result.skills[key] = raw.skills[key];
  }
  result.recent = [...raw.recent];
  for (const [id, item] of Object.entries(raw.found)) {
    if (
      !validIds.has(id) ||
      !plain(item) ||
      !counted(item.count) ||
      !item.count ||
      (item.at !== null && (!Number.isFinite(item.at) || item.at > savedAt))
    )
      throw Error('Invalid home discovery.');
    result.found[id] = { count: item.count, at: item.at === null ? null : item.at + offset };
  }
  if (
    raw.pinned !== null &&
    (!designs.some(d => d.id === raw.pinned) || !Object.hasOwn(result.found, raw.pinned))
  )
    throw Error('Invalid pinned postcard.');
  result.pinned = raw.pinned;
  return result;
}
