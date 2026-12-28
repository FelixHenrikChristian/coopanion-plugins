import { AppearanceBridge, disconnected } from './appearance.js';
import { readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { DECOR, decorStyle } from './decor.js';
import { postcardTitle } from './postcards.js';
import { skillSummary } from './journal.js';
import { wishInfo } from './wishes.js';
import { resolveAtmosphere } from '../data/season-clock.js';
import { BOOKS, findBook } from './library.js';
import { HomeLife, normalizeLifeState } from './life.js';
import { HomeStore } from './storage.js';
import { CROP_CATALOG, validateCrop } from './garden.js';
import { HomeModel, safeError, checkAbort } from './model.js';
import { HomeChat } from './chat.js';
import { HomeBrain, dayAt } from './brain.js';
import { HomePreferences, homePromptDocument } from './preferences.js';
import {
  HOME_DEFAULTS,
  HOME_SETTING_KEYS,
  homeConfigGroups,
  readHomeConfig,
  migrateHomeConfig,
} from './native-config.js';
import { economyCatalog } from './economy.js';

const OPERATIONS = [
  'status',
  'catalog',
  'command',
  'gardenPlan',
  'acceptHarvest',
  'acceptWish',
  'declineWish',
  'commerce',
  'walk',
  'cancel',
  'pause',
  'resume',
];
const PARAMETERS = {
  operation: {
    type: 'string',
    enum: OPERATIONS,
    description:
      '家园操作。查目录用 operation="catalog"，查状态用 operation="status"，使用家具用 operation="command"。',
  },
  itemId: { type: ['string', 'null'] },
  actionId: {
    type: ['string', 'null'],
    description: '物件的动作 ID，例如 sit。仅在 operation="command" 时填写。',
  },
  cropId: { type: ['string', 'null'], enum: [...CROP_CATALOG.map(crop => crop.id), null] },
  plotIds: { type: ['array', 'null'], items: { type: 'string' }, minItems: 1, maxItems: 8 },
  position: { type: ['array', 'null'], items: { type: 'number' }, minItems: 3, maxItems: 3 },
  enqueue: { type: ['boolean', 'null'] },
};
Object.assign(PARAMETERS, {
  bookId: { type: ['string', 'null'], enum: [...BOOKS.map(b => b.id), null] },
  eatAfter: { type: ['boolean', 'null'] },
  offerId: { type: ['string', 'null'] },
  kind: { type: ['string', 'null'], enum: ['buy', 'sell', 'tea', 'consume', 'cook', null] },
  lines: {
    type: ['array', 'null'],
    minItems: 1,
    maxItems: 20,
    items: {
      type: 'object',
      additionalProperties: false,
      required: ['itemId', 'quantity'],
      properties: {
        itemId: { type: 'string' },
        quantity: { type: 'integer', minimum: 1, maximum: 1_000_000_000 },
      },
    },
  },
  seatId: {
    type: ['string', 'null'],
    enum: ['teahouse.cushion.front', 'teahouse.cushion.back', null],
  },
});
const TOOL = {
  name: 'coo_home',
  strict: true,
  description:
    '查询和控制独立的 coo 家园。先用 catalog 找物件、动作和作物。不适用的字段填 null。command/walk 安排单项活动；gardenPlan 用 plotIds 和 cropId 一次安排最多8块田的播种及首次浇水，自动跳过已种同作物或被其他作物占用的田，不会铲除现有作物。批量种田必须用 gardenPlan，不能逐条发送互相覆盖的播种指令。回执 accepted/queued 仅表示安排，只有 recent 或 plans 的 completed 才表示完成。status 的 schedule 表示当前作息和待完成步骤，current 为正在执行的活动；moments 提供近两天已完成的生活片段，回答今天的活动时按 localDay 筛选，只转述记录中的事实。不会操作桌面角色或衣装。',
  tags: ['read', 'act', 'write'],
  parameters: {
    type: 'object',
    additionalProperties: false,
    required: Object.keys(PARAMETERS),
    properties: PARAMETERS,
  },
};
TOOL.description +=
  ' commerce 用 kind=buy/sell/tea/consume 和 lines[{itemId,quantity}] 安排购物、卖菜、茶房品茶或食用背包食品。目录 economy 包含合法商品与固定价格；先查金币、库存和预留量。只有用户明确要求才可消费或卖菜。买卖须走到便利店柜台，茶饮须走到茶房坐垫，完成才结算。付费种子每包种一畦，小葱种子无限免费。不要直接 command buy/sell/orderTea/consume。';
TOOL.description +=
  ' 同一条桌面指令先收再卖或先买种再播时，从第二步起给后续操作传 enqueue=true。已安排采收的成熟作物可用于后续订单，按实际采收结算。gardenPlan 返回 already-planned 表示前面的任务已覆盖该畦。';
TOOL.description +=
  ' 用户可以在可阅读的家具安排 command read，并使用 catalog.books 中的 bookId 指定书籍；一本书按章记录，只有完成的章节可当作实际读过的内容。';
TOOL.description +=
  ' 用户指定用收成做菜时，commerce kind=cook，每次一份，lines 选择 economy 目录中有 recipe 的菜品。eatAfter=true 会做好后去餐桌吃；否则存入背包。';
TOOL.description +=
  ' 只有当前对话中主人明确答应刚才的采收邀请（例如“去吧”）时才使用 acceptHarvest 和该邀请的 offerId；仅采收原先提醒的成熟作物。status 返回 life.harvestOffer。';
TOOL.description +=
  ' 家园里的活动由你自己完成，主人在屏幕外。说说自己的计划和感受，不要邀请主人参加。收到家园心愿时用第一人称询问“我想去……，可以吗？”。只在桌面对话中主人明确同意或拒绝刚才那次心愿时，用 acceptWish 或 declineWish 和原 offerId。禁止自问自答，禁止代替主人同意。status 的 life.wishOffer 是当前有效的心愿。未答、话题不明或已过期时不要派工。';
export const DESCRIBE = Object.freeze({
  tools: [TOOL],
  events: [
    {
      type: 'coo-home.garden',
      description: '独立家园的作物成熟与采收近况；不会包含家园聊天记录。',
      trigger: 'debounce',
    },
    {
      type: 'coo-home.life',
      description: '从已完成的家园活动中选取日常片段。空闲时 Coo 偶尔会问能否做一件自己想做的事。',
      trigger: 'debounce',
    },
  ],
});
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
function toolArgs(value) {
  if (!plain(value)) throw safeError('HOME_COMMAND', '请选择有效的家园操作。');
  // Some desktop calls use action for the operation. Keep actionId for furniture.
  if (Object.hasOwn(value, 'action')) {
    const { action, operation, ...fields } = value;
    if (action != null && operation != null && action !== operation) {
      throw safeError(
        'HOME_COMMAND',
        'operation 和 action 指定了不同的家园操作，请仅填写 operation。'
      );
    }
    value = { operation: operation ?? action, ...fields };
  }
  // In-flight replies from 0.8.2 retain their original receipt fingerprints.
  const legacyTV =
    ['acceptTV', 'declineTV'].includes(value.operation) && /^tv-[a-f0-9]{20}$/.test(value.offerId);
  if (!legacyTV && (!Object.hasOwn(value, 'operation') || !OPERATIONS.includes(value.operation)))
    throw safeError('HOME_COMMAND', '请用 operation 指定家园操作，例如 operation="catalog"。');
  if (Object.keys(value).some(key => !Object.hasOwn(PARAMETERS, key)))
    throw safeError('HOME_COMMAND', '家园操作包含不支持的参数。');
  // Responses strict schemas fill all optional slots. Only known null slots
  // mean omitted; unknown keys and unrelated non-null values still fail closed.
  value = Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== null));
  const allowed = ['acceptHarvest', 'acceptWish', 'declineWish', 'acceptTV', 'declineTV'].includes(
    value.operation
  )
    ? ['operation', 'offerId']
    : value.operation === 'command'
      ? ['operation', 'itemId', 'actionId', 'cropId', 'bookId', 'enqueue']
      : value.operation === 'gardenPlan'
        ? ['operation', 'plotIds', 'cropId', 'enqueue']
        : value.operation === 'commerce'
          ? ['operation', 'kind', 'lines', 'seatId', 'eatAfter', 'enqueue']
          : value.operation === 'walk'
            ? ['operation', 'position', 'enqueue']
            : ['operation'];
  if (Object.keys(value).some(key => !allowed.includes(key)))
    throw safeError('HOME_COMMAND', '家园操作包含不支持的参数。');
  const args = { operation: value.operation };
  if (value.operation === 'command') {
    if (
      !['itemId', 'actionId'].every(
        key => typeof value[key] === 'string' && value[key].length > 0 && value[key].length <= 96
      )
    )
      throw safeError('HOME_COMMAND', '请选择目录中的物件与动作。');
    args.itemId = value.itemId;
    args.actionId = value.actionId;
    if (value.bookId !== undefined) {
      if (value.actionId !== 'read' || !findBook(value.bookId))
        throw safeError('HOME_COMMAND', '请选择书架目录中的书籍。');
      args.bookId = value.bookId;
    }
    if (value.cropId !== undefined) args.cropId = validateCrop(value.cropId);
  }
  if (value.operation === 'acceptHarvest') {
    if (typeof value.offerId !== 'string' || !/^harvest-[a-f0-9]{20}$/.test(value.offerId))
      throw safeError('HOME_COMMAND', '请选择刚刚收到的成熟作物邀请。');
    args.offerId = value.offerId;
  }
  if (legacyTV || ['acceptWish', 'declineWish'].includes(value.operation)) {
    if (typeof value.offerId !== 'string' || !/^(?:wish|tv)-[a-f0-9]{20}$/.test(value.offerId))
      throw safeError('HOME_COMMAND', '请选择刚收到的家园心愿。');
    args.offerId = value.offerId;
  }
  if (value.operation === 'gardenPlan') {
    if (
      !Array.isArray(value.plotIds) ||
      value.plotIds.length < 1 ||
      value.plotIds.length > 8 ||
      value.plotIds.some(id => typeof id !== 'string' || !/^plot-[1-8]$/.test(id)) ||
      new Set(value.plotIds).size !== value.plotIds.length
    )
      throw safeError('HOME_COMMAND', '请选择1–8块不重复的菜畦。');
    args.plotIds = [...value.plotIds];
    args.cropId = validateCrop(value.cropId);
  }
  if (value.operation === 'walk') {
    if (
      !Array.isArray(value.position) ||
      value.position.length !== 3 ||
      !value.position.every(Number.isFinite)
    )
      throw safeError('HOME_COMMAND', '请选择有效的家园位置。');
    args.position = [...value.position];
  }
  if (value.operation === 'commerce') {
    if (
      !['buy', 'sell', 'tea', 'consume', 'cook'].includes(value.kind) ||
      !Array.isArray(value.lines) ||
      value.lines.length < 1 ||
      value.lines.length > 20 ||
      value.lines.some(
        line =>
          !plain(line) ||
          Object.keys(line).some(key => !['itemId', 'quantity'].includes(key)) ||
          typeof line.itemId !== 'string' ||
          line.itemId.length > 96 ||
          !Number.isSafeInteger(line.quantity) ||
          line.quantity < 1 ||
          line.quantity > 1_000_000_000
      )
    )
      throw safeError('HOME_COMMAND', '请从商品目录选择物品和有效数量。');
    args.kind = value.kind;
    args.lines = structuredClone(value.lines);
    if (value.eatAfter !== undefined) {
      if (value.kind !== 'cook' || typeof value.eatAfter !== 'boolean')
        throw safeError('HOME_COMMAND', '只有做菜可以安排餐后享用。');
      args.eatAfter = value.eatAfter;
    }
    if (value.seatId !== undefined) {
      if (
        value.kind !== 'tea' ||
        !['teahouse.cushion.front', 'teahouse.cushion.back'].includes(value.seatId)
      )
        throw safeError('HOME_COMMAND', '请选择茶房坐垫。');
      args.seatId = value.seatId;
    }
  }
  if (['command', 'gardenPlan', 'commerce', 'walk'].includes(value.operation)) {
    if (value.enqueue !== undefined && typeof value.enqueue !== 'boolean')
      throw safeError('HOME_COMMAND', '排队参数必须是开关。');
    args.enqueue = value.enqueue ?? false;
  }
  return args;
}

