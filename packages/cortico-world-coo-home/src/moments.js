// Store a few factual samples per hour, in the same save as the completed task.
import { CROP_CATALOG } from './garden.js';
import { economyItem } from './economy.js';
export const HOUR = 3_600_000,
  HISTORY = 48 * HOUR;
const activities = {
  tv: '在客厅看了电视',
  read: '读了一会儿书',
  draw: '画了一会儿画',
  tea: '在家沏了茶',
  desk: '在书房用了一会儿电脑',
  bath: '泡了个澡',
  shower: '冲了个澡',
  sleep: '在卧室睡了一觉',
  nap: '小睡了一会儿',
  eat: '吃了点东西',
  cook: '在厨房备了餐',
};

export function rememberMoment(journal, task, time, transaction, detail = null) {
  const kind = task.commerce?.quote.kind ?? (task.actionId === 'type' ? 'desk' : task.actionId);
  let text = Object.hasOwn(activities, kind) ? activities[kind] : null;
  if (task.routine) {
    const period = task.routine.key.split('/')[1];
    const meal = { morning: '早餐', lunch: '午饭', dinner: '晚饭' }[period];
    if (kind === 'eat' && meal) text = '在餐桌吃了' + meal;
    if (kind === 'cook' && meal) text = '在厨房准备了' + meal;
  }
  if (task.commerce) {
    if (transaction?.taskId !== task.id) return;
    const goods = transaction.lines
      .slice(0, 3)
      .map(line => line.label)
      .join('、');
    const food = economyItem(transaction.lines[0]?.itemId);
    text =
      kind === 'consume'
        ? '在餐桌' + (food?.subcategory === 'drink' ? '喝了' : '吃了') + goods
        : kind === 'cook'
          ? '用菜园的收成做了' + goods
          : kind === 'tea'
            ? '在灯乃庭喝了' + goods
            : kind === 'buy'
              ? '去便利店买了' + goods
              : kind === 'sell'
                ? '去便利店卖了' + goods
                : null;
  }
  if (detail) text = detail.text;
  if (!text) return;
  const category =
    detail?.kind ??
    (task.commerce?.quote.kind === 'cook'
      ? 'recipe'
      : task.commerce?.quote.kind === 'tea'
        ? 'teahouse'
        : kind);
  if (
    journal.some(
      row =>
        row.kind === category &&
        row.text === text &&
        Math.floor(row.at / HOUR) === Math.floor(time / HOUR)
    )
  )
    return;
  if (journal.length >= 350) journal.shift();
  journal.push({
    id: task.id,
    kind: category,
    itemId: task.itemId,
    at: time,
    text,
    source: task.source,
    routine: !!task.routine,
  });
}
export function recentMoments(rows, time) {
  return (Array.isArray(rows) ? rows : [])
    .filter(
      r =>
        r &&
        Number.isFinite(r.at) &&
        r.at >= time - HISTORY &&
        r.at <= time &&
        /^task-\d+$/.test(r.id) &&
        typeof r.kind === 'string' &&
        typeof r.text === 'string' &&
        r.text.length <= 160 &&
        typeof r.itemId === 'string'
    )
    .slice(-350)
    .map(({ id, kind, itemId, at, text, source, routine }) => ({
      id,
      kind,
      itemId,
      at,
      text,
      ...(['manual', 'autonomous'].includes(source) ? { source } : {}),
      routine: routine === true,
    }));
}
export function gardenText(events, plots) {
  const groups = new Map();
  for (const e of events) {
    const current = plots.find(p => p.id === e.plotId);
    if (e.kind === 'ripe' && current && (current.stage !== 'ripe' || current.cycle !== e.cycle))
      continue;
    const label = CROP_CATALOG.find(c => c.id === e.cropId)?.label ?? '作物';
    const key = e.kind === 'harvest' ? label + '已采收' : label + '已成熟';
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  return [...groups].map(([name, n]) => n + ' 块菜畦的' + name).join('，');
}
