import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import test from 'node:test';
import * as THREE from 'three';
import { createActorMask } from '../../../scenes/amane-mart/src/actor-mask.js';

function fixture() {
  const noop = () => {};
  const output = {
    getContext: () => ({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: noop,
    }),
    toBlob: (done, type) => queueMicrotask(() => done(new Blob([], { type }))),
    toDataURL: type => `data:${type},fallback`,
  };
  const renderer = {
    domElement: { ownerDocument: { createElement: () => output } },
    shadowMap: {},
    xr: {},
    getPixelRatio: () => 2,
    getRenderTarget: noop,
    getViewport: noop,
    getScissor: noop,
    getScissorTest: noop,
    getClearColor: noop,
    getClearAlpha: noop,
    setRenderTarget: noop,
    setViewport: noop,
    setScissor: noop,
    setScissorTest: noop,
    setClearColor: noop,
    clear: noop,
    render: noop,
    readRenderTargetPixelsAsync: async () => {},
  };
  const mask = createActorMask({
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    renderer,
    getViewport: () => ({ width: 1200, height: 900 }),
    isDisposed: () => false,
  });
  const render = () =>
    mask.render({
      worldPoint: [0, 0, -1],
      rect: { x: 0, y: 0, width: 300, height: 600 },
    });
  return { mask, output, render };
}

test('mask caps pixel dimensions, replaces blob URLs on success and supports PNG fallback', async t => {
  const { mask, output, render } = fixture();
  t.after(() => mask.dispose());
  const first = await render();
  assert.deepEqual([first.pixelWidth, first.pixelHeight], [128, 256]);
  assert.deepEqual([first.width, first.height], [300, 600]);
  assert.equal(resolveObjectURL(first.url).type, 'image/png');
  const second = await render();
  assert.equal(resolveObjectURL(first.url), undefined);
  output.toBlob = done => done(null);
  assert.equal((await render()).url, 'data:image/png,fallback');
  assert.equal(resolveObjectURL(second.url), undefined);
  delete output.toBlob;
  assert.equal((await render()).url, 'data:image/png,fallback');
});

test('disposing during PNG encoding releases the last URL and discards the pending frame', async () => {
  const { mask, output, render } = fixture();
  const first = await render();
  const encoding = Promise.withResolvers();
  output.toBlob = done => encoding.resolve(done);
  const pending = render();
  const finish = await encoding.promise;
  assert.equal(await render(), null);
  assert.ok(resolveObjectURL(first.url));
  const disposed = mask.dispose();
  finish(new Blob());
  assert.equal(await pending, null);
  await disposed;
  assert.equal(resolveObjectURL(first.url), undefined);
});
