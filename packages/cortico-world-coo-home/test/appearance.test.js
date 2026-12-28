import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AppearanceBridge, candidates, localOrigin, readPetConfig } from '../src/appearance.js';
import { HostAudioBridge } from '../src/audio-bridge.js';

const skin = figure => ({
  figure,
  scheme: 'plain',
  colors: { body: { main: '#ffcc99', acc: '#112233' } },
});
const pack = id => ({
  id,
  name: 'Fixture display label',
  description: 'Not rendering metadata',
  voice: { private: 'omit' },
  base: `/packs/${id}/`,
  entry: 'figure.js',
  export: 'FixtureFigure',
  model: 'model.json',
  axes: [{ id: 'style', options: [{ id: 'plain' }, { id: 'stripe' }] }],
  presets: [{ id: 'plain' }, { id: 'stripe' }],
  vocab: [
    { id: 'idle', label: 'Rest' },
    { id: 'walk', label: 'Move' },
  ],
  can: { walk: true },
});
class Socket extends EventTarget {
  readyState = 1;
  sent = [];
  closed = 0;
  send(value) {
    this.sent.push(value);
  }
  close() {
    this.closed++;
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
  prefs(value) {
    this.dispatchEvent(
      new MessageEvent('message', { data: JSON.stringify({ t: 'prefs', skin: value }) })
    );
  }
}
function fixture(options = {}) {
  const state = { skin: skin('fixture-one') },
    config = { enabled: true, port: 7797 };
  let catalog = [pack('fixture-one'), pack('fixture-two')];
  const requests = [],
    sockets = [];
  const bridge = new AppearanceBridge({
    readConfig: async () => structuredClone(config),
    retryMs: 60_000,
    timeoutMs: 300,
    fetcher: async (url, init) => {
      requests.push({ url, method: init.method, redirect: init.redirect });
      if (options.fetcher) return options.fetcher(url, init, { state, catalog });
      if (url.endsWith('/api/state')) return Response.json(state);
      if (url.endsWith('/api/figures')) return Response.json(catalog);
      if (url.endsWith('/model.json'))
        return Response.json({ width: 64, height: 96, frames: { idle: [0] } });
      return new Response('', { status: 404 });
    },
    createSocket: url => {
      const socket = new Socket();
      socket.url = url;
      sockets.push(socket);
      return socket;
    },
    ...options.bridge,
  });
  return {
    bridge,
    state,
    config,
    requests,
    sockets,
    catalog: () => catalog,
    setCatalog: value => {
      catalog = value;
    },
  };
}
async function settle(bridge) {
  await bridge.inflight;
  await new Promise(resolve => setImmediate(resolve));
  await bridge.inflight;
}

test('service discovery only accepts loopback HTTP and the official ten candidates', () => {
  assert.equal(localOrigin('http://localhost:7797'), 'http://localhost:7797');
  assert.equal(localOrigin('http://[::1]:7797'), 'http://[::1]:7797');
  for (const value of [
    'https://localhost:7797',
    'http://example.com',
    'http://user@127.0.0.1:7797',
    'http://127.0.0.1/x',
    'http://127.0.0.1/?token=x',
  ])
    assert.throws(() => localOrigin(value));
  assert.deepEqual(candidates({ port: 0 }), []);
  assert.deepEqual(candidates({ enabled: false }), []);
  assert.equal(candidates({}).length, 10);
  assert.equal(candidates({})[9], 'http://127.0.0.1:7806');
  assert.deepEqual(candidates({ port: 65535 }), ['http://127.0.0.1:65535']);
  assert.deepEqual(candidates({ port: '7797' }), []);
});

test('host discovery reads only the isolated deployment configuration subset', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'coo-home-config-'));
  try {
    await writeFile(
      join(directory, 'config.json'),
      JSON.stringify({
        models: { secret: 'not-returned' },
        worlds: {
          'desktop-pet': {
            enabled: true,
            port: 7950,
            skin: skin('fixture-one'),
            sound: { volume: 0.5 },
          },
        },
      })
    );
    assert.deepEqual(await readPetConfig(directory), {
      enabled: true,
      port: 7950,
      skin: skin('fixture-one'),
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('selected appearance exposes rendering metadata only, fetches models read-only and clones snapshots', async t => {
  const f = fixture();
  t.after(() => f.bridge.stop());
  await f.bridge.start();
  const status = f.bridge.snapshot();
  assert.equal(status.connected, true);
  assert.match(status.descriptor.key, /^[a-f0-9]{64}$/);
  assert.equal(status.descriptor.model.width, 64);
  assert.equal(status.descriptor.frameUrl, 'http://127.0.0.1:7797/figure-frame?pack=fixture-one');
  assert.deepEqual(status.descriptor.words, ['idle', 'walk']);
  assert.equal(status.descriptor.scheme, 'plain');
  assert.deepEqual(
    Object.keys(status.descriptor).sort(),
    [
      'baseUrl',
      'can',
      'entry',
      'exportName',
      'frameUrl',
      'key',
      'model',
      'scheme',
      'skin',
      'words',
    ].sort()
  );
  assert.ok(!JSON.stringify(status).includes('Fixture display label'));
  assert.ok(!JSON.stringify(status).includes('Not rendering metadata'));
  status.descriptor.model.width = 999;
  assert.equal(f.bridge.snapshot().descriptor.model.width, 64);
  assert.ok(f.requests.every(r => r.method === 'GET' && r.redirect === 'error'));
  assert.equal(f.sockets[0].url, 'ws://127.0.0.1:7797/socket?role=watcher');
  assert.deepEqual(f.sockets[0].sent, []);
  const count = f.requests.length;
  await f.bridge.refresh();
  assert.equal(f.requests.length, count, 'Cached live watcher avoids repeated catalog requests');
});

test('healthy watcher defers config checks but preferences and disconnects bypass the interval', async t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const f = fixture({ bridge: { retryMs: 3000 } });
  t.after(() => f.bridge.stop());
  const reads = t.mock.method(f.bridge, 'readConfig');
  await f.bridge.start();
  now = 29_999;
  await f.bridge.refresh();
  assert.equal(reads.mock.callCount(), 1);
  now++;
  await f.bridge.refresh();
  assert.equal(reads.mock.callCount(), 2);
  f.state.skin = skin('fixture-two');
  f.sockets[0].prefs(f.state.skin);
  await settle(f.bridge);
  assert.equal(reads.mock.callCount(), 3);
  f.sockets[0].close();
  await f.bridge.refresh();
  assert.equal(reads.mock.callCount(), 4);
});

test('watcher follows figure and outfit changes, reconnects and releases resources', async t => {
  const f = fixture();
  t.after(() => f.bridge.stop());
  await f.bridge.start();
  f.state.skin = skin('fixture-two');
  f.sockets[0].prefs(f.state.skin);
  await settle(f.bridge);
  assert.equal(f.bridge.snapshot().descriptor.skin.figure, 'fixture-two');
  const key = f.bridge.snapshot().descriptor.key;
  f.state.skin.scheme = 'stripe';
  f.sockets[0].prefs(f.state.skin);
  await settle(f.bridge);
  assert.equal(f.bridge.snapshot().descriptor.scheme, 'stripe');
  assert.notEqual(f.bridge.snapshot().descriptor.key, key);
  f.sockets[0].close();
  assert.equal(f.bridge.snapshot().connected, false);
  await f.bridge.refresh();
  assert.equal(f.bridge.snapshot().connected, true);
  assert.equal(f.sockets.length, 2);
  await f.bridge.stop();
  assert.equal(f.bridge.timer, null);
  assert.equal(f.bridge.socket, null);
  assert.equal(f.bridge.snapshot().connected, false);
  const count = f.requests.length;
  f.sockets[1].prefs(skin('fixture-one'));
  await f.bridge.refresh();
  assert.equal(f.requests.length, count);
  assert.ok(f.sockets.every(s => s.closed >= 1 && s.sent.length === 0));
  await f.bridge.start();
  assert.equal(f.bridge.snapshot().connected, true);
  assert.equal(f.sockets.length, 3);
});

test('installed package schemes preserve custom hyphenated values and empty selections', async t => {
  const f = fixture();
  t.after(() => f.bridge.stop());
  f.catalog()[0].axes = [{ id: 'style', options: [{ id: 'blue-gray' }] }];
  f.catalog()[0].presets = [];
  f.state.skin.scheme = 'blue-gray';
  await f.bridge.start();
  assert.equal(f.bridge.snapshot().descriptor.scheme, 'blue-gray');
  delete f.state.skin.scheme;
  f.sockets[0].prefs(f.state.skin);
  await settle(f.bridge);
  assert.equal(f.bridge.snapshot().descriptor.scheme, '');
});

test('the public built-in default figure derives appearance from skin slots', async t => {
  const f = fixture();
  t.after(() => f.bridge.stop());
  const builtin = pack('coo');
  f.setCatalog([builtin]);
  f.state.skin = { figure: 'coo', scheme: 'irrelevant', style: 'stripe' };
  await f.bridge.start();
  assert.equal(f.bridge.snapshot().descriptor.scheme, 'stripe');
});

test('missing selected figure never falls back to a different catalog entry', async t => {
  const f = fixture();
  t.after(() => f.bridge.stop());
  f.state.skin = skin('fixture-missing');
  await f.bridge.start();
  assert.deepEqual(f.bridge.snapshot().descriptor, null);
  assert.equal(f.sockets.length, 0);
  assert.equal(new Set(f.requests.map(r => new URL(r.url).port)).size, 10);
});

test('disabled or random-port desktop service stays explicitly disconnected without requests', async () => {
  for (const config of [{ enabled: false }, { port: 0 }]) {
    const f = fixture();
    Object.assign(f.config, config);
    await f.bridge.start();
    assert.equal(f.bridge.snapshot().connected, false);
    assert.equal(f.requests.length, 0);
    assert.equal(f.sockets.length, 0);
    await f.bridge.stop();
  }
});

test('port conflicts use the bounded fallback and cache the verified origin', async t => {
  const f = fixture({
    fetcher: async (url, init, { state, catalog }) => {
      const location = new URL(url);
      if (location.port !== '7799') throw Error('Connection refused');
      return Response.json(
        location.pathname === '/api/state'
          ? state
          : location.pathname === '/api/figures'
            ? catalog
            : { width: 64 }
      );
    },
  });
  t.after(() => f.bridge.stop());
  await f.bridge.start();
  assert.equal(f.bridge.snapshot().connected, true);
  assert.ok(f.bridge.snapshot().descriptor.frameUrl.startsWith('http://127.0.0.1:7799/'));
  f.requests.length = 0;
  f.sockets[0].prefs(f.state.skin);
  await settle(f.bridge);
  assert.ok(f.requests.every(r => new URL(r.url).port === '7799'));
});

test('neighbor service must match the configured selected figure and scheme', async t => {
  const f = fixture();
  t.after(() => f.bridge.stop());
  f.config.skin = skin('fixture-two');
  await f.bridge.start();
  assert.equal(f.bridge.snapshot().connected, false);
  assert.equal(f.sockets.length, 0);
});

test('foreign, traversing and malformed selected assets are rejected before loading', async () => {
  for (const bad of [
    { entry: 'https://example.com/code.js' },
    { entry: '../other/code.js' },
    { entry: '%2e%2e/other.js' },
    { entry: '%5cother.js' },
    { model: 'http://127.0.0.1:7798/model.json' },
    { base: '/unrelated/' },
    { export: 'alert(1)' },
    { axes: [{ id: 'style', options: [] }] },
  ]) {
    const f = fixture();
    Object.assign(f.catalog()[0], bad);
    await f.bridge.start();
    assert.equal(f.bridge.snapshot().connected, false, JSON.stringify(bad));
    assert.ok(f.requests.every(r => new URL(r.url).hostname === '127.0.0.1'));
    await f.bridge.stop();
  }
});

test('configuration failures are redacted and an inflight refresh cannot publish after stop', async () => {
  const broken = fixture({
    bridge: {
      readConfig: async () => {
        throw Error('SECRET CONFIG CONTENT');
      },
    },
  });
  await broken.bridge.start();
  assert.ok(!JSON.stringify(broken.bridge.snapshot()).includes('SECRET'));
  await broken.bridge.stop();
  let release;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  const f = fixture({
    fetcher: async (url, init, { state, catalog }) => {
      await gate;
      return Response.json(
        url.endsWith('/api/state') ? state : url.endsWith('/api/figures') ? catalog : {}
      );
    },
  });
  const starting = f.bridge.start();
  await new Promise(resolve => setImmediate(resolve));
  const stopping = f.bridge.stop();
  release();
  await Promise.all([starting, stopping]);
  assert.equal(f.bridge.snapshot().connected, false);
  assert.equal(f.sockets.length, 0);
});

test('a second watcher change during a request is not lost', async t => {
  let gate = null,
    release;
  const f = fixture({
    fetcher: async (url, init, { state, catalog }) => {
      if (url.endsWith('/api/state')) {
        const result = structuredClone(state);
        if (gate) await gate;
        return Response.json(result);
      }
      return Response.json(url.endsWith('/api/figures') ? catalog : {});
    },
  });
  t.after(() => f.bridge.stop());
  await f.bridge.start();
  gate = new Promise(resolve => {
    release = resolve;
  });
  f.state.skin.scheme = 'stripe';
  f.sockets[0].prefs(f.state.skin);
  await new Promise(resolve => setImmediate(resolve));
  f.state.skin = skin('fixture-two');
  f.sockets[0].prefs(f.state.skin);
  gate = null;
  release();
  await settle(f.bridge);
  assert.equal(f.bridge.snapshot().descriptor.skin.figure, 'fixture-two');
  assert.equal(f.bridge.snapshot().descriptor.scheme, 'plain');
});

test('JSON response size is bounded and redirect policy reaches the fetcher', async () => {
  const f = fixture({
    fetcher: async (url, init) => {
      assert.equal(init.redirect, 'error');
      return new Response('{}', {
        headers: { 'content-type': 'application/json', 'content-length': String(5 * 1024 * 1024) },
      });
    },
  });
  await assert.rejects(
    () => f.bridge.json('http://127.0.0.1:7797/api/state', new AbortController().signal),
    /too large/
  );
});

test('sound-only preferences update a separate profile without changing the Figure descriptor', async t => {
  const f = fixture();
  t.after(() => f.bridge.stop());
  Object.assign(f.state, {
    sound: true,
    sounds: { volume: 45, talk: true, move: false },
    speech: { enabled: true, pitchHz: 430, unitsPerSecond: 11 },
  });
  f.catalog()[0].sounds = {
    note: { file: 'note.wav', kind: 'talk', volume: 0.4 },
    invalid: { file: 'https://example.com/private.wav', kind: 'talk' },
  };
  f.catalog()[0].voice = { pitch: 1.2, unrelated: 'not-exported' };
  await f.bridge.start();
  const before = f.bridge.snapshot();
  assert.equal(before.audio.enabled, true);
  assert.equal(before.audio.volume, 45);
  assert.equal(before.audio.kinds.move, false);
  assert.equal(before.audio.voice.pitch, 1.2);
  assert.deepEqual(
    before.audio.sounds.map(sound => sound.name),
    ['note']
  );
  assert(!JSON.stringify(before.audio).includes('private.wav'));
  assert(!JSON.stringify(before.audio).includes('not-exported'));
  f.state.sound = false;
  f.state.sounds.volume = 0;
  f.sockets[0].dispatchEvent(
    new MessageEvent('message', {
      data: JSON.stringify({ t: 'prefs', sound: false, sounds: f.state.sounds }),
    })
  );
  await settle(f.bridge);
  const after = f.bridge.snapshot();
  assert.equal(after.descriptor.key, before.descriptor.key);
  assert.notEqual(after.audio.key, before.audio.key);
  assert.equal(after.audio.assetKey, before.audio.assetKey);
  assert.equal(after.audio.enabled, false);
  assert.equal(after.audio.volume, 0);
  assert(f.sockets.every(socket => socket.sent.length === 0));
});

test('audio proxy accepts only selected sound names and fixed speech resources', async t => {
  const samples = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 65, 86, 69]);
  const f = fixture({
    fetcher: async (url, init, { state, catalog }) => {
      if (url.endsWith('/api/state')) return Response.json(state);
      if (url.endsWith('/api/figures')) return Response.json(catalog);
      if (url.endsWith('/model.json')) return Response.json({});
      if (url.endsWith('/api/speech')) {
        assert.equal(init.method, 'POST');
        assert.deepEqual(JSON.parse(init.body), { text: 'abc' });
        return Response.json({
          units: [
            { at: 0, key: 'a', tone: 0, stress: false, weak: false, pos: 0, of: 1, end: '.' },
          ],
        });
      }
      if (url.endsWith('/web/speech/zh.json'))
        return Response.json({ hz: 400, units: { a: [0, 0.08] } });
      if (url.endsWith('/note.wav') || url.endsWith('/web/speech/zh.ogg'))
        return new Response(samples, { headers: { 'content-type': 'audio/wav' } });
      throw Error('Unapproved URL');
    },
  });
  t.after(() => f.bridge.stop());
  f.state.sound = true;
  f.catalog()[0].sounds = { note: { file: 'note.wav', kind: 'talk', volume: 0.5 } };
  await f.bridge.start();
  const key = f.bridge.snapshot().audio.key,
    count = f.requests.length;
  for (const name of ['../note.wav', 'https://example.com/sound.wav', 'not-declared'])
    await assert.rejects(() => f.bridge.soundAsset({ key, name }));
  await assert.rejects(() => f.bridge.speechBank({ key, part: '../../file' }));
  assert.equal(f.requests.length, count);
  assert.equal((await f.bridge.speechUnits({ key, text: 'abc' })).units.length, 1);
  assert.equal((await f.bridge.speechBank({ key, part: 'manifest' })).hz, 400);
  assert.equal((await f.bridge.soundAsset({ key, name: 'note' })).$binary.mime, 'audio/wav');
  await f.bridge.speechBank({ key, part: 'audio' });
  const cached = f.requests.length;
  await f.bridge.soundAsset({ key, name: 'note' });
  assert.equal(f.requests.length, cached);
  assert(f.requests.every(request => request.redirect === 'error'));
  assert.deepEqual(
    f.requests
      .filter(request => request.method === 'POST')
      .map(request => new URL(request.url).pathname),
    ['/api/speech']
  );
  await f.bridge.stop();
  await assert.rejects(() => f.bridge.soundAsset({ key, name: 'note' }));
});

