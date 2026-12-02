// Only the framed postcard is saved. Its title and artwork are part of the scene.
const designs = [
  {id: 'rainy-market', title: '雨音便利店'},
  {id: 'tea-eaves', title: '茶房雨檐'},
  {id: 'evening-crossing', title: '街角斑马线'},
];

export function postcardTitle(postcard) {
  return designs.find(design => design.id === postcard?.id)?.title;
}

export function nextPostcard(previous, completedAt) {
  const index = designs.findIndex(design => design.id === previous?.id);
  return {id: designs[(index + 1) % designs.length].id, completedAt};
}

export function normalizePostcard(value, savedAt, offset) {
  if (value === null) return null;
  if (!postcardTitle(value) || !Number.isFinite(value.completedAt) || value.completedAt > savedAt) {
    throw Error('Invalid framed postcard.');
  }
  return {id: value.id, completedAt: value.completedAt + offset};
}
