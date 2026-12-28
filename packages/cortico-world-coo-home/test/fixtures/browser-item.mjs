import assert from 'node:assert/strict';

export async function itemPoint({ page, view, painted }, itemId) {
  await view('open');
  await page.evaluate(id => {
    const scene = window.__homeHarness.panel.scene;
    const p = scene.getItem(id).anchor;
    scene.setCameraPose({ eye: [p[0] + 2, p[1] + 5, p[2] + 3], target: p });
  }, itemId);
  await painted(6);
  const point = await page.evaluate(id => {
    const scene = window.__homeHarness.panel.scene;
    const center = scene.project(scene.getItem(id).anchor);
    const offsets = [0, -8, 8, -16, 16, -28, 28, -44, 44];
    for (const dx of offsets)
      for (const dy of offsets) {
        const x = center.x + dx,
          y = center.y + dy;
        if (scene.pickSurface(x, y)?.itemId === id) return { x, y };
      }
    return null;
  }, itemId);
  assert.ok(point, `No visible click target found for ${itemId}`);
  return point;
}
