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
  const rows = events.filter(event => event.kind === 'ripe' && ripePlot(event, plots));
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
    typeof value.id !== 'string' ||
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
    return null;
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
  pendingCursor: null,
  sharingSince: time,
  harvestOffer: null,
  wishOffer: null,
  lastWishAt: 0,
  lastDailyAt: 0,
  lastTopics: [],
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
    !Number.isFinite(raw.lastReportAt)
  )
    throw Error('Invalid home AI save');
  const settings = validateSettings(raw.settings);
  const seen = Array.isArray(raw.seen)
    ? raw.seen.filter(id => typeof id === 'string' && id.length <= 120)
    : [];
  return {
    harvestOffer: savedOffer(raw.harvestOffer),
    wishOffer: restoreWish(raw.wishOffer ?? raw.tvOffer),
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
    seen: [...new Set(seen)].slice(-256),
  };
}

function ripePlot(event, plots) {
  return plots.some(
    plot =>
      plot.id === event.plotId &&
      plot.stage === 'ripe' &&
      plot.cropId === event.cropId &&
      plot.cycle === event.cycle
  );
}

function selectGardenTopic(view, state, now, since) {
  const plots = view.garden?.plots ?? [];
  const events = (view.garden?.events ?? []).filter(
    event =>
      event.at >= state.sharingSince &&
      !state.seen.includes(event.id) &&
      (event.at >= since || (event.kind === 'ripe' && ripePlot(event, plots)))
  );
  const gardenSummary = gardenText(events, plots);
  if (!gardenSummary) return null;
  // Keep the first ripe timestamp as the anchor while adjacent beds ripen.
  if (
    events.every(event => event.kind === 'ripe') &&
    now - Math.min(...events.map(event => event.at)) < 60_000
  )
    return { batching: true };
  return { events, gardenSummary, harvestOffer: currentHarvestOffer(events, plots) };
}

const highlights = new Set(['book', 'recipe', 'teahouse']);
function selectDailyTopic(view, state, now, since, day, hour, timezone) {
  if (dayAt(state.lastDailyAt || 0, timezone) === day) return [];
  const eligible = (view.moments ?? []).filter(moment => {
    if (moment.at < since || moment.at <= state.lastDailyAt || state.seen.includes(moment.id))
      return false;
    if (hour >= 18) return true;
    if (dayAt(moment.at, timezone) !== day) return false;
    return (
      highlights.has(moment.kind) ||
      (!moment.routine && moment.source !== 'autonomous' && !eveningTopics.has(moment.kind))
    );
  });
  const score = moment =>
    (moment.source === 'manual' ? 3 : 0) +
    (highlights.has(moment.kind) ? 3 : 0) -
    (state.lastTopics.includes(moment.kind) ? 4 : 0) -
    (eveningTopics.has(moment.kind) ? 2 : 0);
  const selected = [];
  for (const moment of eligible.sort((a, b) => score(b) - score(a) || b.at - a.at)) {
    if (!selected.some(other => other.kind === moment.kind)) selected.push(moment);
    if (selected.length === 2) break;
  }
  if (hour < 18 && selected.length < 2 && !eligible.some(moment => now - moment.at >= 2 * HOUR))
    return [];
  return selected.sort((a, b) => a.at - b.at);
}

function selectWishTopic(view, state, now, day, hour, minute, timezone) {
  if (
    now - state.sharingSince < COOLDOWN ||
    (state.lastWishAt && dayAt(state.lastWishAt, timezone) >= day)
  )
    return null;
  return chooseWish(view, now, day, hour, state.sharingSince, wishDeadline(now, timezone), minute);
}

function includePrevious(topics, previous, view, state, now, since) {
  if (!previous.length) return topics;
  // A successful withdrawal means the previous facts went unspoken.
  const seen = state.seen.filter(id => !previous.includes(id));
  const garden = selectGardenTopic(view, { ...state, seen }, now, since);
  const held = (view.moments ?? []).filter(m => previous.includes(m.id) && m.at >= since);
  const moments = [...held.slice(-2), ...topics.moments].sort((a, b) => a.at - b.at);
  return { ...topics, garden, moments };
}

