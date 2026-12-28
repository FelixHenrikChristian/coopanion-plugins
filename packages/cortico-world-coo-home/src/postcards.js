export const designs = [
  { id: 'rainy-market', title: '雨音便利店' },
  { id: 'tea-eaves', title: '茶房雨檐' },
  { id: 'evening-crossing', title: '街角斑马线' },
  { id: 'sakura-path', title: '花见小径', level: 2 },
  { id: 'summer-lights', title: '川上花火', level: 3 },
  { id: 'maple-moon', title: '红叶月夜', level: 4 },
  { id: 'snowy-tree', title: '圣诞初雪', level: 5 },
];

export function postcardTitle(postcard) {
  return designs.find(design => design.id === postcard?.id)?.title;
}

export function nextPostcard(previous, completedAt, level = 1, collected = {}) {
  const pool = designs.filter(d => (d.level ?? 1) <= level);
  const index = pool.findIndex(d => d.id === previous?.id);
  const fresh = pool.find(d => d.level && !Object.hasOwn(collected, d.id));
  return { id: (fresh ?? pool[(index + 1) % pool.length]).id, completedAt };
}

export function normalizePostcard(value, savedAt, offset) {
  if (value === null) return null;
  if (!postcardTitle(value) || !Number.isFinite(value.completedAt) || value.completedAt > savedAt) {
    throw Error('Invalid framed postcard.');
  }
  return { id: value.id, completedAt: value.completedAt + offset };
}
