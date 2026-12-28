import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, readFile, writeFile, unlink, rm, utimes } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import {
  DEFAULT_ENVIRONMENT,
  ENVIRONMENT_MAX_LENGTH,
  HOME_PROMPT_KEY,
  HOME_PROMPT_VARS,
  HomePreferences,
  homePromptDocument,
  renderHomeTemplate,
} from '../src/preferences.js';

async function fixture(t) {
  const dataDir = await mkdtemp(join(tmpdir(), 'coo-home-prompt-'));
  const directory = join(dataDir, 'coo-home');
  t.after(async () => {
    assert.equal(dirname(resolve(dataDir)), resolve(tmpdir()));
    assert.ok(basename(dataDir).startsWith('coo-home-prompt-'));
    await rm(dataDir, { recursive: true, force: true });
  });
  await mkdir(directory);
  return {
    dataDir,
    directory,
    file: join(directory, 'ENVIRONMENT.md'),
    legacy: join(directory, 'preferences.json'),
    async open() {
      const prefs = new HomePreferences({ dataDir });
      await prefs.start();
      return prefs;
    },
  };
}

test('native home document is role-free and only expands declared values and fallbacks', async t => {
  const f = await fixture(t);
  const doc = homePromptDocument(f.dataDir);
  assert.equal(doc.key, HOME_PROMPT_KEY);
  assert.equal(doc.role, undefined);
  assert.equal(doc.deploymentPath, f.file);
  assert.deepEqual(doc.vars, HOME_PROMPT_VARS);
  assert.equal((await readFile(doc.path, 'utf8')).trim(), DEFAULT_ENVIRONMENT);
  assert.equal(
    renderHomeTemplate('{{home.activity}} / {{home.inventory | 空}} / {{unknown}}', {
      'home.activity': '阅读',
      'home.inventory': '',
    }),
    '阅读 / 空 / {{unknown}}'
  );
  const prefs = await f.open();
  assert.equal(prefs.text(), DEFAULT_ENVIRONMENT);
  assert.deepEqual(await readdir(f.directory), []);
});

test('live template follows creation, same-size edits, size changes and native reset', async t => {
  const f = await fixture(t);
  const prefs = await f.open();
  await writeFile(f.file, '\uFEFFone\r\n{{home.activity}}');
  await utimes(f.file, 1000, 1000);
  assert.equal(homePromptDocument(f.dataDir).path, f.file);
  assert.equal(prefs.text({ 'home.activity': '阅读' }), 'one\n阅读');
  assert.equal(prefs.text({ 'home.activity': '用餐' }), 'one\n用餐');
  await writeFile(f.file, '\uFEFFtwo\r\n{{home.activity}}');
  await utimes(f.file, 2000, 2000);
  assert.equal(prefs.text(), 'two\n{{home.activity}}');
  await writeFile(f.file, 'changed length');
  await utimes(f.file, 2000, 2000);
  assert.equal(prefs.text(), 'changed length');
  await unlink(f.file);
  assert.equal(prefs.text(), DEFAULT_ENVIRONMENT);
  await prefs.stop();
  assert.throws(() => prefs.text(), { code: 'HOME_ENV_STORAGE' });
});

test('oversized templates block use until repaired and never overwrite user edits', async t => {
  const f = await fixture(t);
  const oversized = 'x'.repeat(ENVIRONMENT_MAX_LENGTH + 1);
  await writeFile(f.file, oversized);
  const prefs = await f.open();
  for (const invalid of [oversized, 'x'.repeat(65537), 'bad\u0000text']) {
    await writeFile(f.file, invalid);
    assert.equal(prefs.snapshot().storage.editable, false);
    assert.throws(() => prefs.text(), { code: 'HOME_ENV_STORAGE' });
    assert.equal(await readFile(f.file, 'utf8'), invalid);
    await writeFile(f.file, 'repaired');
    assert.equal(prefs.snapshot().storage.ok, true);
    assert.equal(prefs.text(), 'repaired');
  }
});

test('legacy custom text migrates once and cannot reappear after native reset', async t => {
  const f = await fixture(t);
  const text = 'custom legacy {{home.wallet}}';
  await writeFile(f.legacy, JSON.stringify({ version: 1, text, revision: 3, updatedAt: 500 }));
  const prefs = await f.open();
  assert.equal(await readFile(f.file, 'utf8'), text);
  assert.equal(prefs.text({ 'home.wallet': '42' }), 'custom legacy 42');
  await prefs.stop();
  await unlink(f.file);
  assert.equal((await f.open()).text(), DEFAULT_ENVIRONMENT);
  assert.ok((await readdir(f.directory)).every(name => !name.endsWith('.json')));
});

test('migration skips default text and never replaces an existing native document', async t => {
  const f = await fixture(t);
  await writeFile(f.legacy, JSON.stringify({ version: 1, text: DEFAULT_ENVIRONMENT }));
  assert.equal((await f.open()).text(), DEFAULT_ENVIRONMENT);
  await assert.rejects(readFile(f.file), { code: 'ENOENT' });
  await writeFile(f.legacy, JSON.stringify({ version: 1, text: 'legacy' }));
  await writeFile(f.file, 'native');
  assert.equal((await f.open()).text(), 'native');
  assert.equal(await readFile(f.file, 'utf8'), 'native');
});

test('a damaged legacy prompt stays intact and a native edit restores access', async t => {
  const f = await fixture(t);
  await writeFile(f.legacy, '{partial');
  const prefs = await f.open();
  assert.throws(() => prefs.text(), { code: 'HOME_ENV_STORAGE' });
  await writeFile(f.file, 'native');
  assert.equal(prefs.text(), 'native');
  assert.equal(await readFile(f.legacy, 'utf8'), '{partial');
});

test('an earlier native reset stays in effect even with a leftover legacy document', async t => {
  const f = await fixture(t);
  const marker = join(f.directory, 'preferences-native.json');
  await writeFile(f.legacy, JSON.stringify({ version: 1, text: 'old custom prompt' }));
  const previous = JSON.stringify({ version: 1, migrated: true });
  await writeFile(marker, previous);
  assert.equal((await f.open()).text(), DEFAULT_ENVIRONMENT);
  assert.equal(await readFile(marker, 'utf8'), previous);
  await assert.rejects(readFile(f.file), { code: 'ENOENT' });
});