function reportEvent({ garden, moments, wish, dailyTopics }, now, timezone) {
  const eventIds = [...(garden?.events ?? []), ...moments].map(event => event.id);
  // Never replace queued facts with a short-lived question. Remember the
  // skipped daily wish so it cannot keep displacing them on every cooldown.
  const wishOffer = eventIds.length ? null : wish;
  if (wish && !wishOffer) eventIds.push(wish.id);
  const key = wishOffer?.id ?? [...eventIds].sort().join('|');
  const meta = { eventIds };
  if (dailyTopics.length) meta.dailyTopics = dailyTopics;
  const facts = [];
  if (garden) facts.push('家园菜园近况：' + garden.gardenSummary);
  if (moments.length) {
    facts.push(
      '家园生活片段：' + moments.map(m => dayAt(m.at, timezone) + ' ' + m.text).join('，')
    );
  }
  let text =
    facts.join('。') +
    '。用第一人称自然说一两句，只聊自己的经历和感受。主人在屏幕外，只有你可以在家园行动，别邀请主人参加。';
  if (garden?.harvestOffer) {
    meta.harvestOffer = garden.harvestOffer;
    text +=
      ' 可以问“我去把成熟的菜收了，好吗？” 主人明确答应后调用 coo_home_offer，decision: "accept_harvest"，offerId 为 ' +
      garden.harvestOffer.id +
      '。';
  }
  if (wishOffer) {
    meta.wishOffer = wishOffer;
    text = wishMessage(wishOffer);
  }
  return {
    type: garden ? 'coo-home.garden' : 'coo-home.life',
    source: 'coo-home',
    origin: 'external',
    ts: new Date(now).toISOString(),
    senderKey: 'home-report:' + createHash('sha256').update(key).digest('hex').slice(0, 24),
    text,
    meta,
  };
}

function restoreWish(value) {
  try {
    return savedWish(value);
  } catch {
    return null;
  }
}