export class CooHomeWorld {
  id = 'coo-home';
  constructor(
    ctx,
    {
      bridgeFactory = options => new AppearanceBridge(options),
      clock = () => Date.now(),
      layout = null,
      storage = null,
      chatStorage = null,
      brainStorage = null,
      preferencesStorage = null,
      modelFactory = options => new HomeModel(options),
    } = {}
  ) {
    this.ctx = ctx;
    this.bridgeFactory = bridgeFactory;
    this.bridge = null;
    this.clock = clock;
    this.layout = layout;
    this.storage = storage;
    this.chatStorage = chatStorage;
    this.brainStorage = brainStorage;
    this.preferencesStorage = preferencesStorage;
    this.modelFactory = modelFactory;
    this.clients = new Set();
    this.clientPanels = new Map();
    this.presence = new Map();
    this.started = false;
    this.tail = Promise.resolve();
    this.life = null;
    this.timer = null;
    this.savedAt = 0;
    this.storageError = false;
    this.manualEpoch = 0;
    this.lifecycle = 0;
    this.chat = null;
    this.brain = null;
    this.preferences = null;
    this.model = null;
    this.host = {};
    this.modelsEnded = true;
    this.nativeConfig = false;
    this.configApplied = null;
    this.saveBusy = false;
    this.committedLife = null;
  }
  serial(action) {
    const result = this.tail.then(action);
    this.tail = result.catch(() => {});
    return result;
  }
  createLife(state) {
    return new HomeLife({
      layout: this.layout,
      state,
      clock: this.clock,
      timezone: this.ctx.timezone,
      pendingWish: time => {
        if (!this.committedLife) return null;
        return wishInfo(this.brain?.pendingWish(this.committedLife, time))?.actionId ?? null;
      },
    });
  }
  start(host = {}) {
    return this.serial(async () => {
      if (this.started) return;
      this.life = null;
      this.committedLife = null;
      this.host = host;
      this.lifecycle++;
      this.layout ??= JSON.parse(
        await readFile(new URL('../data/home-layout.json', import.meta.url), 'utf8')
      );
      this.storage ??= new HomeStore(this.ctx.dataDir);
      let saved;
      try {
        saved = await this.storage.load(raw => normalizeLifeState(raw, this.layout, this.clock()));
      } catch (error) {
        this.storageError = true;
        throw error;
      }
      this.life = this.createLife(saved);
      this.recovery = this.storage.recovery;
      this.life.advance(this.clock(), { offline: true });
      await this.persist();
      this.model = this.modelFactory({ ctx: this.ctx, host, clock: this.clock });
      this.preferences = new HomePreferences({
        dataDir: this.ctx.dataDir,
        store: this.preferencesStorage,
        clock: this.clock,
        onChange: () =>
          this.send({ phase: 'environment', environment: this.preferences.snapshot() }),
      });
      await this.preferences.start();
      this.chat = new HomeChat({
        dataDir: this.ctx.dataDir,
        store: this.chatStorage,
        model: this.model,
        clock: this.clock,
        onChange: () => this.send({ phase: 'chat', chat: this.chat.snapshot() }),
        beforeTurn: () => {
          this.manual();
          return { manualEpoch: this.manualEpoch, lifecycle: this.lifecycle };
        },
        tools: active => this.localTools('chat', active),
        system: () => this.chatSystem(),
      });
      this.brain = new HomeBrain({
        dataDir: this.ctx.dataDir,
        store: this.brainStorage,
        model: this.model,
        host,
        clock: this.clock,
        timezone: this.ctx.timezone,
        visible: () => this.visible(),
        context: () => this.modelSummary(),
        reportContext: () => this.committedLife ?? {},
        answeredWish: id => this.lastAnsweredWish === id,
        environment: () => this.preferences.text(this.envPromptVars()),
        canPlan: () => this.canPlan(),
        guard: () => this.planGuard(),
        tools: active => this.localTools('autonomous', active),
        onChange: () => this.send({ phase: 'brain', brain: this.brain.snapshot() }),
      });
      await this.chat.start();
      await this.brain.start(this.life.snapshot().garden.events);
      this.nativeConfig = await migrateHomeConfig(this.ctx, {
        autonomy: this.life.state.autonomy,
        brain: this.brain.state.settings,
      });
      this.configApplied = null;
      await this.applyNativeConfig();
      this.started = true;
      this.modelsEnded = true;
      this.bridge = this.bridgeFactory({
        botDir: this.ctx.botDir,
        onChange: () => this.broadcast(true),
      });
      try {
        await this.bridge.start();
        this.timer = setInterval(() => {
          void this.tick({ timer: true }).catch(() => {});
        }, 1000);
        this.timer.unref?.();
      } catch {
        this.started = false;
        await this.bridge.stop();
        this.bridge = null;
        await this.chat.stop();
        await this.brain.stop();
        await this.preferences.stop();
        await this.model.close();
        throw Error('The home appearance connection could not start.');
      }
    });
  }
  stop() {
    this.started = false;
    this.lifecycle++;
    clearInterval(this.timer);
    this.timer = null;
    this.brain?.cancel();
    this.chat?.active?.controller.abort();
    return this.serial(async () => {
      // A start already in the queue may have finished after stop was called.
      this.started = false;
      this.lifecycle++;
      clearInterval(this.timer);
      this.timer = null;
      this.brain?.cancel();
      this.chat?.active?.controller.abort();
      const settled = await Promise.allSettled([
        this.chat?.stop(),
        this.brain?.stop(),
        this.preferences?.stop(),
      ]);
      this.modelsEnded = settled.every(row => row.status === 'fulfilled' && row.value !== false);
      try {
        if (this.model) {
          const closed = await this.model.close();
          this.modelsEnded = closed !== false && this.modelsEnded;
        }
      } catch {
        this.modelsEnded = false;
      }
      try {
        if (this.life) {
          const previous = this.life.export();
          try {
            this.life.advance(this.clock());
            await this.persist();
            await this.storage.flush?.();
          } catch (error) {
            this.life = this.createLife(previous);
            throw error;
          }
        }
      } finally {
        await this.bridge?.stop();
        this.bridge = null;
        this.broadcast(true);
        for (const socket of this.clients) {
          try {
            socket.close('Home World stopped.');
          } catch {}
        }
        this.clients.clear();
        this.clientPanels.clear();
        this.presence.clear();
      }
    });
  }
  visible() {
    return [...this.presence.values()].some(Boolean);
  }
  manual() {
    this.manualEpoch++;
    this.brain?.cancel();
  }
  canPlan() {
    return (
      this.started &&
      !!this.life &&
      this.preferences?.snapshot().storage.editable !== false &&
      !this.life.state.paused &&
      this.life.state.autonomy &&
      !this.life.schedule().next &&
      !this.life.state.current?.routine &&
      !this.chat?.active &&
      this.clock() >= this.life.state.manualUntil &&
      this.life.state.current?.source !== 'manual' &&
      !this.life.state.queue.some(task => task.source === 'manual')
    );
  }
  planGuard() {
    const epoch = this.manualEpoch,
      lifecycle = this.lifecycle;
    return () =>
      this.lifecycle === lifecycle &&
      this.manualEpoch === epoch &&
      this.brain?.state.settings.aiEnabled &&
      this.canPlan();
  }
  readLife() {
    return this.life
      ? (this.saveBusy || this.storageError) && this.committedLife
        ? structuredClone(this.committedLife)
        : this.life.snapshot()
      : null;
  }
  panelSession = randomUUID();
  harvestStamp() {
    return this.panelSession + '/' + this.lifecycle + '/' + this.manualEpoch;
  }
  lifeStatus() {
    return this.life
      ? {
          ...this.readLife(),
          harvestStamp: this.harvestStamp(),
          storage: {
            ok: !this.storageError,
            savedAt: this.savedAt,
            recovery: this.recovery ?? 'new',
            message: this.storageError ? '家园进度暂时无法保存，请检查可用磁盘空间。' : null,
          },
        }
      : null;
  }
  status() {
    return {
      phase: 'life',
      appearance: this.bridge?.snapshot() ?? disconnected('家园尚未连接桌宠服务。'),
      life: this.lifeStatus(),
      chat: this.chat?.snapshot() ?? null,
      brain: this.brain?.snapshot() ?? null,
    };
  }
  panelValue(panel, value) {
    const keys =
      panel === 'settings'
        ? ['life', 'brain']
        : panel === 'environment'
          ? ['environment']
          : ['appearance', 'life', 'chat', 'brain'];
    const result = { phase: value.phase };
    for (const key of keys) if (value[key] !== undefined) result[key] = value[key];
    return Object.keys(result).length > 1 ? result : null;
  }
  panelStatus(panel) {
    return panel === 'environment'
      ? { phase: 'environment', environment: this.preferences?.snapshot() ?? null }
      : panel === 'settings'
        ? { phase: 'settings', life: this.lifeStatus(), brain: this.brain?.snapshot() ?? null }
        : this.status();
  }
  send(value) {
    for (const socket of this.clients) {
      if (!socket.open) {
        this.clients.delete(socket);
        this.clientPanels.delete(socket);
        this.presence.delete(socket);
        continue;
      }
      const scoped = this.panelValue(this.clientPanels.get(socket) ?? 'home', value);
      if (!scoped) continue;
      try {
        socket.send(JSON.stringify(scoped));
      } catch {
        this.clients.delete(socket);
        this.clientPanels.delete(socket);
        this.presence.delete(socket);
        try {
          socket.close('Home stream unavailable.');
        } catch {}
      }
    }
  }
  broadcast(full = false) {
    this.send(full ? this.status() : { phase: 'life', life: this.lifeStatus() });
  }
  async persist() {
    const snapshot = this.life.snapshot();
    this.saveBusy = true;
    try {
      await this.storage.save(this.life.export());
      this.committedLife = snapshot;
      // A committed decline frees up AI planning. If saving failed, Core
      // can retry the same answer without losing the original wish.
      this.lastAnsweredWish = this.life.state.receipts.findLast(r =>
        /^(wish|tv)-/.test(r.key)
      )?.key;
      this.savedAt = this.clock();
      this.storageError = false;
      this.saveRetryAt = 0;
      this.saveRetryDelay = 0;
    } catch {
      this.storageError = true;
      this.saveRetryDelay = Math.min(60_000, (this.saveRetryDelay || 2500) * 2);
      this.saveRetryAt = this.clock() + this.saveRetryDelay;
      throw safeError('HOME_SAVE', '家园进度暂时无法保存。');
    } finally {
      this.saveBusy = false;
    }
  }
  async applyNativeConfig() {
    if (!this.nativeConfig) return;
    const values = readHomeConfig(this.ctx.cfg),
      signature = JSON.stringify(values);
    if (signature === this.configApplied) return;
    this.manual();
    if (this.life.state.autonomy !== values.autonomy) {
      const previous = this.life.export();
      try {
        this.life.settings({ autonomy: values.autonomy });
        await this.persist();
      } catch (error) {
        this.life = this.createLife(previous);
        throw error;
      }
    }
    const brain = Object.fromEntries(
      HOME_SETTING_KEYS.filter(key => key !== 'autonomy').map(key => [key, values[key]])
    );
    if (Object.keys(brain).some(key => this.brain.state.settings[key] !== brain[key]))
      await this.brain.settings(brain);
    this.configApplied = signature;
  }
  configure(patch, kind) {
    if (
      !plain(patch) ||
      Object.keys(patch).some(
        key =>
          !(
            kind === 'life' ? ['autonomy'] : HOME_SETTING_KEYS.filter(key => key !== 'autonomy')
          ).includes(key)
      )
    )
      return Promise.reject(safeError('HOME_CONFIG', '家园配置包含不支持的选项。'));
    if (!this.nativeConfig) {
      if (kind === 'life') return this.control('settings', [patch]);
      this.manual();
      return this.brain.settings(patch).then(brain => ({ phase: 'brain', brain }));
    }
    this.manual();
    return this.serial(async () => {
      if (!this.started) throw safeError('HOME_DISABLED', '请先启用家园。');
      readHomeConfig({ ...this.ctx.cfg, ...patch });
      await this.ctx.persist(patch);
      await this.applyNativeConfig();
      this.broadcast();
      return kind === 'life' ? this.status() : { phase: 'brain', brain: this.brain.snapshot() };
    });
  }
  nextBackgroundTick() {
    const state = this.life.state;
    if (state.paused) return Infinity;
    const task = state.current;
    const nextTask = task
      ? state.updatedAt < task.arrivalAt
        ? task.arrivalAt
        : task.endsAt
      : state.queue.length
        ? state.updatedAt
        : state.autonomy
          ? Math.max(state.nextAutoAt, state.manualUntil)
          : Infinity;
    const deadlines = state.garden.plots
      .filter(p => p.readyAt !== null && p.stage !== 'ripe')
      .map(p => p.readyAt);
    return Math.min(nextTask, ...deadlines, state.updatedAt + 60_000);
  }
  async tick({ timer = false } = {}) {
    const result = await this.serial(async () => {
      if (!this.started || !this.life) return;
      await this.applyNativeConfig();
      const now = this.clock(),
        visible = this.visible(),
        state = this.life.state;
      if (timer && this.storageError && now < this.saveRetryAt) return;
      if (
        timer &&
        !this.storageError &&
        (state.paused || (!visible && now < this.nextBackgroundTick()))
      )
        return;
      const previous = this.life.export(),
        lastTask = state.current,
        lastEvent = state.garden.events.at(-1)?.id;
      const wasActing = lastTask && state.updatedAt >= lastTask.arrivalAt;
      try {
        this.life.advance(now, { visible, withSnapshot: false });
        const acting = state.current && now >= state.current.arrivalAt;
        const changed =
          lastTask?.id !== state.current?.id ||
          wasActing !== acting ||
          state.recent.at(-1)?.id !== previous.recent.at(-1)?.id ||
          state.garden.events.at(-1)?.id !== lastEvent;
        if (this.storageError || (!state.paused && (changed || now - this.savedAt >= 300_000)))
          await this.persist();
      } catch (error) {
        this.life = this.createLife(previous);
        if (this.clients.size) this.broadcast();
        throw error;
      }
      if (this.clients.size && (visible || !timer)) this.broadcast();
      if (!timer) return this.status();
    });
    const now = this.clock();
    if (this.started && (!timer || now >= (this.nextBrainPoll ?? 0))) {
      this.nextBrainPoll = now + 15_000;
      this.brain?.poll();
    }
    return result;
  }
  panelHarvest({ stamp, plots } = {}) {
    if (
      typeof stamp !== 'string' ||
      stamp.length > 96 ||
      !Array.isArray(plots) ||
      plots.length < 2 ||
      plots.length > 8 ||
      plots.some(
        p =>
          !plain(p) ||
          !/^plot-[1-8]$/.test(p.itemId) ||
          !CROP_CATALOG.some(c => c.id === p.cropId) ||
          !Number.isSafeInteger(p.cycle) ||
          p.cycle < 1
      ) ||
      new Set(plots.map(p => p.itemId)).size !== plots.length
    )
      throw safeError('HOME_COMMAND', '请重新查看成熟的菜畦。');
    const selected = plots
      .map(({ itemId, cropId, cycle }) => ({ itemId, cropId, cycle }))
      .sort((a, b) => a.itemId.localeCompare(b.itemId));
    const fingerprint = JSON.stringify([stamp, selected]);
    const key = 'panel-harvest-' + createHash('sha256').update(fingerprint).digest('hex');
    const previous = this.life.state.receipts.find(row => row.key === key);
    if (previous) return { ...previous.result, duplicate: true };
    if (stamp !== this.harvestStamp()) return { accepted: false, stale: true };
    const result = this.life.acceptHarvest({ plots: selected });
    if (result.accepted) {
      this.life.state.receipts.push({ key, fingerprint, result });
      this.life.state.receipts = this.life.state.receipts.slice(-128);
    }
    return result;
  }
  control(method, args) {
    const batch = method === 'harvestBatch';
    if (!batch && !['setDecor', 'setAtmosphere', 'framePostcard'].includes(method)) this.manual();
    return this.serial(async () => {
      if (!this.started || !this.life) throw safeError('HOME_DISABLED', '请先启用家园。');
      const previous = this.life.export();
      let receipt;
      try {
        receipt = batch ? this.panelHarvest(args[0]) : this.life[method](...args);
        if (batch && (receipt.stale || receipt.duplicate))
          return { ...this.status(), harvestBatch: receipt };
        await this.persist();
        if (batch && receipt.accepted) this.manual();
      } catch (error) {
        this.life = this.createLife(previous);
        this.broadcast();
        if (method === 'setDecor' && error.code === 'HOME_COMMERCE')
          return { ...this.status(), decorError: error.message };
        if (
          method === 'commerce' &&
          ['HOME_COMMERCE', 'HOME_ECONOMY', 'GARDEN_STAGE', 'HOME_COMMAND'].includes(error.code)
        )
          return { ...this.status(), commerce: { ok: false, error: error.message } };
        throw error;
      }
      this.broadcast();
      return { ...this.status(), ...(method === 'commerce' || batch ? { [method]: receipt } : {}) };
    });
  }
  homeView() {
    if (!this.life) return null;
    const state = this.readLife(),
      brief = task =>
        task
          ? Object.fromEntries(
              [
                'id',
                'itemId',
                'actionId',
                'cropId',
                'bookId',
                'chapter',
                'planId',
                'transactionId',
                'label',
                'source',
                'phase',
                'arrivalAt',
                'endsAt',
              ]
                .filter(key => task[key] !== undefined)
                .map(key => [key, task[key]])
            )
          : null;
    const zone = this.ctx.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    const latest = new Map();
    for (const row of state.moments) {
      const localDay = dayAt(row.at, zone);
      latest.set(localDay + '|' + row.kind + '|' + row.text, { ...row, localDay });
    }
    const moments = [...latest.values()].sort((a, b) => a.at - b.at);
    const invitation = this.brain?.state.harvestOffer;
    const hasRipeOffer =
      invitation &&
      !this.life.state.receipts.some(r => r.key === invitation.id) &&
      invitation.plots.some(row =>
        state.garden.plots.some(
          p =>
            p.id === row.itemId &&
            p.stage === 'ripe' &&
            p.cropId === row.cropId &&
            p.cycle === row.cycle
        )
      );
    const wishOffer = this.pendingWish(state);
    const roomStyles = Object.fromEntries(
      Object.keys(DECOR).map(id => [
        this.life.itemMap.get(id).label,
        decorStyle(id, state.decor.equipped[id] ?? 'default').label,
      ])
    );
    const framedPostcard = state.journal.pinned ?? state.postcard?.id ?? null;
    return {
      roomStyles,
      framedTitle: postcardTitle({ id: framedPostcard }) ?? null,
      interests: skillSummary(state.journal),
      atmosphere: resolveAtmosphere(state.atmosphere, new Date(this.clock())),
      library: state.library,
      postcard: state.postcard,
      framedPostcard,
      wishOffer,
      harvestOffer: hasRipeOffer ? structuredClone(invitation) : null,
      now: state.now,
      schedule: state.schedule,
      localDay: dayAt(state.now, zone),
      moments,
      paused: state.paused,
      autonomy: state.autonomy,
      position: state.position,
      needs: state.needs,
      current: brief(state.current),
      queue: state.queue.map(brief),
      plans: state.plans,
      recent: state.recent,
      items: state.items,
      inventory: state.inventory,
      wallet: state.wallet,
      transactions: state.transactions,
      garden: {
        plots: state.garden.plots,
        crops: state.garden.crops,
        totalHarvests: state.garden.totalHarvests,
      },
    };
  }
  async hasDesktopReply(inviteCursor) {
    const store = this.host.store;
    if (!Number.isSafeInteger(inviteCursor) || !store?.range) return false;
    // The official desktop input is archived before the model's reply turn.
    // Only check its envelope: home never inspects the person's words or audio.
    for (const [senderKey, type] of [
      ['desktop-pet.chat', 'desktop-pet.message'],
      ['desktop-pet.text', 'desktop-pet.message'],
      ['desktop-pet.voice', 'desktop-pet.speech'],
      ['desktop-pet.answer', 'desktop-pet.answer'],
    ]) {
      const [input] = await store.range({
        source: 'desktop-pet',
        senderKey,
        fromCursor: inviteCursor + 1,
        limit: 1,
      });
      if (
        input?.cursor > inviteCursor &&
        input.source === 'desktop-pet' &&
        input.senderKey === senderKey &&
        input.type === type &&
        !(type === 'desktop-pet.answer' && input.meta?.dismissed === true)
      )
        return true;
    }
    return false;
  }
  pendingWish(state) {
    const offer = wishInfo(this.brain?.pendingWish(state, this.clock()));
    return offer && !this.life.state.receipts.some(row => row.key === offer.id)
      ? { ...offer }
      : null;
  }
  todayJournal(period = 'today') {
    const zone = this.ctx.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    const today = dayAt(this.clock(), zone);
    // Subtract a calendar day from the local date, including on a 23/25-hour day.
    const day =
      period === 'yesterday'
        ? new Date(Date.parse(today + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10)
        : today;
    const timeFormat = new Intl.DateTimeFormat('zh-CN', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const state = this.committedLife;
    const settled = state?.transactions ?? [];
    const ids = new Set(settled.map(order => order.taskId));
    const rows = (state?.moments ?? [])
      .filter(moment => !ids.has(moment.id))
      .map(({ at, text }) => ({ at, text }));
    const verbs = {
      buy: '在便利店买了',
      sell: '在便利店卖了',
      tea: '在灯乃庭喝了',
      cook: '在厨房做好了',
      consume: '在餐桌享用了',
    };
    for (const order of settled) {
      const goods = order.lines
        .map(line => line.label + ' ' + line.quantity + ' ' + line.unit)
        .join('、');
      let text = verbs[order.kind] + goods;
      if (order.coinDelta)
        text +=
          '，' + (order.coinDelta > 0 ? '收入 ' : '花了 ') + Math.abs(order.coinDelta) + ' 金币';
      rows.push({ at: order.at, text });
    }
    for (const event of state?.garden?.events ?? []) {
      const crop = CROP_CATALOG.find(c => c.id === event.cropId);
      if (crop)
        rows.push({
          at: event.at,
          text:
            event.kind === 'harvest'
              ? `从 ${event.plotId.slice(5)} 号菜畦收了 ${crop.yieldCount} ${crop.yieldUnit}${crop.label}`
              : `${event.plotId.slice(5)} 号菜畦的${crop.label}成熟了`,
        });
    }
    return {
      day,
      entries: rows
        .filter(r => dayAt(r.at, zone) === day)
        .sort((a, b) => b.at - a.at)
        .map(r => ({ time: timeFormat.format(r.at), text: r.text })),
    };
  }
  catalogItems(panel = false) {
    return ((panel ? this.life?.panelCatalog : this.life?.catalog) ?? []).map(item => {
      const plot = this.life.state.garden.plots.find(plot => plot.id === item.id);
      return {
        ...structuredClone(item),
        ...(plot
          ? {
              cropId: plot.cropId,
              cropLabel: CROP_CATALOG.find(crop => crop.id === plot.cropId)?.label ?? null,
            }
          : {}),
      };
    });
  }
  toolCatalog() {
    return {
      books: BOOKS.map(({ id, title, chapters }) => ({
        id,
        title,
        chapters: chapters.map(c => c.title),
      })),
      crops: structuredClone(CROP_CATALOG),
      economy: economyCatalog(),
      items: this.catalogItems().map(item => ({
        id: item.id,
        label: item.label,
        room: item.room,
        kind: item.kind,
        ...(item.kind === 'plot' ? { cropId: item.cropId, cropLabel: item.cropLabel } : {}),
        actions: item.actions.map(action => ({
          id: action.id,
          canonicalId: action.canonical,
          label: action.label,
          description: action.description,
        })),
      })),
    };
  }
  modelSummary() {
    const state = this.homeView();
    if (!state) return null;
    const plots = state.garden.plots;
    return {
      interests: state.interests,
      atmosphere: state.atmosphere,
      now: state.now,
      localDay: state.localDay,
      schedule: state.schedule,
      paused: state.paused,
      autonomy: state.autonomy,
      current: state.current,
      queued: state.queue.length,
      availableCoins: state.wallet.available,
      needs: Object.fromEntries(
        Object.entries(state.needs).map(([key, value]) => [key, Math.round(value)])
      ),
      garden: {
        empty: plots.filter(p => p.stage === 'empty').length,
        water: plots.filter(p => p.stage === 'seeded').map(p => p.id),
        ripe: plots.filter(p => p.stage === 'ripe').map(p => p.id),
      },
      harvestOffer: state.harvestOffer,
      recentMoments: state.moments.slice(-3).map(({ at, text }) => ({ at, text })),
      details:
        '用 coo_home 的 status 查看菜畦、库存、订单、活动、计划、家具款式和走廊画作。家具换款和选画由主人在界面操作。',
    };
  }
  chatSystem() {
    return (
      '你是独立的 coo 家园中的陪伴角色。你自己在家园里生活，主人在屏幕外。谈自己的心情和打算，诸如“我想去看会儿电视，可以吗？”。不要邀请主人陪你看电视、吃饭、散步或参加任何场景内动作。自然聊天，也可以通过 coo_home 工具安排走动、家具活动或种菜。你只知道家园历史，不具有桌面主会话历史。禁止声称正在控制桌面原角色、修改外观或读写文件。先查 catalog 获取合法动作，不猜物件 ID。多块田播种及首次浇水使用一次 gardenPlan；逐项报告 skipped 的原因，不得声称占用的田已被重新播种。工具返回 accepted/queued 仅表示任务已安排，只有当前状态 recent 或 plans 中 completed 才能说已完成。模型出错或停止回复不会自动撤销已接受的家园任务。金币买卖和品茶只在用户明确指令时通过 commerce 安排。先查 economy 目录及 wallet/inventory，使用服务端价格；禁止自主购买、出售或消耗已购食品。订单 accepted 仅表示已安排，transactions 中已结算才可报告成交。小葱种子无限免费，其他作物每畦需要一包已购买种子。家里基础简餐、白水与沏茶免费。\n家园环境说明：\n' +
      this.preferences.text(this.envPromptVars()) +
      '\n当前家园：' +
      JSON.stringify(this.modelSummary())
    );
  }
  localTools(source, active) {
    return [
      { ...TOOL, handler: (args, context) => this.runTool(args, context, { source, active }) },
    ];
  }
  tools() {
    return [
      {
        ...TOOL,
        handler: (args, context = {}) => this.runTool(args, context, { source: 'desktop' }),
      },
    ];
  }
  async runTool(raw, context = {}, mode = { source: 'desktop' }) {
    try {
      const args = toolArgs(raw);
      checkAbort(context.signal);
      const result = await this.serial(async () => {
        checkAbort(context.signal);
        if (!this.started || !this.life) throw safeError('HOME_DISABLED', '请先启用家园。');
        if (
          mode.source === 'chat' &&
          (this.chat?.active !== mode.active || mode.active.controller.signal.aborted)
        )
          throw safeError('HOME_CANCELLED', '这条聊天请求已经停止，动作未执行。');
        if (
          mode.source === 'autonomous' &&
          (!mode.active.valid() || mode.active.controller.signal.aborted)
        )
          throw safeError('HOME_CANCELLED', '家园状态已经变化，旧计划已丢弃。');
        if (args.operation === 'status') return { ok: true, life: this.homeView() };
        if (args.operation === 'catalog') return { ok: true, ...this.toolCatalog() };
        if (
          mode.source === 'chat' &&
          (mode.active.manualEpoch !== this.manualEpoch || mode.active.lifecycle !== this.lifecycle)
        )
          throw safeError('HOME_CANCELLED', '已经收到更新的手动操作，这条旧聊天中的动作未执行。');
        const answeringWish = ['acceptWish', 'declineWish', 'acceptTV', 'declineTV'].includes(
          args.operation
        );
        if (answeringWish && mode.source !== 'desktop')
          throw safeError('HOME_COMMAND', '请在收到心愿的桌面对话中答复。');
        const fingerprint = JSON.stringify(args),
          callId = context.callId;
        const key =
          answeringWish || args.operation === 'acceptHarvest'
            ? args.offerId
            : typeof callId === 'string' && callId.length <= 160
              ? createHash('sha256')
                  .update(
                    JSON.stringify([
                      mode.source,
                      mode.active?.id ?? context.role ?? '',
                      mode.source === 'desktop' && Number.isSafeInteger(context.round)
                        ? context.round
                        : null,
                      callId,
                    ])
                  )
                  .digest('hex')
              : null;
        const previousReceipt = key ? this.life.state.receipts.find(row => row.key === key) : null;
        if (previousReceipt) {
          if (previousReceipt.fingerprint !== fingerprint)
            throw safeError(
              'HOME_COMMAND',
              answeringWish ? '这次心愿已经答复过了。' : '重复的工具编号不能更换参数。'
            );
          const result = { ...previousReceipt.result };
          if (args.operation === 'commerce') {
            const receipt = this.life.state.economy.requests.find(
              row => row.transactionId === result.transactionId
            );
            result.transactionStatus =
              receipt?.status ??
              (this.life.state.economy.transactions.some(row => row.id === result.transactionId)
                ? 'completed'
                : 'archived');
          }
          return { ...result, duplicate: true, life: this.homeView() };
        }
        if (
          mode.source === 'autonomous' &&
          (!['command', 'walk'].includes(args.operation) || args.enqueue || mode.active.acted)
        )
          throw safeError('HOME_COMMAND', '每次 AI 计划只允许安排一项家园动作。');
        if (
          args.operation === 'acceptHarvest' &&
          args.offerId !== this.brain.state.harvestOffer?.id
        )
          throw safeError('HOME_COMMAND', '这次采收邀请已失效，请查看当前菜畦。');
        if (answeringWish) {
          if (this.pendingWish(this.readLife())?.id !== args.offerId)
            throw safeError('HOME_COMMAND', '这次心愿已经失效，继续当前的安排。');
          if (!(await this.hasDesktopReply(this.brain.state.pendingCursor)))
            throw safeError('HOME_COMMAND', '还没有收到心愿之后的桌面答复，请先等主人回答。');
        }
        if (mode.source !== 'autonomous' && !answeringWish) {
          this.manual();
          if (mode.source === 'chat') mode.active.manualEpoch = this.manualEpoch;
        }
        const previous = this.life.export();
        let value;
        try {
          checkAbort(context.signal);
          const effective = { ...args };
          // One user's chat turn can describe a sequence. Subsequent tool calls
          // append only while work accepted by this exact turn is still active;
          // a later mouse command/turn still supersedes the entire queue.
          const ownPending =
            mode.source === 'chat' &&
            [this.life.state.current, ...this.life.state.queue].some(
              task => task && mode.active.acceptedTaskIds?.has(task.id)
            );
          if (
            ownPending &&
            ['command', 'gardenPlan', 'acceptHarvest', 'commerce', 'walk'].includes(args.operation)
          )
            effective.enqueue = true;
          if (mode.source === 'autonomous') this.life.autonomous(args);
          else if (args.operation === 'acceptHarvest')
            value = this.life.acceptHarvest(this.brain.state.harvestOffer, effective.enqueue);
          else if (answeringWish) {
            this.life.advance();
            const wish = this.pendingWish(this.life.snapshot());
            if (!wish || wish.id !== args.offerId)
              throw safeError('HOME_COMMAND', 'Coo 的安排已经变化，这次心愿已结束。');
            if (['acceptWish', 'acceptTV'].includes(args.operation)) {
              if (wish.key === 'sow') {
                value = this.life.gardenPlan({ plotIds: [wish.itemId], cropId: 'spring-onion' });
              } else {
                this.life.command({ itemId: wish.itemId, actionId: wish.actionId });
                value = {
                  ok: true,
                  accepted: true,
                  outcome: 'accepted',
                  taskId: this.life.state.current.id,
                };
              }
            } else value = { ok: true, outcome: 'declined' };
          } else if (args.operation === 'gardenPlan') value = this.life.gardenPlan(effective);
          else if (args.operation === 'commerce') {
            const suffix = key ?? randomUUID(),
              existing = this.life.state.economy?.requests?.find?.(order =>
                order.requestId?.endsWith(':' + suffix)
              );
            const at =
              this.chat?.state.turns.find(
                turn => mode.source === 'chat' && turn.id === mode.active?.id
              )?.at ?? this.clock();
            const { operation, ...order } = effective;
            value = this.life.commerce({
              ...order,
              requestId: existing?.requestId ?? `${Math.floor(at)}:${suffix}`,
            });
          } else if (['command', 'walk'].includes(args.operation))
            this.life[args.operation](effective);
          else this.life[args.operation]();
          if (['command', 'walk'].includes(args.operation)) {
            const task =
              effective.enqueue && this.life.state.queue.length
                ? this.life.state.queue.at(-1)
                : this.life.state.current;
            value = {
              ok: true,
              accepted: true,
              taskId: task.id,
              outcome: task === this.life.state.current ? 'accepted' : 'queued',
            };
          } else if (
            !answeringWish &&
            !['gardenPlan', 'acceptHarvest', 'commerce'].includes(args.operation)
          )
            value = {
              ok: true,
              outcome: { cancel: 'cancelled', pause: 'paused', resume: 'resumed' }[args.operation],
            };
          if (key) {
            this.life.state.receipts.push({ key, fingerprint, result: value });
            this.life.state.receipts = this.life.state.receipts.slice(-128);
          }
          await this.persist();
          if (answeringWish && value.accepted) this.manual();
          if (mode.source === 'autonomous') mode.active.acted = true;
          if (mode.source === 'chat' && value.accepted) {
            mode.active.acceptedTaskIds ??= new Set();
            for (const id of value.taskIds ?? [value.taskId]) mode.active.acceptedTaskIds.add(id);
          }
        } catch (error) {
          this.life = this.createLife(previous);
          this.broadcast();
          throw error;
        }
        this.broadcast();
        return { ...value, life: this.homeView() };
      });
      return { text: JSON.stringify(result) };
    } catch (error) {
      return {
        failed: true,
        text: JSON.stringify({
          ok: false,
          error:
            error.code?.startsWith('HOME_') || error.code === 'GARDEN_STAGE'
              ? error.message
              : '家园没有接受这条操作，请先查看目录和当前状态。',
        }),
      };
    }
  }
  envPromptVars() {
    if (!this.life)
      return {
        'home.activity': '',
        'home.needs': '',
        'home.garden': '',
        'home.inventory': '',
        'home.wallet': '',
      };
    const state = this.readLife(),
      stages = {
        empty: '空田',
        seeded: '已播种，等待首次浇水',
        seedling: '幼苗',
        growing: '生长中',
        ripe: '已成熟',
      };
    return {
      'home.activity': state.paused ? '家园已暂停' : (state.current?.label ?? '正在家园休息'),
      'home.needs': Object.entries({
        energy: '精力',
        hunger: '饱腹',
        hygiene: '整洁',
        comfort: '舒适',
      })
        .map(([key, label]) => `${label} ${Math.round(state.needs[key] ?? 0)}/100`)
        .join('，'),
      'home.garden': state.garden.plots
        .map(
          (plot, index) =>
            `菜畦 ${index + 1}：${CROP_CATALOG.find(crop => crop.id === plot.cropId)?.label ?? ''}${stages[plot.stage] ?? ''}`
        )
        .join('\n'),
      'home.inventory':
        state.inventory?.items
          .map(
            item =>
              `${item.label} ${item.quantity}${item.unit}，可用 ${item.available ?? item.quantity}${item.unit}`
          )
          .join('\n') ?? '',
      'home.wallet': state.wallet
        ? `金币 ${state.wallet.balance}，预留 ${state.wallet.reserved}，可用 ${state.wallet.available}`
        : '',
    };
  }
  webUi(language = 'zh') {
    const zh = language !== 'en';
    const methods = {
        home: [
          'status',
          'catalog',
          'setDecor',
          'framePostcard',
          'setAtmosphere',
          'command',
          'commerce',
          'harvestBatch',
          'walk',
          'settings',
          'cancel',
          'pause',
          'resume',
          'speechUnits',
          'speechBank',
          'soundAsset',
          'chatSend',
          'chatCancel',
          'chatHistory',
          'chatClear',
          'todayJournal',
          'brainSettings',
        ],
      },
      prompt = homePromptDocument(this.ctx.dataDir, language);
    return {
      label: zh ? 'coo家园' : 'Coo Home',
      panels: [{ id: 'home', title: zh ? '家园' : 'Home' }],
      config: homeConfigGroups(language),
      promptDocs: prompt ? [prompt] : [],
      invoke: async (panel, method, args = []) => {
        if (
          !Object.hasOwn(methods, panel) ||
          !methods[panel].includes(method) ||
          !Array.isArray(args)
        )
          throw Error('Unsupported home request.');
        if (method === 'status' && !args.length) {
          await this.tick();
          return this.panelStatus(panel);
        }
        if (method === 'catalog' && !args.length)
          return {
            books: structuredClone(BOOKS),
            items: this.catalogItems(true),
            crops: structuredClone(CROP_CATALOG),
            economy: economyCatalog(),
          };
        if (
          [
            'command',
            'commerce',
            'harvestBatch',
            'walk',
            'setDecor',
            'framePostcard',
            'setAtmosphere',
          ].includes(method) &&
          args.length === 1
        )
          return this.control(method, args);
        if (method === 'settings' && args.length === 1) return this.configure(args[0], 'life');
        if (['cancel', 'pause', 'resume'].includes(method) && !args.length)
          return this.control(method, args);
        if (!this.started) throw safeError('HOME_DISABLED', '请先启用家园。');
        if (
          ['speechUnits', 'speechBank', 'soundAsset'].includes(method) &&
          args.length === 1 &&
          plain(args[0])
        )
          return this.bridge[method](args[0]);
        if (method === 'chatSend' && args.length === 1)
          return { phase: 'chat', ...(await this.chat.send(args[0])) };
        if (method === 'chatCancel' && args.length === 1)
          return { phase: 'chat', chat: await this.chat.cancel(args[0]) };
        if (
          method === 'todayJournal' &&
          (!args.length || (args.length === 1 && ['today', 'yesterday'].includes(args[0])))
        )
          return this.todayJournal(args[0]);
        if (method === 'chatHistory' && !args.length)
          return { phase: 'chat', chat: this.chat.snapshot() };
        if (method === 'chatClear' && !args.length)
          return { phase: 'chat', chat: await this.chat.clear() };
        if (method === 'brainSettings' && args.length === 1)
          return this.configure(args[0], 'brain');
        throw Error('Unsupported home request.');
      },
      stream: (panel, socket) => {
        if (!Object.hasOwn(methods, panel) || !this.started) {
          socket.close('Home stream unavailable.');
          return;
        }
        this.clients.add(socket);
        this.clientPanels.set(socket, panel);
        if (panel === 'home') this.presence.set(socket, false);
        socket.onClose(() => {
          this.clients.delete(socket);
          this.clientPanels.delete(socket);
          this.presence.delete(socket);
        });
        if (panel === 'home')
          socket.onMessage?.(text => {
            if (typeof text !== 'string' || text.length > 256) return;
            try {
              const message = JSON.parse(text);
              if (message.type === 'presence' && typeof message.visible === 'boolean')
                this.presence.set(socket, message.visible);
            } catch {}
          });
        try {
          socket.send(JSON.stringify(this.panelStatus(panel)));
        } catch {
          this.clients.delete(socket);
          this.clientPanels.delete(socket);
          this.presence.delete(socket);
          socket.close('Home stream unavailable.');
        }
      },
    };
  }
  shutdownVerification() {
    return [
      {
        key: 'appearance-watcher',
        label: 'Home appearance watcher',
        status: this.started ? 'still-live' : 'verified-ended',
        detail: this.started
          ? 'Home watcher is active.'
          : 'Home watcher and panel streams are closed.',
        manualAction: this.started ? 'Disable the Home World.' : '',
      },
      {
        key: 'home-save',
        label: 'Home progress',
        status: this.storageError ? 'unknown' : this.started ? 'still-live' : 'verified-ended',
        detail: this.storageError
          ? 'The latest household progress could not be saved.'
          : 'Household save completed.',
        manualAction: this.storageError
          ? 'Check available disk space and enable the Home World again.'
          : '',
      },
      {
        key: 'home-model',
        label: 'Home model requests',
        status: this.started ? 'still-live' : this.modelsEnded ? 'verified-ended' : 'unknown',
        detail: this.modelsEnded
          ? 'Home requests ended.'
          : 'A provider has not confirmed that its request ended.',
        manualAction: this.modelsEnded
          ? ''
          : 'Close the host if the provider remains unresponsive.',
      },
    ];
  }
}

export default {
  id: 'coo-home',
  label: 'coo家园',
  defaults: () => ({ ...HOME_DEFAULTS }),
  create: ctx => new CooHomeWorld(ctx),
  describe: DESCRIBE,
};
