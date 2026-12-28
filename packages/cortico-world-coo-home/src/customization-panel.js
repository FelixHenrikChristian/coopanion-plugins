import { icon } from './ui-icons.js';
import { DECOR, decorStyle, ownsStyle } from './decor.js';
import { ATMOSPHERE, atmosphereOptions } from '../data/season-clock.js';

// The preview is a transient paint override. Only the confirmation button
// submits a purchase. A fresh household snapshot can never erase a preview.
const swatches = {
  'bedroom.bed': ['#da9273', '#385474', '#ad4b3f'],
  'bedroom.wardrobe': ['#ac7854', '#663c31', '#e5c799'],
  'living.sofa': ['#dca568', '#62816b', '#c45936'],
  'living.rug': ['#dfcc91', '#507164', '#d99f90'],
  'living.coffeeTable': ['#40576a', '#963c41', '#787e53'],
  'dining.dining': ['#bc926c', '#9a5438', '#e3c493'],
  'study.desk': ['#c79871', '#915539', '#494245'],
};
const money = n => n.toLocaleString('zh-CN') + ' 金币';
const labels = { season: '季节', weather: '天气', holiday: '节日' };
export function createCustomizationPanel({
  root,
  scene,
  ctx,
  signal,
  feedback,
  onState,
  beforeOpen,
}) {
  const weatherButton = document.createElement('button');
  weatherButton.className = 'coo-tool-button';
  weatherButton.type = 'button';
  weatherButton.dataset.testid = 'home-weather';
  weatherButton.title = '季节、天气与节日';
  weatherButton.setAttribute('aria-label', weatherButton.title);
  weatherButton.setAttribute('aria-expanded', 'false');
  weatherButton.innerHTML = icon('moon') + '<span>天气</span>';
  root.querySelector('[data-testid=home-follow]').before(weatherButton);
  const pane = document.createElement('aside');
  pane.className = 'coo-choice-pane';
  pane.hidden = true;
  pane.innerHTML =
    '<header><div><small></small><h2></h2></div><button class="coo-round-close" type="button" data-testid="home-choice-close" aria-label="关闭">' +
    icon('close') +
    '</button></header>' +
    '<div class="coo-choice-list"></div><p role="status"></p><button type="button" data-testid="home-choice-apply" class="coo-choice-apply"></button>';
  root.append(pane);
  const list = pane.querySelector('.coo-choice-list'),
    closeButton = pane.querySelector('.coo-round-close');
  const ok = pane.querySelector('.coo-choice-apply'),
    hint = pane.querySelector('[role=status]');
  let life = null,
    entry = null,
    styleId = null,
    options = null,
    appliedWeather = '',
    lastBadge = '',
    saving = false,
    saveError = '';
  function renderScene() {
    if (!life) return;
    const equipped = life.decor?.equipped ?? {};
    scene.setFurnitureStyles(entry ? { ...equipped, [entry.id]: styleId } : equipped);
    const choice = options ?? life.atmosphere ?? {},
      key = JSON.stringify(choice);
    if (key !== appliedWeather) {
      scene.setAtmosphere(choice);
      appliedWeather = key;
    }
    const current = scene.getAtmosphere();
    const badge =
      ATMOSPHERE.season[current.season].slice(0, 1) + ' · ' + ATMOSPHERE.weather[current.weather];
    if (lastBadge !== badge) {
      lastBadge = badge;
      weatherButton.innerHTML =
        icon({ snow: 'snow', rain: 'drop', clear: 'moon' }[current.weather]) +
        '<span>' +
        badge +
        '</span>';
      weatherButton.title = badge + '　调整季节、天气与节日';
    }
  }
  function renderDecor() {
    const { id } = entry,
      style = decorStyle(id, styleId),
      owned = ownsStyle(life.decor, id, styleId);
    const current = life.decor?.equipped?.[id] ?? 'default',
      available = life.wallet.available;
    for (const button of list.querySelectorAll('button')) {
      const key = button.dataset.styleId;
      button.disabled = saving;
      button.setAttribute('aria-pressed', String(styleId === key));
      button.querySelector('small').textContent =
        current === key
          ? '使用中'
          : ownsStyle(life.decor, id, key)
            ? '已拥有'
            : money(decorStyle(id, key).price);
    }
    pane.querySelector('header small').textContent = '可用 ' + money(available);
    const insufficient = !owned && available < style.price;
    hint.textContent = insufficient
      ? '还差 ' + money(style.price - available) + '，可以继续预览。'
      : styleId === current
        ? '点选款式，在房间里看看效果。'
        : '仅预览，关闭后恢复原样。';
    ok.disabled = saving || styleId === current || insufficient;
    ok.textContent = saving
      ? '正在保存…'
      : styleId === current
        ? '正在使用'
        : owned
          ? '换上这款'
          : '购买并换上 · ' + money(style.price);
  }
  function renderWeather() {
    const active = scene.getAtmosphere();
    pane.querySelector('header small').textContent = [
      ATMOSPHERE.season[active.season],
      ATMOSPHERE.weather[active.weather],
      ...(active.holiday === 'none' ? [] : [ATMOSPHERE.holiday[active.holiday]]),
    ].join('　');
    for (const btn of list.querySelectorAll('button')) {
      btn.setAttribute('aria-pressed', String(options[btn.dataset.field] === btn.dataset.value));
      btn.disabled = saving;
    }
    const baseline = atmosphereOptions(life.atmosphere);
    const changed = Object.keys(labels).some(k => options[k] !== baseline[k]);
    hint.textContent = '按本地日期过节。自动天气每 6 小时更新，不读取定位。';
    ok.disabled = saving || !changed;
    ok.textContent = saving ? '正在保存…' : changed ? '应用到家园' : '已应用';
  }
  function refresh() {
    renderScene();
    if (entry) renderDecor();
    else if (options) renderWeather();
    if (saveError) hint.textContent = saveError;
    hint.classList.toggle('coo-choice-error', !!saveError);
  }
  function reportError(message) {
    if (pane.hidden) feedback(message);
    else saveError = message;
  }
  function close() {
    if (pane.hidden) return false;
    root.classList.remove('coo-previewing');
    pane.hidden = true;
    saveError = '';
    entry = null;
    options = null;
    styleId = null;
    weatherButton.setAttribute('aria-expanded', 'false');
    renderScene();
    return true;
  }
  function show(title, side) {
    beforeOpen();
    root.classList.add('coo-previewing');
    pane.hidden = false;
    pane.dataset.align = side;
    pane.dataset.testid = entry ? 'home-decor-panel' : 'home-weather-panel';
    pane.setAttribute('aria-label', title);
    pane.querySelector('h2').textContent = title;
    list.replaceChildren();
    list.className = 'coo-choice-list ' + (entry ? 'coo-swatch-list' : 'coo-calendar-list');
  }
  function displayDecor(item) {
    if (!life || saving || !Object.hasOwn(DECOR, item.id)) return;
    close();
    entry = item;
    styleId = life.decor?.equipped?.[item.id] ?? 'default';
    const point = scene.project(scene.getItem(item.id).anchor);
    show(item.label + ' · 更换款式', point?.x > root.clientWidth * 0.54 ? 'left' : 'right');
    DECOR[item.id].forEach(({ id, label }, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.styleId = id;
      btn.innerHTML = '<i aria-hidden="true"></i><strong></strong><small></small>';
      btn.querySelector('i').style.backgroundColor = swatches[item.id][i];
      btn.querySelector('strong').textContent = label;
      list.append(btn);
    });
    refresh();
  }
  function displayWeather() {
    if (!life || saving) return;
    if (options) {
      close();
      return;
    }
    close();
    options = atmosphereOptions(life.atmosphere);
    show('街区气候', 'right');
    weatherButton.setAttribute('aria-expanded', 'true');
    for (const [key, choices] of Object.entries(ATMOSPHERE)) {
      const row = document.createElement('fieldset'),
        title = document.createElement('legend');
      title.textContent = labels[key];
      row.append(title);
      for (const [value, name] of Object.entries(choices)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.field = key;
        btn.dataset.value = value;
        btn.textContent = name;
        row.append(btn);
      }
      list.append(row);
    }
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = '恢复全部自动';
    reset.className = 'coo-calendar-reset';
    list.append(reset);
    refresh();
  }
  list.addEventListener(
    'click',
    event => {
      const button = event.target.closest('button');
      if (!button || saving) return;
      saveError = '';
      if (entry) styleId = button.dataset.styleId;
      else if (button.dataset.field) options[button.dataset.field] = button.dataset.value;
      else options = atmosphereOptions();
      refresh();
    },
    { signal }
  );
  ok.addEventListener(
    'click',
    async () => {
      if (saving || ok.disabled || pane.hidden) return;
      const itemId = entry?.id,
        selection = itemId ? decorStyle(itemId, styleId) : null;
      const args = itemId
        ? { itemId, styleId, purchase: !ownsStyle(life.decor, itemId, styleId) }
        : { ...options };
      saveError = '';
      saving = true;
      refresh();
      try {
        const state = await ctx.invoke(itemId ? 'setDecor' : 'setAtmosphere', [args]);
        if (signal.aborted) return;
        if (!state?.life) throw Error('Missing customization result.');
        onState(state);
        if (state.decorError) {
          reportError(state.decorError);
          return;
        }
        close();
        feedback(
          selection
            ? '已换上「' +
                selection.label +
                '」' +
                (args.purchase ? '，花费 ' + money(selection.price) : '')
            : '已保存季节、天气和节日。'
        );
      } catch {
        if (!signal.aborted) reportError('暂时没能确认保存结果，请稍后再试。');
      } finally {
        saving = false;
        if (!signal.aborted) refresh();
      }
    },
    { signal }
  );
  closeButton.addEventListener('click', close, { signal });
  weatherButton.addEventListener('click', displayWeather, { signal });
  root.addEventListener(
    'keydown',
    event => {
      if (event.key === 'Escape' && close()) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    { signal, capture: true }
  );
  return {
    displayDecor,
    close,
    get open() {
      return !pane.hidden;
    },
    receive(value) {
      life = value;
      refresh();
    },
    dispose() {
      weatherButton.remove();
      pane.remove();
    },
  };
}