function recordReport(state, event, timezone) {
  const { meta, cursor } = event;
  const at = Date.parse(event.ts);
  if (
    !Number.isFinite(at) ||
    at <= state.lastReportAt ||
    at < state.sharingSince ||
    !validReportIds(meta?.eventIds)
  )
    return;
  if (state.usage.day === dayAt(at, timezone)) state.usage.reports++;
  state.pendingCursor = Number.isSafeInteger(cursor) ? cursor : null;
  state.seen = [...new Set([...state.seen, ...meta.eventIds])].slice(-256);
  state.wishOffer = restoreWish(meta.wishOffer ?? meta.tvOffer);
  if (state.wishOffer) {
    state.lastWishAt = at;
    state.harvestOffer = null;
  } else if (meta.harvestOffer) {
    state.harvestOffer = savedOffer(meta.harvestOffer);
  }
  if (
    Array.isArray(meta.dailyTopics) &&
    meta.dailyTopics.length &&
    meta.dailyTopics.every(kind => typeof kind === 'string' && kind.length < 40)
  ) {
    state.lastDailyAt = at;
    state.lastTopics = meta.dailyTopics.slice(-2);
  }
  state.lastReportAt = at;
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
        this.state.seen = events.map(event => event.id);
      } else if (this.state.settings.desktopReports && this.host.store?.range) {
        // A push can reach Core just before the single local save fails.
        this.day();
        const latest = await this.latestReport();
        if (latest) recordReport(this.state, latest, this.timezone);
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
  async latestReport() {
    try {
      const [event] = await this.host.store.range({
        source: 'coo-home',
        limit: 1,
      });
      if (event?.source === 'coo-home' && /^home-report:[a-f0-9]{24}$/.test(event.senderKey))
        return event;
    } catch {
      // The host can be offline at startup. Check by senderKey again before publishing.
    }
    return null;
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
      (this.state.settings.desktopReports || Number.isSafeInteger(this.state.pendingCursor))
    ) {
      this.report().catch(() => {});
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
          '你是独立家园中的角色。按自己的兴趣和当前生活状态选择一项轻量活动，主人在屏幕外，只有你在家园里行动，用 coo_home_inspect 查看目录和状态，只用 coo_home_act 安排一次 command 或 walk，不访问桌面、文件或外部世界，不重复安排已经接受的任务。用户的手动操作永远优先。\n家园环境说明：\n' +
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
  report() {
    if (!this.reporting) {
      this.reporting = this.deliverReport().finally(() => {
        this.reporting = null;
      });
    }
    return this.reporting;
  }
  async withdrawPrevious() {
    const cursor = this.state.pendingCursor;
    if (!Number.isSafeInteger(cursor) || !this.host.withdrawPending) return [];
    const prior = await this.host.store?.get?.(cursor);
    if (!(await this.host.withdrawPending(cursor))) return [];
    return validReportIds(prior?.meta?.eventIds) ? prior.meta.eventIds : [];
  }
  async deliverReport() {
    if (!this.started || !this.available) return;
    if (!this.state.settings.desktopReports) return this.withdrawDisabledReport();
    const now = this.clock();
    const view = this.reportContext();
    await this.retireWish(view, now);
    const state = this.state;
    const local = localClock(this.timezone).format(now);
    const day = local.slice(0, 10);
    const hour = localHour(local);
    const used = state.usage.day < day ? 0 : state.usage.reports;
    if (
      !this.host.pushEvent ||
      hour < 8 ||
      hour >= 22 ||
      now - state.lastReportAt < COOLDOWN ||
      used >= state.settings.dailyReports
    )
      return;

    const since = Math.max(state.sharingSince, now - HISTORY);
    const garden = selectGardenTopic(view, state, now, since);
    if (garden?.batching) return;
    const daily = selectDailyTopic(view, state, now, since, day, hour, this.timezone);
    let wish = null;
    if (!garden && !daily.length) {
      if (this.active) return;
      wish = selectWishTopic(view, state, now, day, hour, Number(local.slice(-2)), this.timezone);
      if (!wish || state.seen.includes(wish.id)) return;
    }

    const topics = { garden, moments: daily, wish, dailyTopics: daily.map(m => m.kind) };
    const previous = await this.withdrawPrevious();
    const combined = includePrevious(topics, previous, view, state, now, since);
    const event = reportEvent(combined, now, this.timezone);
    const published = await this.publishReport(event, previous, combined.moments);
    if (!published) return;
    const offer = restoreWish(published.meta?.wishOffer);
    if (
      !this.state.settings.desktopReports ||
      (offer &&
        (!this.state.settings.dailyReports ||
          !activeWish(offer, this.reportContext(), this.clock(), this.timezone)))
    ) {
      if (Number.isSafeInteger(published.cursor))
        await this.host.withdrawPending?.(published.cursor);
      return;
    }
    await this.update(() => recordReport(this.state, published, this.timezone));
  }
  async publishReport(event, previous, moments) {
    try {
      const [existing] =
        (await this.host.store?.range?.({
          source: event.source,
          senderKey: event.senderKey,
          limit: 1,
        })) ?? [];
      if (existing?.senderKey === event.senderKey) return existing;
      if (!this.started || !this.state.settings.desktopReports) return null;
      const result = await this.host.pushEvent(event, { trigger: 'debounce' });
      return { ...event, cursor: result?.cursor };
    } catch (error) {
      // On disconnect make withdrawn facts eligible for selection after restart.
      if (previous.length) {
        await this.update(() => {
          this.state.pendingCursor = null;
          this.state.seen = this.state.seen.filter(id => !previous.includes(id));
          if (moments.some(m => previous.includes(m.id))) this.state.lastDailyAt = 0;
        });
      }
      throw error;
    }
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