test('audio admits three requests, queues 24 in order and cancels the queue on reset', async () => {
  const started = [];
  const gates = Array.from({ length: 27 }, () => Promise.withResolvers());
  const audio = new HostAudioBridge({
    fetcher: async (url, { body }) => {
      const index = Number(JSON.parse(body).text);
      started.push(index);
      await gates[index].promise;
      return Response.json({ units: [] });
    },
  });
  const profile = { publicValue: { key: 'fixture' }, origin: 'http://127.0.0.1:7797' };
  audio.configure(profile);
  const request = index => audio.speechUnits({ key: 'fixture', text: String(index) });
  const calls = gates.map((_, i) => request(i));
  assert.deepEqual(started, [0, 1, 2]);
  await assert.rejects(request(27), /家园声音暂不可用/);
  gates[1].resolve();
  await calls[1];
  gates[2].resolve();
  await calls[2];
  assert.deepEqual(started, [0, 1, 2, 3, 4]);
  const cancelled = calls.slice(5).map(call => assert.rejects(call, /家园声音暂不可用/));
  const active = [0, 3, 4].map(i => assert.rejects(calls[i], /家园声音暂不可用/));
  audio.reset();
  await Promise.all(cancelled);
  for (const gate of gates) gate.resolve();
  await Promise.all(active);
  assert.deepEqual(started, [0, 1, 2, 3, 4]);
  audio.configure(profile);
  assert.deepEqual(await request(0), { units: [] });
});

