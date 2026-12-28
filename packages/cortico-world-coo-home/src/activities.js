import { DECOR } from './decor.js';

const ALIASES = { 查看: 'look', 浇水: 'water', 采收: 'harvest', 播种: 'sow' };
export const canonicalAction = id => (Object.hasOwn(ALIASES, id) ? ALIASES[id] : id);

// Keep the full geometry/pose inventory for old saves, but never suggest a
// placeholder interaction to a player, an autonomous planner or a desktop tool.
const HOME = {
  'living.sofa': ['sit', 'nap', 'tv'],
  'living.rug': ['sit'],
  'living.coffeeTable': ['drink', 'read'],
  'living.tv': ['tv', 'toggle'],
  'living.shelf': ['read'],
  'living.water': ['drink'],
  'bedroom.bed': ['sleep', 'nap'],
  'bedroom.bedside': ['read', 'toggle'],
  'dining.dining': ['sit', 'eat', 'drink', 'consume'],
  'dining.teaCabinet': ['tea'],
  'kitchen.fridge': ['snack'],
  'kitchen.stove': ['cook'],
  'kitchen.prepCart': ['cook'],
  'genkan.washer': ['laundry'],
  'study.desk': ['desk', 'read', 'draw'],
  'study.laptop': ['desk', 'type', 'toggle'],
  'study.books': ['read'],
  'bathroom.shower': ['shower', 'bath'],
  'bathroom.sink': ['wash', 'brush'],
  'bathroom.toilet': ['toilet'],
  'engawa.chair': ['sit', 'rest'],
};
const outside = id => typeof id === 'string' && /^(?:plot-[1-8]$|shop\.|teahouse\.)/.test(id);
export function supportedAction(id, action) {
  return outside(id) || (Object.hasOwn(HOME, id) && HOME[id].includes(action));
}
export function interactiveItem(id) {
  return (
    outside(id) || Object.hasOwn(HOME, id) || Object.hasOwn(DECOR, id) || id === 'corridor.gallery'
  );
}
export function playableCatalog(catalog, panel = false) {
  return catalog
    .filter(item => interactiveItem(item.id))
    .map(item => ({
      ...item,
      actions: item.actions.filter(action => supportedAction(item.id, action.canonical)),
    }))
    .filter(item => panel || item.actions.length > 0);
}
