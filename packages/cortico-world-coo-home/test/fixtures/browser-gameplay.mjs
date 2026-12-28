import assert from 'node:assert/strict';
import { itemPoint } from './browser-item.mjs';
import { DECOR } from '../../src/decor.js';

export async function verifyBrowserGameplay({
  fixture,
  page,
  root,
  canvas,
  view,
  painted,
  shot,
  ready,
}) {
  const state = () => fixture.snapshot().life;
  const test = name => root.getByTestId('home-' + name);
  const apply = test('choice-apply'),
    pane = test('decor-panel'),
    weather = test('weather-panel');
  const notebook = test('notebook-dialog'),
    bed = 'bedroom.bed';
  const styles = () => page.evaluate(() => window.__homeHarness.panel.scene.getFurnitureStyles());
  const climate = () => page.evaluate(() => window.__homeHarness.panel.scene.getAtmosphere());
  const frame = () => page.evaluate(() => window.__homeHarness.panel.scene.getGalleryPostcard());
  const pose = () => page.evaluate(() => window.__homeHarness.panel.scene.getCameraPose());
  const choose = key => pane.locator('[data-style-id="' + key + '"]').click();
  const preview = (field, value) =>
    weather.locator('[data-field="' + field + '"][data-value="' + value + '"]').click();
  const hidden = locator => locator.waitFor({ state: 'hidden', timeout: 8000 });
  async function open(id, action = 'decor') {
    const point = await itemPoint({ page, view, painted }, id);
    await canvas.click({ position: point });
    await root
      .locator('[data-item-id="' + id + '"][data-action-id="' + action + '"]')
      .click({ timeout: 6500 });
  }
  async function waitForState() {
    await page.waitForFunction(
      ({ revision, now }) => {
        const life = window.__homeHarness.panel.getLifeState();
        return life?.revision >= revision && life.now >= now;
      },
      { revision: state().revision, now: state().now }
    );
    await painted(3);
  }
  async function change(key) {
    await open(bed);
    await choose(key);
    await apply.click();
    await hidden(pane);
    assert.equal((await styles())[bed], key);
  }
  async function draw() {
    const start = await fixture.invoke('command', [{ itemId: 'study.desk', actionId: 'draw' }]);
    assert.equal(start.life.current?.actionId, 'draw');
    await fixture.advanceTo(start.life.current.endsAt + 5);
    await waitForState();
  }

  fixture.holdClock(true);
  try {
    await fixture.invoke('cancel');
    const untouched = await styles(),
      town = await pose();
    assert.equal(state().wallet.balance, 100);
    await page.setViewportSize({ width: 858, height: 656 });
    for (const [id, variants] of Object.entries(DECOR)) {
      await open(id);
      await pane.waitFor({ state: 'visible' });
      for (const style of variants.slice(1)) {
        await choose(style.id);
        assert.equal((await styles())[id], style.id);
        assert.equal(await apply.isDisabled(), style.price > 100);
        if (id === bed && style.price > 100) await shot('furniture-locked-preview');
      }
      await page.keyboard.press('Escape');
      await hidden(pane);
      assert.deepEqual(await styles(), untouched);
    }
    await open(bed);
    await choose('indigo');
    await fixture.advance(1500);
    await waitForState();
    assert.equal((await styles())[bed], 'indigo', 'A status update cancelled a preview');
    const rect = await canvas.boundingBox();
    await page.mouse.move(rect.x + 340, rect.y + 300);
    await page.mouse.down();
    await page.mouse.move(rect.x + 250, rect.y + 260, { steps: 4 });
    await page.mouse.up();
    assert.equal(await pane.isVisible(), true, 'Orbiting should keep a preview');
    await canvas.click({ position: { x: 350, y: 300 } });
    await hidden(pane);
    assert.deepEqual(await styles(), untouched);
    assert.equal(state().current, null, 'Dismissing the preview made Coo walk');
    assert.equal(state().wallet.balance, 100);
    await fixture.invoke('command', [{ itemId: 'study.desk', actionId: 'draw' }]);
    const task = state().current.id;
    await change('indigo');
    assert.equal(state().wallet.balance, 24);
    await change('default');
    await change('indigo');
    assert.equal(state().wallet.balance, 24, 'An owned style was charged twice');
    assert.equal(state().current.id, task, 'A furniture purchase interrupted a task');
    await fixture.advanceTo(state().current.endsAt + 5);
    await waitForState();

    await view('exterior');
    // Let the damped orbit from the preview drag finish before measuring.
    await page.evaluate(value => window.__homeHarness.panel.scene.setCameraPose(value), town);
    await painted(115);
    const base = await climate(),
      before = await pose();
    await test('weather').click();
    await preview('season', 'spring');
    await preview('holiday', 'none');
    await preview('weather', 'clear');
    assert.deepEqual(await climate(), { season: 'spring', weather: 'clear', holiday: 'none' });
    await test('choice-close').click();
    assert.deepEqual(await climate(), base);
    await test('weather').click();
    await preview('season', 'winter');
    await preview('holiday', 'christmas');
    await preview('weather', 'snow');
    const christmas = { season: 'winter', weather: 'snow', holiday: 'christmas' };
    assert.deepEqual(await climate(), christmas);
    await shot('weather-on-small-panel');
    await apply.click();
    await hidden(weather);
    assert.deepEqual(state().atmosphere, christmas);
    const after = await pose();
    for (const key of ['eye', 'target'])
      for (const [i, v] of before[key].entries())
        assert.ok(Math.abs(v - after[key][i]) < 1e-4, JSON.stringify({ before, after }));

    for (let i = 1; i < 5; i++) await draw();
    assert.equal(state().journal.skills.painting, 5);
    assert.equal(await frame(), 'sakura-path');
    await test('notebook').click();
    await notebook.locator('li').first().waitFor();
    await notebook.locator('[data-day=yesterday]').click();
    await notebook.locator('li').first().waitFor();
    await notebook.locator('[data-sheet=growth]').click();
    assert.match(await notebook.locator('[data-skill=painting]').textContent(), /Lv\. 2/);
    await shot('notebook-interests');
    await notebook.locator('[data-sheet=collection]').click();
    assert.equal(await notebook.locator('[data-found=false]').count(), 28);
    await shot('notebook-collection');
    await notebook.locator('[data-sheet=album]').click();
    assert.equal(await notebook.locator('[data-earned=true]').count(), 4);
    assert.equal(await notebook.locator('[data-frame=snowy-tree]').isDisabled(), true);
    await notebook.locator('[data-frame=rainy-market]').click();
    await page.waitForFunction(
      () => window.__homeHarness.panel.scene.getGalleryPostcard() === 'rainy-market'
    );
    await shot('notebook-postcards');
    await page.keyboard.press('Escape');
    await hidden(notebook);
    await draw();
    assert.equal(state().journal.pinned, 'rainy-market');
    assert.equal(await frame(), 'rainy-market');

    await page.evaluate(() => window.__homeHarness.unmount());
    await fixture.restart(90_000);
    await page.evaluate(() => window.__homeHarness.mount());
    await ready();
    await waitForState();
    assert.equal(await frame(), 'rainy-market');
    assert.deepEqual(await climate(), christmas);
    assert.equal((await styles())[bed], 'indigo');
    assert.equal(state().wallet.balance, 24);
    await test('weather').click();
    await weather.locator('.coo-calendar-reset').click();
    await apply.click();
    await hidden(weather);
    assert.deepEqual(state().atmosphere, { season: 'auto', weather: 'auto', holiday: 'auto' });
    await page.setViewportSize({ width: 1440, height: 960 });
    await open('corridor.gallery', 'album');
    await notebook.locator('[data-frame=latest]').click();
    await page.waitForFunction(() => !window.__homeHarness.panel.getLifeState().journal.pinned);
    assert.equal(await frame(), state().postcard.id);
    await notebook.locator('.coo-round-close').click();
    return {
      freePreviews: 14,
      available: state().wallet.available,
      rememberedFrame: true,
      painting: state().journal.skills.painting,
      calendar: true,
    };
  } finally {
    fixture.holdClock(false);
  }
}
