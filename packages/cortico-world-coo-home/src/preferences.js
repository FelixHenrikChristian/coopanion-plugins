import { existsSync, readFileSync, statSync } from 'node:fs';
import { readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ENVIRONMENT_MAX_LENGTH = 8000;
const LEGACY_ENVIRONMENT = `这里是 coo 家园，一处雨夜中的日式街角。便利店和茶房透出温暖的灯光，街道对面是可以生活的小屋与八块菜畦。小屋中可以休息、阅读、用餐、洗漱和使用家具。
家园角色与桌面角色是独立的生活实例。这里的聊天、活动与种植进度单独保存；家园内的动作不会移动或改变桌面角色。交流时可以自然、温暖地回应，也可以根据使用者的意思安排一项家园活动。
八块菜畦起初为空田，每块都可选择现有八种作物。播种后第一次浇水才开始生长，约 30–90 分钟成熟，无需反复看管，不会枯萎。家园暂停时生长暂停，关闭页面后仍会轻量推进。
安排活动前使用 coo_home 查看目录和状态。任务已接受、排队、到达与完成是不同阶段；只有工具确认完成后才描述为已经完成。使用者的手动操作优先。`;
const templatePath = fileURLToPath(new URL('../prompts/HOME_ENVIRONMENT.md', import.meta.url));
export const DEFAULT_ENVIRONMENT = readFileSync(templatePath, 'utf8').trim();
export const HOME_PROMPT_KEY = 'worlds.coo-home.environment';
export const HOME_PROMPT_VARS = Object.freeze([
  { name: 'home.activity', description: '家园当前正在进行的活动；不包含桌面动作或家园聊天。' },
  { name: 'home.needs', description: '家园的精力、饱腹、整洁和舒适状态。' },
  { name: 'home.garden', description: '八块菜畦的作物和生长阶段。', multiline: true },
  {
    name: 'home.inventory',
    description: '背包中的农作物、种子和食品数量，以及未被任务预留的可用数量。',
    multiline: true,
  },
  { name: 'home.wallet', description: '家园金币余额、待完成订单预留金额与可用金币。' },
]);
export function homePromptDocument(dataDir, language = 'zh') {
  if (typeof dataDir !== 'string' || !dataDir) return null;
  const deploymentPath = join(dataDir, 'coo-home', 'ENVIRONMENT.md'),
    en = language === 'en';
  // No role: this document must stay out of the main session.
  return {
    key: HOME_PROMPT_KEY,
    title: en ? 'Environment prompt' : '环境提示词',
    description: en
      ? 'Only used by independent home chat and optional AI plans. Maximum 8000 characters. Changes apply to the next home request.'
      : '仅用于独立家园聊天与可选 AI 计划，不加入桌面主会话。最多 8000 字符；保存后从下一次家园请求生效。',
    path: existsSync(deploymentPath) ? deploymentPath : templatePath,
    deploymentPath,
    vars: structuredClone(HOME_PROMPT_VARS),
  };
}
export function renderHomeTemplate(text, values = {}) {
  return text.replace(/\{\{\s*([\w.]+)\s*(?:\|([^}]*))?\}\}/g, (token, key, fallback) =>
    Object.hasOwn(values, key) ? values[key] || fallback?.trim() || '' : token
  );
}

function textValue(text) {
  if (typeof text !== 'string' || text.length > ENVIRONMENT_MAX_LENGTH) return null;
  if (!text.isWellFormed() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text))
    return null;
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

async function migrateLegacy(file) {
  const directory = dirname(file);
  const legacy = join(directory, 'preferences.json');
  const info = await stat(legacy);
  // Respect a previous native reset without creating a new migration marker.
  if (!existsSync(file) && !existsSync(join(directory, 'preferences-native.json'))) {
    if (info.size > 64 * 1024) throw Error('Oversized legacy prompt.');
    const saved = JSON.parse(await readFile(legacy, 'utf8'));
    const text = textValue(saved?.text);
    if (saved?.version !== 1 || text === null) throw Error('Invalid legacy prompt.');
    if (text !== DEFAULT_ENVIRONMENT && text !== LEGACY_ENVIRONMENT)
      await writeFile(file, text, { flag: 'wx' });
  }
  await rename(legacy, legacy + '.migrated');
}

export class HomePreferences {
  constructor({ dataDir } = {}) {
    this.nativePath = dataDir ? join(dataDir, 'coo-home', 'ENVIRONMENT.md') : null;
  }
  async start() {
    this.started = true;
    this.fallback = DEFAULT_ENVIRONMENT;
    try {
      if (this.nativePath) await migrateLegacy(this.nativePath);
    } catch (error) {
      if (!['ENOENT', 'EEXIST'].includes(error.code)) this.fallback = null;
    }
    return this.snapshot();
  }
  stop() {
    this.started = false;
  }
  // chatSystem() is synchronous. Cache validation as well as successful reads.
  read() {
    if (!this.nativePath) return this.fallback;
    const info = statSync(this.nativePath, { throwIfNoEntry: false });
    if (!info) {
      this.cached = null;
      return this.fallback;
    }
    const { mtimeMs, size } = info;
    // A second same-size write can share the timestamp of a fresh file on Windows.
    const stable = mtimeMs < Date.now() - 50;
    if (!stable || mtimeMs !== this.cached?.mtimeMs || size !== this.cached?.size) {
      const text = size > 64 * 1024 ? null : textValue(readFileSync(this.nativePath, 'utf8'));
      this.cached = stable ? { mtimeMs, size, text } : null;
      this.fallback = DEFAULT_ENVIRONMENT;
      return text;
    }
    return this.cached.text;
  }
  snapshot() {
    let text = null;
    try {
      if (this.started) text = this.read();
    } catch {
      this.cached = null;
    }
    const ok = text !== null;
    const message = ok ? null : '家园环境模板无法读取或超过 8000 字符，请修正后重试。';
    const storage = { ok, editable: ok, message };
    return { text, isDefault: text === DEFAULT_ENVIRONMENT, storage };
  }
  text(values = {}) {
    const { text, storage } = this.snapshot();
    if (!storage.ok) throw Object.assign(Error(storage.message), { code: 'HOME_ENV_STORAGE' });
    return renderHomeTemplate(text, values);
  }
}
