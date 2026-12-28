const HOUR = 3_600_000;
const periods = [
  { id: 'night', start: 23, label: '夜间睡眠', steps: [['bedroom.bed', 'sleep']] },
  {
    id: 'morning',
    start: 7,
    label: '起床与早餐',
    steps: [
      ['bathroom.sink', 'brush'],
      ['living.water', 'drink'],
      ['dining.dining', 'eat'],
    ],
  },
  {
    id: 'study',
    start: 9,
    label: '上午书房时光',
    steps: [
      ['study.desk', 'desk'],
      ['study.books', 'read'],
    ],
  },
  {
    id: 'lunch',
    start: 12,
    label: '准备午餐',
    steps: [
      ['kitchen.stove', 'cook'],
      ['dining.dining', 'eat'],
    ],
  },
  {
    id: 'afternoon',
    start: 14,
    label: '午后小憩',
    steps: [
      ['dining.teaCabinet', 'tea'],
      ['study.desk', 'draw'],
    ],
  },
  {
    id: 'dinner',
    start: 18,
    label: '晚餐与休闲',
    steps: [
      ['kitchen.prepCart', 'cook'],
      ['dining.dining', 'eat'],
      ['living.sofa', 'tv'],
    ],
  },
  {
    id: 'bedtime',
    start: 21,
    label: '睡前放松',
    steps: [
      ['bathroom.shower', 'shower'],
      ['bedroom.bedside', 'read'],
    ],
  },
];
const formats = new Map();
function civil(time, zone) {
  if (!formats.has(zone))
    formats.set(
      zone,
      new Intl.DateTimeFormat('sv-SE', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hourCycle: 'h23',
      })
    );
  return formats.get(zone).format(time);
}
export function periodAt(time, zone) {
  const local = civil(time, zone),
    hour = Number(local.slice(-2));
  const period = hour < 7 || hour >= 23 ? periods[0] : periods.findLast(p => p.start <= hour);
  const day = hour < 7 ? civil(time - 12 * HOUR, zone).slice(0, 10) : local.slice(0, 10);
  return { period, key: day + '/' + period.id };
}
export function routineStep(key, index) {
  if (
    typeof key !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}\/[a-z]+$/.test(key) ||
    !Number.isInteger(index) ||
    index < 0
  )
    return null;
  return periods.find(p => p.id === key.slice(11))?.steps[index] ?? null;
}
// Search elapsed minutes so waking stays at 07:00 across DST changes.
export function wakeTime(time, zone) {
  let lo = Math.floor(time / 60000),
    hi = lo + 12 * 60;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (periodAt(mid * 60000, zone).period.id === 'night') lo = mid;
    else hi = mid;
  }
  return hi * 60000;
}
export function routineView(time, zone, state) {
  const { key, period } = periodAt(time, zone);
  const next = state.routine?.key === key ? state.routine.index + 1 : 0;
  const step = state.autonomy && !state.paused ? period.steps[next] : null;
  return { period: period.label, next: step ? { itemId: step[0], actionId: step[1] } : null };
}
