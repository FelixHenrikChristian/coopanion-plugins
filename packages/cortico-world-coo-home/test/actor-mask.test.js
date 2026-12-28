import assert from 'node:assert/strict';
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
    toBlob: (done, type) => queueMicrotask(() => done(new Blob(['png'], { type }))),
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

class MockFileReader {
  readAsDataURL(blob) {
    blob
      .arrayBuffer()
      .then(buffer => {
        this.result = `data:${blob.type || 'image/png'};base64,${Buffer.from(buffer).toString('base64')}`;
        this.onload?.();
      })
      .catch(() => this.onerror?.());
  }
}

test('mask caps pixel dimensions and returns inline PNG data URLs via async encoding or fallback', async t => {
  const previousReader = globalThis.FileReader;
  globalThis.FileReader = MockFileReader;
  const { mask, output, render } = fixture();
  t.after(() => {
    mask.dispose();
    if (previousReader === undefined) delete globalThis.FileReader;
    else globalThis.FileReader = previousReader;
  });
  const first = await render();
  assert.deepEqual([first.pixelWidth, first.pixelHeight], [128, 256]);
  assert.deepEqual([first.width, first.height], [300, 600]);
  assert.equal(first.url, 'data:image/png;base64,cG5n');
  output.toBlob = done => done(null);
  assert.equal((await render()).url, 'data:image/png,fallback');
  delete output.toBlob;
  assert.equal((await render()).url, 'data:image/png,fallback');
});

test('disposing during async PNG encoding discards the pending frame', async t => {
  const previousReader = globalThis.FileReader;
  globalThis.FileReader = MockFileReader;
  const { mask, output, render } = fixture();
  t.after(() => {
    if (previousReader === undefined) delete globalThis.FileReader;
    else globalThis.FileReader = previousReader;
  });
  const encoding = Promise.withResolvers();
  output.toBlob = done => encoding.resolve(done);
  const pending = render();
  const finish = await encoding.promise;
  assert.equal(await render(), null);
  const disposed = mask.dispose();
  finish(new Blob(['png'], { type: 'image/png' }));
  assert.equal(await pending, null);
  await disposed;
});
