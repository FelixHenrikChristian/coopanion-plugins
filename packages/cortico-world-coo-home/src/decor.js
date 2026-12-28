// A style belongs to one piece of furniture. The original is always free.
// Only IDs cross the panel boundary. Prices and ownership live in HomeLife.
const styles = (label, variants) =>
  Object.freeze(
    [
      { id: 'default', label, price: 0 },
      ...variants.map(([id, label, price]) => ({ id, label, price })),
    ].map(Object.freeze)
  );
export const DECOR = Object.freeze({
  'bedroom.bed': styles('杏色绗被', [
    ['indigo', '靛蓝七宝', 76],
    ['camellia', '绯红山茶', 108],
  ]),
  'bedroom.wardrobe': styles('樱木格门', [
    ['walnut', '胡桃木', 88],
    ['paper', '白木障子', 120],
  ]),
  'living.sofa': styles('蜂蜜色棉麻', [
    ['sage', '抹茶绿', 68],
    ['persimmon', '柿子橙', 96],
  ]),
  'living.rug': styles('传统榻榻米', [
    ['pine', '松叶青', 36],
    ['sakura', '樱吹雪', 62],
  ]),
  'living.coffeeTable': styles('蓝染暖桌', [
    ['plum', '梅花红', 54],
    ['moss', '苔绿格纹', 72],
  ]),
  'dining.dining': styles('白橡木', [
    ['chestnut', '栗木与朱漆', 82],
    ['ash', '浅木与蓝染', 104],
  ]),
  'study.desk': styles('山毛榉', [
    ['teak', '柚木与皮革', 64],
    ['ink', '墨色书案', 94],
  ]),
});

export function decorStyle(id, style) {
  return typeof id === 'string' && Object.hasOwn(DECOR, id)
    ? (DECOR[id].find(v => v.id === style) ?? null)
    : null;
}
export function ownsStyle(decor, id, style) {
  return (
    !!decorStyle(id, style) && (style === 'default' || decor?.owned?.[id]?.includes(style) === true)
  );
}
export function normalizeDecor(value = { owned: {}, equipped: {} }) {
  const map = v => v && typeof v === 'object' && !Array.isArray(v);
  if (!map(value) || !map(value.owned) || !map(value.equipped))
    throw Error('Invalid furniture styles.');
  const result = { owned: {}, equipped: {} };
  for (const [id, keys] of Object.entries(value.owned)) {
    if (
      !Object.hasOwn(DECOR, id) ||
      !Array.isArray(keys) ||
      keys.length >= DECOR[id].length ||
      new Set(keys).size !== keys.length ||
      keys.some(key => key === 'default' || !decorStyle(id, key))
    )
      throw Error('Invalid purchased furniture style.');
    result.owned[id] = [...keys];
  }
  for (const [id, key] of Object.entries(value.equipped)) {
    if (!ownsStyle(result, id, key)) throw Error('Unowned furniture style.');
    if (key !== 'default') result.equipped[id] = key;
  }
  return result;
}
