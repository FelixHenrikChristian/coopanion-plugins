import { createHash } from 'node:crypto';
import { HOUR, HISTORY, gardenText } from './moments.js';
import { chooseWish, savedWish, liveWish, wishMessage } from './wishes.js';
import { HomeStore } from './storage.js';
import { safeError, checkAbort, settleWithin } from './model.js';

const clone = structuredClone,
  plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
export const BRAIN_DEFAULTS = Object.freeze({
  aiEnabled: false,
  intervalMinutes: 30,
  dailyCalls: 12,
  dailyReports: 4,
  desktopReports: true,
});
const COOLDOWN = 15 * 60_000;
// The garden retains 64 events. A replacement can also describe two current
// and two previously queued household moments.
const MAX_REPORT_IDS = 68;
const validReportIds = ids =>
  Array.isArray(ids) &&
  ids.length <= MAX_REPORT_IDS &&
  ids.every(id => typeof id === 'string' && id.length <= 120);
const eveningTopics = new Set(['eat', 'cook', 'desk', 'bath', 'shower', 'sleep', 'nap']);
const formatters = new Map();
function localClock(zone) {
  const key = zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!formatters.has(key))
    formatters.set(
      key,
      new Intl.DateTimeFormat('sv-SE', {
        timeZone: key,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
    );
  return formatters.get(key);
}
const localHour = local => Number(local.slice(-5, -3));
export const dayAt = (time, zone) => localClock(zone).format(time).slice(0, 10);
function currentHarvestOffer(events, plots) {
  const rows = events.filter(
    e =>
      e.kind === 'ripe' &&
      plots.some(
        p => p.id === e.plotId && p.stage === 'ripe' && p.cropId === e.cropId && p.cycle === e.cycle
      )
  );
  if (!rows.length) return null;
  const ids = rows
    .map(e => e.id)
    .sort()
    .join('|');
  return {
    id: 'harvest-' + createHash('sha256').update(ids).digest('hex').slice(0, 20),
    plots: rows.map(e => ({ itemId: e.plotId, cropId: e.cropId, cycle: e.cycle })),
  };
}
function savedOffer(value) {
  if (!value) return null;
  if (
    !/^harvest-[a-f0-9]{20}$/.test(value.id) ||
    !Array.isArray(value.plots) ||
    !value.plots.length ||
    value.plots.length > 8 ||
    new Set(value.plots.map(p => p?.itemId)).size !== value.plots.length ||
    value.plots.some(
      p =>
        !/^plot-[1-8]$/.test(p?.itemId) ||
        !Number.isSafeInteger(p.cycle) ||
        p.cycle < 1 ||
        typeof p.cropId !== 'string' ||
        p.cropId.length > 32
    )
  )
    throw Error('Invalid harvest invitation.');
  return {
    id: value.id,
    plots: value.plots.map(({ itemId, cropId, cycle }) => ({ itemId, cropId, cycle })),
  };
}
function activeWish(offer, view, now, zone) {
  if (!offer) return null;
  return liveWish(offer, view, now, localHour(localClock(zone).format(now)));
}
function wishDeadline(now, zone) {
  const limit = now + 30 * 60_000;
  for (let at = (Math.floor(now / 60_000) + 1) * 60_000; at <= limit; at += 60_000) {
    if (localHour(localClock(zone).format(at)) >= 21) return at;
  }
  return limit;
}
function validateSettings(patch, base = BRAIN_DEFAULTS) {
  if (!plain(patch) || Object.keys(patch).some(key => !Object.hasOwn(BRAIN_DEFAULTS, key)))
    throw safeError('HOME_SETTINGS', '家园 AI 设置无效。');
  const value = { ...base, ...patch };
  if (
    typeof value.aiEnabled !== 'boolean' ||
    typeof value.desktopReports !== 'boolean' ||
    !Number.isInteger(value.intervalMinutes) ||
    value.intervalMinutes < 5 ||
    value.intervalMinutes > 1440 ||
    !Number.isInteger(value.dailyCalls) ||
    value.dailyCalls < 0 ||
    value.dailyCalls > 100 ||
    !Number.isInteger(value.dailyReports) ||
    value.dailyReports < 0 ||
    value.dailyReports > 24
  )
    throw safeError(
      'HOME_SETTINGS',
      'AI 间隔需为 5–1440 分钟，请求额度为 0–100，主动汇报额度为 0–24。'
    );
  return value;
}
const initial = (time, zone, seen = []) => ({
  version: 1,
  revision: 0,
  settings: { ...BRAIN_DEFAULTS },
  usage: { day: dayAt(time, zone), calls: 0, reports: 0 },
  nextPlanAt: time + 30 * 60_000,
  lastReportAt: 0,
  seen: seen.slice(-256),
  outbox: null,
});
export function normalizeBrain(raw) {
  if (plain(raw) && Number.isInteger(raw.version) && raw.version > 1)
    throw safeError('HOME_SAVE_UNSUPPORTED', '家园 AI 设置来自较新的版本，原文件已保留。');
  if (
    !plain(raw) ||
    raw.version !== 1 ||
    !plain(raw.usage) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(raw.usage.day) ||
    !['calls', 'reports'].every(
      key => Number.isSafeInteger(raw.usage[key]) && raw.usage[key] >= 0
    ) ||
    !Number.isFinite(raw.nextPlanAt) ||
    !Number.isFinite(raw.lastReportAt) ||
    !Array.isArray(raw.seen) ||
    raw.seen.length > 256 ||
    raw.seen.some(id => typeof id !== 'string' || id.length > 120)
  )
    throw Error('Invalid home AI save');
  const settings = validateSettings(raw.settings),
    outbox = raw.outbox;
  if (
    outbox !== null &&
    (!plain(outbox) ||
      !/^home-report:[a-f0-9]{24}$/.test(outbox.id) ||
      !Number.isFinite(outbox.at) ||
      !validReportIds(outbox.eventIds) ||
      typeof outbox.text !== 'string' ||
      outbox.text.length > 500 ||
      typeof outbox.wake !== 'boolean')
  )
    throw Error('Invalid home report');
  if (outbox?.carriedIds !== undefined && !validReportIds(outbox.carriedIds))
    throw Error('Invalid replaced home report');
  if (outbox?.budgetDay !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(outbox.budgetDay))
    throw Error('Invalid home report date');
  return {
    harvestOffer: savedOffer(raw.harvestOffer),
    wishOffer: savedWish(raw.wishOffer ?? raw.tvOffer),
    lastWishAt: Number(raw.lastWishAt ?? raw.lastTvInviteAt) || 0,
    lastTopics: (Array.isArray(raw.lastTopics) ? raw.lastTopics : [])
      .filter(k => typeof k === 'string' && k.length < 40)
      .slice(-2),
    pendingCursor: Number.isSafeInteger(raw.pendingCursor) ? raw.pendingCursor : null,
    sharingSince: Number.isFinite(raw.sharingSince) ? raw.sharingSince : null,
    lastDailyAt: Number(raw.lastDailyAt) || 0,
    version: 1,
    revision: Math.max(0, Math.floor(raw.revision ?? 0)),
    settings,
    usage: { day: raw.usage.day, calls: raw.usage.calls, reports: raw.usage.reports },
    nextPlanAt: raw.nextPlanAt,
    lastReportAt: raw.lastReportAt,
    seen: [...new Set(raw.seen)],
    outbox: outbox
      ? {
          wishOffer: savedWish(outbox.wishOffer ?? outbox.tvOffer),
          type: outbox.type === 'coo-home.life' ? 'coo-home.life' : 'coo-home.garden',
          dailyText: typeof outbox.dailyText === 'string' ? outbox.dailyText.slice(0, 400) : '',
          id: outbox.id,
          at: outbox.at,
          eventIds: clone(outbox.eventIds),
          ...(outbox.carriedIds ? { carriedIds: clone(outbox.carriedIds) } : {}),
          ...(outbox.budgetDay ? { budgetDay: outbox.budgetDay } : {}),
          text: outbox.text,
          wake: outbox.wake,
        }
      : null,
  };
}

export class HomeBrain {
  constructor({
    dataDir,
    store,
    model,
    host = {},
    clock = () => Date.now(),
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone,
    context = () => ({}),
    reportContext = context,
    answeredWish = () => false,
    environment = () => '',
    tools = () => [],
    canPlan = () => false,
    guard = () => () => false,
    onChange = () => {},
    visible = () => false,
  } = {}) {
    this.store = store ?? new HomeStore(dataDir, { name: 'brain' });
    this.model = model;
    this.host = host;
    this.clock = clock;
    this.timezone = timezone;
    this.context = context;
    this.reportContext = reportContext;
    this.answeredWish = answeredWish;
    this.environment = environment;
    this.tools = tools;
    this.canPlan = canPlan;
    this.guard = guard;
    this.onChange = onChange;
    this.visible = visible;
    this.state = initial(clock(), timezone);
    this.tail = Promise.resolve();
    this.started = false;
    this.available = true;
    this.storageError = null;
    this.active = null;
    this.job = null;
    this.reporting = null;
    this.pending = new Set();
    this.ended = true;
  }
  async start(events = []) {
    try {
      this.state =
        (await this.store.load(normalizeBrain)) ??
        initial(
          this.clock(),
          this.timezone,
          events.map(event => event.id)
        );
      if (this.state.sharingSince == null) {
        this.state.sharingSince = this.clock();
        this.state.outbox = null;
        this.state.seen = events.map(event => event.id);
      }
      await this.store.save(this.state);
      this.available = true;
      this.storageError = null;
    } catch {
      this.available = false;
      this.storageError = '家园 AI 设置暂时无法读取或保存；原文件已保留，AI 与主动汇报已停用。';
    }
    this.started = true;
  }
  serial(action) {
    const result = this.tail.then(action);
    this.tail = result.catch(() => {});
    return result;
  }
  update(action) {
    return this.serial(async () => {
      if (!this.available) throw safeError('HOME_BRAIN_STORAGE', this.storageError);
      const previous = clone(this.state);
      try {
        this.day();
        const result = await action();
        this.state.revision++;
        await this.store.save(this.state);
        this.storageError = null;
        this.onChange();
        return result;
      } catch (error) {
        this.state = previous;
        if (!error.code?.startsWith('HOME_')) {
          this.storageError = '家园 AI 设置暂时无法保存，暂不启动新的模型请求。';
          this.onChange();
          throw safeError('HOME_BRAIN_STORAGE', this.storageError);
        }
        throw error;
      }
    });
  }
  day() {
    const day = dayAt(this.clock(), this.timezone);
    if (day > this.state.usage.day) this.state.usage = { day, calls: 0, reports: 0 };
  }
  snapshot() {
    return {
      revision: this.state.revision,
      settings: clone(this.state.settings),
      usage: clone(this.state.usage),
      nextPlanAt: this.state.nextPlanAt,
      lastReportAt: this.state.lastReportAt,
      job: this.job ? clone(this.job) : null,
      storage: { ok: !this.storageError, message: this.storageError },
    };
  }
  async settings(patch) {
    const next = validateSettings(patch, this.state.settings);
    this.cancel();
    await this.update(() => {
      const was = this.state.settings.aiEnabled;
      if (next.desktopReports !== this.state.settings.desktopReports) {
        this.state.sharingSince = this.clock();
        this.state.outbox = null;
        this.state.harvestOffer = null;
        this.state.wishOffer = null;
      }
      this.state.settings = next;
      if (!was && next.aiEnabled) this.state.nextPlanAt = this.clock() + 5000;
      else
        this.state.nextPlanAt = Math.max(
          this.clock(),
          Math.min(this.state.nextPlanAt, this.clock() + next.intervalMinutes * 60_000)
        );
    });
    if (!next.desktopReports)
      await this.withdrawDisabledReport().catch(() => {}); // The host timer retries a disconnected queue.
    else if (next.dailyReports === 0)
      await this.retireWish(this.reportContext(), this.clock()).catch(() => {});
    return this.snapshot();
  }
  async withdrawDisabledReport() {
    const cursor = this.state.pendingCursor;
    if (
      this.state.settings.desktopReports ||
      !Number.isSafeInteger(cursor) ||
      !this.host.withdrawPending
    )
      return;
    await this.host.withdrawPending(cursor);
    await this.update(() => {
      if (this.state.pendingCursor === cursor) this.state.pendingCursor = null;
    });
  }
  cancel() {
    if (this.active) {
      this.active.controller.abort();
      this.active = null;
      this.job = { status: 'cancelled', at: this.clock() };
      this.onChange();
    }
  }
  async reserveCall(active) {
    checkAbort(active.controller.signal);
    await this.update(() => {
      checkAbort(active.controller.signal);
      if (!active.valid()) throw safeError('HOME_CANCELLED', '家园状态已经变化，旧计划已丢弃。');
      if (this.state.usage.calls >= this.state.settings.dailyCalls)
        throw safeError('HOME_AI_BUDGET', '今天的家园 AI 请求额度已用完，规则生活会继续。');
      this.state.usage.calls++;
    });
  }
  poll() {
    if (!this.started || !this.available) return;
    if (
      !this.reporting &&
      (this.state.settings.desktopReports ||
        (Number.isSafeInteger(this.state.pendingCursor) && this.host.withdrawPending))
    ) {
      const request = this.state.settings.desktopReports
        ? this.report()
        : this.withdrawDisabledReport();
      const work = request
        .catch(() => {})
        .finally(() => {
          if (this.reporting === work) this.reporting = null;
        });
      this.reporting = work;
    }
    if (
      !this.active &&
      !this.pendingWish(this.reportContext()) &&
      this.state.settings.aiEnabled &&
      this.clock() >= this.state.nextPlanAt &&
      this.canPlan()
    ) {
      const active = {
        id: `plan-${this.clock()}-${this.state.revision}`,
        controller: new AbortController(),
        valid: this.guard(),
        acted: false,
      };
      this.active = active;
      this.job = { status: 'running', at: this.clock() };
      this.onChange();
      active.promise = this.plan(active).finally(() => this.pending.delete(active.promise));
      this.pending.add(active.promise);
    }
  }
  async plan(active) {
    try {
      await this.update(() => {
        checkAbort(active.controller.signal);
        this.state.nextPlanAt = this.clock() + this.state.settings.intervalMinutes * 60_000;
      });
      checkAbort(active.controller.signal);
      const result = await this.model.run({
        records: [],
        system:
          '你是独立家园中的角色。按自己的兴趣和当前生活状态选择一项轻量活动，主人在屏幕外，只有你在家园里行动，可使用 coo_home 查看目录和状态。只安排一项家园动作，不访问桌面、文件或外部世界，不重复安排已经接受的任务。用户的手动操作永远优先。\n家园环境说明：\n' +
          this.environment() +
          '\n当前家园：' +
          JSON.stringify(this.context()),
        tools: this.tools(active),
        signal: active.controller.signal,
        sessionId: 'coo-home/autonomy',
        beforeRespond: () => this.reserveCall(active),
      });
      checkAbort(active.controller.signal);
      if (!active.valid()) throw safeError('HOME_CANCELLED', '旧计划已丢弃。');
      this.job = {
        status: 'done',
        at: this.clock(),
        acted: active.acted,
        calls: result.calls ?? 0,
      };
    } catch (error) {
      if (this.active === active)
        this.job = {
          status:
            error.code === 'HOME_CANCELLED' || active.controller.signal.aborted
              ? 'cancelled'
              : 'error',
          at: this.clock(),
          error: error.code?.startsWith('HOME_')
            ? error.message
            : '本次 AI 计划未完成，规则生活会继续。',
        };
    } finally {
      if (this.active === active) this.active = null;
      this.onChange();
    }
  }
  pendingWish(view, now = this.clock()) {
    const { settings, wishOffer } = this.state;
    if (
      !wishOffer ||
      !settings.desktopReports ||
      settings.dailyReports === 0 ||
      this.answeredWish(wishOffer.id)
    )
      return null;
    return activeWish(this.state.wishOffer, view, now, this.timezone);
  }
  async retireWish(view, now) {
    const offer = this.state.wishOffer;
    if (!offer || this.pendingWish(view, now)) return;
    const cursor = this.state.pendingCursor;
    if (Number.isSafeInteger(cursor)) await this.host.withdrawPending?.(cursor);
    await this.update(() => {
      if (this.state.wishOffer?.id !== offer.id) return;
      this.state.wishOffer = null;
      if (this.state.pendingCursor === cursor) this.state.pendingCursor = null;
    });
  }
  async report() {
    if (!this.host.pushEvent || !this.started || !this.state.settings.desktopReports) return;
    const now = this.clock(),
      local = localClock(this.timezone).format(now),
      hour = localHour(local);
    const view = this.reportContext(),
      since = Math.max(this.state.sharingSince ?? now, now - HISTORY);
    await this.retireWish(view, now);
    const pending = this.state.outbox;
    if (
      pending?.wishOffer &&
      !pending.carriedIds?.length &&
      (!this.state.settings.dailyReports ||
        !activeWish(pending.wishOffer, view, now, this.timezone))
    ) {
      // Core may already have archived the question when our final save failed.
      // A paused desktop must not be woken with it after bedtime or after a restart.
      const archived = (
        await this.host.store?.range?.({ source: 'coo-home', senderKey: pending.id, limit: 1 })
      )?.[0];
      if (Number.isSafeInteger(archived?.cursor))
        await this.host.withdrawPending?.(archived.cursor);
      await this.update(() => {
        if (this.state.outbox?.id === pending.id) this.state.outbox = null;
      });
      return;
    }
    if (hour < 8 || hour >= 22) return;
    if (!this.state.outbox && this.state.lastReportAt && now - this.state.lastReportAt < COOLDOWN)
      return;
    const plots = view.garden?.plots ?? [];
    const garden = (view.garden?.events ?? []).filter(
      e =>
        e.at >= this.state.sharingSince &&
        !this.state.seen.includes(e.id) &&
        (e.at >= since ||
          (e.kind === 'ripe' &&
            plots.some(p => p.id === e.plotId && p.cycle === e.cycle && p.stage === 'ripe')))
    );
    const gardenSummary = gardenText(garden, plots);
    const moments = (view.moments ?? []).filter(
      m => m.at >= since && m.at > (this.state.lastDailyAt ?? 0)
    );
    // A routine breakfast can go in the evening recap. A request from the user or
    // a visit to the tea room has more to say, particularly if yesterday differed.
    const eligible = moments.filter(
      m =>
        hour >= 18 ||
        (dayAt(m.at, this.timezone) === local.slice(0, 10) &&
          (m.kind === 'book' ||
            (!m.routine && m.source !== 'autonomous' && !eveningTopics.has(m.kind))))
    );
    const score = m =>
      (m.source === 'manual' ? 3 : 0) +
      (['book', 'recipe', 'teahouse'].includes(m.kind) ? 3 : 0) -
      (this.state.lastTopics?.includes(m.kind) ? 4 : 0) -
      (eveningTopics.has(m.kind) ? 2 : 0);
    const sorted = eligible.slice().sort((a, b) => score(b) - score(a) || b.at - a.at);
    const kinds = new Set(),
      distinct = [];
    for (const m of sorted)
      if (!kinds.has(m.kind)) {
        kinds.add(m.kind);
        distinct.push(m);
      }
    const day = local.slice(0, 10);
    const dailyDue =
      distinct.length > 0 &&
      dayAt(this.state.lastDailyAt || 0, this.timezone) !== day &&
      (distinct.length >= 2 ||
        hour >= 18 ||
        now - Math.min(...eligible.map(m => m.at)) >= 2 * HOUR);
    if (!this.state.outbox) {
      let wishOffer = null;
      if (!gardenSummary && !dailyDue) {
        if (
          this.active ||
          now - (this.state.sharingSince ?? now) < COOLDOWN ||
          (this.state.lastWishAt && dayAt(this.state.lastWishAt, this.timezone) >= day)
        )
          return;
        wishOffer = chooseWish(
          view,
          now,
          day,
          hour,
          this.state.sharingSince,
          wishDeadline(now, this.timezone),
          Number(local.slice(-2))
        );
        if (!wishOffer) return;
      }
      // The first ripe timestamp anchors a single batch even if more beds ripen.
      if (
        gardenSummary &&
        garden.every(e => e.kind === 'ripe') &&
        now - Math.min(...garden.map(e => e.at)) < 60_000
      )
        return;
      const used = this.state.usage.day === day ? this.state.usage.reports : 0;
      if (used >= this.state.settings.dailyReports) return;
      const daily = dailyDue ? distinct.slice(0, 2).sort((a, b) => a.at - b.at) : [];
      const dailyText = daily.map(m => dayAt(m.at, this.timezone) + ' ' + m.text).join('，');
      const ids = [...(gardenSummary ? garden.map(e => e.id) : []), ...daily.map(m => m.id)];
      const type = gardenSummary ? 'coo-home.garden' : 'coo-home.life';
      const facts = gardenSummary || dailyText;
      const key = wishOffer?.id ?? ids.slice().sort().join('|');
      await this.update(() => {
        if (
          !this.started ||
          !this.state.settings.desktopReports ||
          this.state.usage.reports >= this.state.settings.dailyReports
        )
          return;
        this.state.usage.reports++;
        this.state.outbox = {
          type,
          dailyText: dailyDue ? dailyText : '',
          id: 'home-report:' + createHash('sha256').update(key).digest('hex').slice(0, 24),
          eventIds: ids,
          at: now,
          wake: true,
          text: wishOffer
            ? '家园心愿'
            : (gardenSummary ? '家园菜园近况：' : '家园生活片段：') + facts,
          ...(wishOffer ? { wishOffer } : {}),
        };
        if (wishOffer) this.state.lastWishAt = now;
      });
    }
    const box = this.state.outbox;
    if (!box || !this.started || !this.state.settings.desktopReports) return;
    const existing = (
      await this.host.store?.range?.({ source: 'coo-home', senderKey: box.id, limit: 1 })
    )?.[0];
    // An expired, unsent batch says nothing about fresh events after a restart.
    // Let the next poll select and reserve those facts from the current save.
    if (
      !existing &&
      (box.at < since || (box.wishOffer && !box.carriedIds?.length && (gardenSummary || dailyDue)))
    ) {
      await this.update(() => {
        if (this.state.outbox?.id === box.id) this.state.outbox = null;
      });
      return;
    }
    if (!existing && (box.budgetDay ?? dayAt(box.at, this.timezone)) !== day) {
      const used = this.state.usage.day === day ? this.state.usage.reports : 0;
      if (used >= this.state.settings.dailyReports) return;
      await this.update(() => {
        if (
          this.state.outbox?.id !== box.id ||
          this.state.usage.reports >= this.state.settings.dailyReports
        )
          return;
        this.state.usage.reports++;
        this.state.outbox.budgetDay = day;
      });
      if (this.state.outbox?.budgetDay !== day) return;
    }
    let cursor = existing?.cursor;
    let deliveredIds = existing?.meta?.eventIds ?? box.eventIds;
    const isGarden = box.type !== 'coo-home.life';
    let offer = existing?.meta?.harvestOffer ?? null,
      wishOffer = savedWish(existing?.meta?.wishOffer ?? existing?.meta?.tvOffer);
    // Refresh crop facts on retries: a previously ripe crop may already be sold or harvested.
    const summary = isGarden ? gardenSummary : box.text;
    if (!existing && summary && this.started && this.state.settings.desktopReports) {
      // Keep only one home wake-up in a paused or gated Core queue.
      const previous = this.state.pendingCursor;
      let carriedIds = box.carriedIds ?? [];
      if (!box.carriedIds && Number.isSafeInteger(previous) && this.host.withdrawPending) {
        const prior = await this.host.store?.get?.(previous);
        if (validReportIds(prior?.meta?.eventIds) && (await this.host.withdrawPending(previous))) {
          carriedIds = prior.meta.eventIds;
          await this.update(() => {
            if (this.state.outbox?.id === box.id) this.state.outbox.carriedIds = clone(carriedIds);
          });
        }
      }
      if (!this.started || this.state.outbox?.id !== box.id || !this.state.settings.desktopReports)
        return;
      const freshIds = new Set([...box.eventIds, ...(isGarden ? garden.map(e => e.id) : [])]);
      const oldIds = new Set(carriedIds.filter(id => !freshIds.has(id)));
      const heldGarden = (view.garden?.events ?? []).filter(
        e => oldIds.has(e.id) && (e.kind === 'ripe' || e.at >= since)
      );
      const heldDaily = (view.moments ?? [])
        .filter(m => oldIds.has(m.id) && m.at >= since)
        .slice(-2);
      const eventIds = [
        ...new Set([...heldGarden.map(e => e.id), ...heldDaily.map(m => m.id), ...freshIds]),
      ].slice(-MAX_REPORT_IDS);
      const carry = [
        gardenText(heldGarden, plots),
        ...heldDaily.map(m => dayAt(m.at, this.timezone) + ' ' + m.text),
      ]
        .filter(Boolean)
        .join('，');
      offer = currentHarvestOffer(
        (view.garden?.events ?? []).filter(e => eventIds.includes(e.id)),
        plots
      );
      // Keep a queued factual story independent of an invitation's short lifetime.
      wishOffer =
        carry || offer || !this.state.settings.dailyReports
          ? null
          : activeWish(box.wishOffer, this.reportContext(), this.clock(), this.timezone);
      if (box.wishOffer && !offer && !wishOffer && !carry) {
        await this.update(() => {
          if (this.state.outbox?.id === box.id) this.state.outbox = null;
        });
        return;
      }
      const facts = box.wishOffer
        ? ''
        : isGarden
          ? '家园菜园近况：' + summary + (box.dailyText ? '。家园生活片段：' + box.dailyText : '')
          : summary;
      const story = [facts, carry].filter(Boolean).join('。此前还有：');
      const text = wishOffer
        ? wishMessage(wishOffer)
        : story +
          '。用第一人称自然说一两句，只聊自己的经历和感受。主人在屏幕外，只有你可以在家园行动，别邀请主人参加。' +
          (offer
            ? ' 可以问“我去把成熟的菜收了，好吗？” 主人明确答应后调用 coo_home 的 acceptHarvest，offerId 为 ' +
              offer.id +
              '。'
            : '');
      const published = await this.host.pushEvent(
        {
          type: box.type ?? 'coo-home.garden',
          source: 'coo-home',
          origin: 'external',
          ts: new Date(now).toISOString(),
          senderKey: box.id,
          text,
          meta: {
            eventIds,
            ...(offer ? { harvestOffer: offer } : {}),
            ...(wishOffer ? { wishOffer } : {}),
          },
        },
        { trigger: 'debounce' }
      );
      cursor = published?.cursor;
      deliveredIds = eventIds;
      if (
        !this.state.settings.desktopReports ||
        this.state.outbox?.id !== box.id ||
        (wishOffer &&
          (!this.state.settings.dailyReports ||
            !activeWish(wishOffer, this.reportContext(), this.clock(), this.timezone)))
      ) {
        if (Number.isSafeInteger(cursor)) await this.host.withdrawPending?.(cursor);
        if (this.state.outbox?.id === box.id)
          await this.update(() => {
            if (this.state.outbox?.id === box.id) this.state.outbox = null;
          });
        return;
      }
    }
    const archiveTime = Date.parse(existing?.ts);
    const deliveredAt = existing
      ? Math.min(now, Number.isFinite(archiveTime) ? archiveTime : box.at)
      : now;
    await this.update(() => {
      if (this.state.outbox?.id !== box.id) return;
      this.state.pendingCursor = Number.isSafeInteger(cursor) ? cursor : null;
      this.state.seen = [...new Set([...this.state.seen, ...deliveredIds])].slice(-256);
      this.state.wishOffer = savedWish(wishOffer);
      if (wishOffer) this.state.harvestOffer = null;
      else if (offer) this.state.harvestOffer = savedOffer(offer);
      if (!box.wishOffer && (!isGarden || box.dailyText)) {
        this.state.lastDailyAt = deliveredAt;
        this.state.lastTopics = (view.moments ?? [])
          .filter(m => (box.dailyText || box.text).includes(m.text))
          .slice(-2)
          .map(m => m.kind);
      }
      this.state.lastReportAt = deliveredAt;
      this.state.outbox = null;
    });
  }
  async stop() {
    this.started = false;
    this.cancel();
    this.ended = await settleWithin([...this.pending, ...(this.reporting ? [this.reporting] : [])]);
    await this.tail;
    await this.store.flush?.();
    return this.ended;
  }
}
