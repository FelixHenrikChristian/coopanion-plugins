import { createHash } from 'node:crypto';
import { canonicalAction } from './activities.js';
import { favoriteSkill } from './journal.js';
import { HOUR } from './moments.js';

// This list is the entire authority of a wish. Never accept a command, a
// quantity, a price, or a line of dialogue from a saved desktop event.
export const WISHES = {
  tv: ['living.sofa', 'tv', '我想窝在沙发上看会儿电视，可以吗？'],
  read: ['study.books', 'read', '我想把书接着读一章，好吗？', 'reading'],
  draw: ['study.desk', 'draw', '我想去画一张街角明信片，画好给你看，好吗？', 'painting'],
  tea: ['dining.teaCabinet', 'tea', '我想给自己沏一杯热茶，好不好？'],
  bath: ['bathroom.shower', 'bath', '我想去泡个热水澡，可以吗？'],
  nap: ['bedroom.bed', 'nap', '我有点困，想去床上眯一会儿，行吗？'],
  cook: ['kitchen.stove', 'cook', '我想在厨房给自己做点吃的，好吗？', 'cooking'],
  snack: ['kitchen.fridge', 'snack', '我想吃一口家里的小点心，可以吗？'],
  desk: ['study.desk', 'desk', '我想去书房用一会儿电脑，行吗？'],
  laundry: ['genkan.washer', 'laundry', '我想把换下来的衣服洗了，好吗？'],
  rest: ['engawa.chair', 'rest', '我想坐到窗边歇一会儿，看看街灯，好吗？'],
  sow: [null, 'sow', '有块地还空着，我想种点小葱，可以吗？', 'gardening'],
};
const leisure = new Set(['sit', 'read', 'desk', 'rest', 'look', 'drink', 'tea', 'draw', 'cook']);
export const wishWindow = (view, hour) =>
  hour >= 9 &&
  hour < 21 &&
  view.autonomy === true &&
  !view.paused &&
  !view.queue?.length &&
  !view.schedule?.next &&
  view.needs?.energy >= 38 &&
  view.needs?.hunger >= 40 &&
  view.needs?.hygiene >= 40 &&
  view.needs?.comfort >= 45 &&
  (!view.current ||
    (view.current.source === 'autonomous' &&
      !view.current.routine &&
      leisure.has(view.current.actionId)));

function eligible(key, view, now, hour) {
  const [itemId, action] = WISHES[key];
  if (
    canonicalAction(view.current?.actionId) === action ||
    view.recent?.some(
      e => e.outcome === 'completed' && canonicalAction(e.actionId) === action && e.at > now - HOUR
    )
  )
    return false;
  if (
    view.moments?.some(
      m => m.at > now - HOUR && (m.kind === key || (key === 'read' && m.kind === 'chapter'))
    )
  )
    return false;
  if (key === 'nap') return hour < 17 && view.needs.energy < 78;
  if (key === 'cook' || key === 'snack') return view.needs.hunger < 80;
  if (key === 'laundry' || key === 'bath') return view.needs.hygiene < 85 || hour >= 19;
  if (key === 'sow') return !!view.garden?.plots?.some(p => p.stage === 'empty');
  return !!itemId;
}
export function chooseWish(view, now, day, hour, seed, expiresAt, minute) {
  if (!wishWindow(view, hour) || !(view.manualUntil <= now)) return null;
  // Stable within the day: polling more often, closing and reopening the
  // panel or restarting Core should not cause a reroll every few seconds.
  const dice = createHash('sha256')
    .update('wish:' + seed + ':' + day)
    .digest();
  if (hour * 60 + minute < 9 * 60 + (dice.readUInt16LE(0) % 540) || hour === 12 || hour === 18)
    return null;
  const favorite = favoriteSkill(view.journal);
  const pool = Object.keys(WISHES)
    .filter(k => eligible(k, view, now, hour))
    .flatMap(k => (favorite === WISHES[k][3] ? [k, k, k] : [k]));
  if (!pool.length) return null;
  const key = pool[dice[2] % pool.length],
    plot = key === 'sow' ? view.garden.plots.find(p => p.stage === 'empty') : null;
  const id = 'wish-' + dice.toString('hex').slice(0, 20);
  return {
    id,
    key,
    issuedAt: now,
    expiresAt,
    manualUntil: view.manualUntil,
    ...(plot ? { plotId: plot.id, cycle: plot.cycle } : {}),
  };
}
export function savedWish(v) {
  if (v == null) return null;
  const legacy = /^tv-[a-f0-9]{20}$/.test(v.id);
  const key = legacy ? 'tv' : v.key;
  if (
    typeof v.id !== 'string' ||
    (!legacy && !/^wish-[a-f0-9]{20}$/.test(v.id)) ||
    typeof key !== 'string' ||
    !Object.hasOwn(WISHES, key) ||
    !Number.isSafeInteger(v.issuedAt) ||
    v.issuedAt < 0 ||
    !Number.isSafeInteger(v.expiresAt) ||
    v.expiresAt <= v.issuedAt ||
    v.expiresAt > v.issuedAt + 30 * 60000 ||
    !Number.isFinite(v.manualUntil) ||
    (key === 'sow' &&
      (!/^plot-[1-8]$/.test(v.plotId) || !Number.isSafeInteger(v.cycle) || v.cycle < 0))
  )
    throw Error('Invalid home wish.');
  return {
    id: v.id,
    key,
    issuedAt: v.issuedAt,
    expiresAt: v.expiresAt,
    manualUntil: v.manualUntil,
    ...(key === 'sow' ? { plotId: v.plotId, cycle: v.cycle } : {}),
  };
}
export function liveWish(offer, view, now, hour) {
  if (
    !offer ||
    now < offer.issuedAt ||
    now >= offer.expiresAt ||
    offer.manualUntil !== view.manualUntil ||
    !wishWindow(view, hour)
  )
    return null;
  if (
    offer.key === 'sow' &&
    !view.garden?.plots?.some(
      p => p.id === offer.plotId && p.stage === 'empty' && p.cycle === offer.cycle
    )
  )
    return null;
  if (canonicalAction(view.current?.actionId) === WISHES[offer.key][1]) return null;
  return offer;
}
export function wishInfo(offer) {
  if (!offer) return null;
  const [itemId, actionId, question] = WISHES[offer.key];
  return { ...offer, itemId: offer.plotId ?? itemId, actionId, question };
}
export function wishMessage(offer) {
  const { question } = wishInfo(offer);
  return (
    '家园心愿：用你自己的口吻说说你想做的事，简短问一声主人。比如「' +
    question +
    '」只有你会在家园行动，主人在屏幕外。你还在等答复，此刻不要调用工具。主人明确答复后调用 coo_home_offer，同意用 decision: "accept_wish"，拒绝用 decision: "decline_wish"，offerId 为 ' +
    offer.id +
    '。'
  );
}