test('queued bank requests share a fetch and skip prototype keys', async () => {
  const gate = Promise.withResolvers();
  let reads = 0;
  const audio = new HostAudioBridge({
    fetcher: async url => {
      if (url.endsWith('/api/speech')) {
        await gate.promise;
        return Response.json({ units: [] });
      }
      reads++;
      return Response.json({ hz: 400, units: { ['__proto__']: [0, 1], a: [1, 2] } });
    },
  });
  audio.configure({ publicValue: { key: 'fixture' }, origin: 'http://127.0.0.1:7797' });
  const speech = Array.from({ length: 3 }, () => audio.speechUnits({ key: 'fixture', text: 'x' }));
  const manifest = () => audio.speechBank({ key: 'fixture', part: 'manifest' });
  const both = Promise.all([manifest(), manifest()]);
  assert.equal(reads, 0);
  gate.resolve();
  await Promise.all(speech);
  for (const bank of await both) assert.deepEqual(bank.units, { a: [1, 2] });
  assert.equal(reads, 1);
});

test('audio response is invalidated if the selected profile changes during fetch', async t => {
  let release;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  const f = fixture({
    fetcher: async (url, init, { state, catalog }) => {
      if (url.endsWith('/api/state')) return Response.json(state);
      if (url.endsWith('/api/figures')) return Response.json(catalog);
      if (url.endsWith('/note.wav')) {
        await gate;
        return new Response(new Uint8Array(16), { headers: { 'content-type': 'audio/wav' } });
      }
      return Response.json({});
    },
  });
  t.after(() => f.bridge.stop());
  f.state.sound = true;
  f.catalog()[0].sounds = { note: { file: 'note.wav', kind: 'talk' } };
  await f.bridge.start();
  const key = f.bridge.snapshot().audio.key;
  const pending = f.bridge.soundAsset({ key, name: 'note' });
  const rejected = assert.rejects(pending, /家园声音暂不可用/);
  f.state.sound = false;
  f.sockets[0].dispatchEvent(
    new MessageEvent('message', { data: JSON.stringify({ t: 'prefs', sound: false }) })
  );
  await settle(f.bridge);
  release();
  await rejected;
  assert.equal(f.bridge.audio.cacheSize, 0);
});

test('oversized audio and malformed speech units fail without forwarding private errors', async t => {
  const f = fixture({
    fetcher: async (url, init, { state, catalog }) => {
      if (url.endsWith('/api/state')) return Response.json(state);
      if (url.endsWith('/api/figures')) return Response.json(catalog);
      if (url.endsWith('/api/speech'))
        return Response.json({ units: [{ at: 999, key: 'a', tone: 0 }] });
      if (url.endsWith('/note.wav'))
        return new Response('private response', {
          headers: { 'content-type': 'audio/wav', 'content-length': String(9 * 1024 * 1024) },
        });
      return Response.json({});
    },
  });
  t.after(() => f.bridge.stop());
  f.catalog()[0].sounds = { note: { file: 'note.wav', kind: 'talk' } };
  await f.bridge.start();
  const key = f.bridge.snapshot().audio.key;
  await assert.rejects(
    () => f.bridge.soundAsset({ key, name: 'note' }),
    /^Error: 家园声音暂不可用。$/
  );
  await assert.rejects(
    () => f.bridge.speechUnits({ key, text: 'abc' }),
    /^Error: 家园声音暂不可用。$/
  );
  const count = f.requests.length;
  await assert.rejects(() => f.bridge.speechUnits({ key, text: 'x'.repeat(2001) }));
  assert.equal(f.requests.length, count);
});
