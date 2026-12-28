import { icon } from './ui-icons.js';
import { inventoryArt } from './backpack-panel.js';
import { SKILLS, STEPS, collections, skillLevel, favoriteSkill } from './journal.js';
import { paintPostcard } from '../../../scenes/amane-mart/src/gallery-postcard.js';

const tabs = { days: '日常', growth: '兴趣', collection: '图鉴', album: '明信片' };
const nouns = { gardening: '收获', cooking: '做菜', reading: '读书', painting: '绘画' };
const symbols = { gardening: 'leaf', cooking: 'bowl', reading: 'notebook', painting: 'brush' };
const art = collections.find(group => group.id === 'painting');
const formatDay = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});
function node(tag, text, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}
function button(text, key, value) {
  const b = node('button', text);
  b.type = 'button';
  b.dataset[key] = value;
  return b;
}
function noteTitle(parent, name, hint) {
  const heading = node('div', null, 'coo-note-title');
  heading.append(node('strong', name), node('span', hint));
  parent.append(heading);
}
function renderSkills(content, journal) {
  const favorite = favoriteSkill(journal);
  noteTitle(
    content,
    favorite ? '最近偏爱' + SKILLS[favorite] : '从喜欢的小事开始',
    '随日常慢慢熟练'
  );
  content.append(node('p', 'Coo 会记住你最近安排的活动，空闲时更常做喜欢的事。', 'coo-note-blurb'));
  const grid = node('div', null, 'coo-skill-grid');
  for (const [key, title] of Object.entries(SKILLS)) {
    const count = journal.skills[key],
      level = skillLevel(count),
      next = STEPS[level];
    const card = node('section');
    card.dataset.skill = key;
    const mark = node('i');
    mark.innerHTML = icon(symbols[key]);
    card.append(mark, node('strong', title), node('small', 'Lv. ' + level));
    const line = node('div', null, 'coo-note-track');
    for (let i = 1; i <= STEPS.length; i++)
      line.append(node('i', null, i <= level ? 'filled' : ''));
    const delta = level - 1;
    const effect = {
      gardening: delta ? '菜畦操作用时缩短 ' + delta * 5 + '%' : '熟练后，播种、浇水和采收更快',
      cooking: delta ? '做菜用时缩短 ' + delta * 5 + '%' : '熟练后，做饭和料理收成更快',
      reading: delta ? '每读一章额外恢复 ' + delta * 2 + ' 点舒适' : '熟练后，每读一章恢复更多舒适',
      painting:
        level === 5
          ? '四季画稿均已解锁'
          : '下幅新画 · ' + art.items.find(d => d.level === level + 1)?.title,
    }[key];
    card.append(
      line,
      node('p', effect),
      node(
        'span',
        nouns[key] + ' ' + count + ' 次　' + (next ? '再 ' + (next - count) + ' 次升级' : '已熟练')
      )
    );
    grid.append(card);
  }
  content.append(grid);
}
function renderCollections(content, journal) {
  for (const group of collections) {
    if (group === art) continue;
    const owned = group.items.filter(i => Object.hasOwn(journal.found, i.id)).length;
    noteTitle(content, group.name, owned + ' / ' + group.items.length);
    const grid = node('div', null, 'coo-found-grid');
    grid.dataset.collection = group.id;
    for (const item of group.items) {
      const first = journal.found[item.id],
        cell = node('div'),
        image = node('i');
      cell.dataset.found = String(!!first);
      image.innerHTML =
        group.id === 'book'
          ? icon('notebook')
          : group.id === 'recipe'
            ? icon('bowl')
            : inventoryArt(item);
      const time = first?.at != null ? formatDay.format(first.at) : null;
      cell.append(
        image,
        node('strong', item.label),
        node('small', first ? (time ?? '旧存档已记录') : '还没' + group.verb)
      );
      if (first)
        cell.title =
          (time ? '首次' + group.verb + '于 ' + time : '已在旧存档中记录') +
          ' · 共记录 ' +
          first.count +
          ' 次';
      grid.append(cell);
    }
    content.append(grid);
  }
}
function renderAlbum(content, life, pending) {
  const { journal } = life;
  const auto = button(journal.pinned ? '自动展示最新作品' : '当前展示最新作品', 'frame', 'latest');
  auto.disabled = pending || !journal.pinned;
  auto.className = 'coo-note-latest';
  noteTitle(
    content,
    '走廊相框',
    art.items.filter(item => journal.found[item.id]).length + ' / ' + art.items.length
  );
  const intro = node('div', null, 'coo-note-blurb');
  intro.append(node('span', '点一张画，把它挂在走廊。'), auto);
  content.append(intro);
  const grid = node('div', null, 'coo-print-grid');
  for (const item of art.items) {
    const isPinned = journal.pinned === item.id,
      isCurrent = (journal.pinned ?? life.postcard?.id) === item.id;
    const got = journal.found[item.id],
      canvas = node('canvas'),
      pick = button(null, 'frame', item.id);
    paintPostcard(canvas, item.id);
    pick.disabled = pending || isPinned || !got;
    pick.dataset.earned = String(!!got);
    pick.setAttribute('aria-pressed', String(isCurrent));
    const caption = !got
      ? item.level > skillLevel(journal.skills.painting)
        ? '绘画 Lv. ' + item.level + ' 解锁'
        : '去书桌画画'
      : isPinned
        ? '已固定'
        : isCurrent
          ? '正在展示'
          : '挂上这张';
    pick.append(canvas, node('strong', item.title), node('small', caption));
    grid.append(pick);
  }
  content.append(grid);
}

export function createNotebook({ root, ctx, signal, beforeOpen, onState, feedback }) {
  const toggle = button(null, 'testid', 'home-notebook');
  toggle.className = 'coo-tool-button';
  toggle.title = '生活手账';
  toggle.setAttribute('aria-label', toggle.title);
  toggle.innerHTML = icon('notebook') + '<span>手账</span>';
  toggle.setAttribute('aria-expanded', 'false');
  root.querySelector('[data-testid=home-backpack]').before(toggle);
  const dialog = node('dialog', null, 'coo-notebook');
  dialog.dataset.testid = 'home-notebook-dialog';
  dialog.setAttribute('aria-label', '生活手账');
  dialog.innerHTML =
    '<header><h2>' +
    icon('notebook') +
    '生活手账</h2><button type="button" class="coo-round-close" aria-label="关闭手账">' +
    icon('close') +
    '</button></header>' +
    '<nav aria-label="手账页面"></nav><section class="coo-notes-body"></section>';
  const content = dialog.querySelector('section'),
    nav = dialog.querySelector('nav');
  for (const [key, title] of Object.entries(tabs)) nav.append(button(title, 'sheet', key));
  const errorBox = node('div', null, 'coo-frame-error');
  errorBox.hidden = true;
  errorBox.setAttribute('role', 'alert');
  dialog.append(errorBox);
  root.append(dialog);
  let life = null,
    tab = 'days',
    period = 'today',
    request = 0,
    stamp = null,
    busy = false;
  async function showDay() {
    const id = ++request;
    const title = node('div', null, 'coo-note-title'),
      date = node('strong'),
      days = node('div', null, 'coo-date-row');
    for (const [key, name] of [
      ['yesterday', '昨天'],
      ['today', '今天'],
    ]) {
      const day = button(name, 'day', key);
      day.setAttribute('aria-pressed', String(key === period));
      days.append(day);
    }
    title.append(date, days);
    const timeline = node('ol', null, 'coo-diary');
    timeline.setAttribute('aria-live', 'polite');
    content.replaceChildren(title, timeline);
    try {
      const { entries, day } = await ctx.invoke('todayJournal', [period]);
      if (id !== request || signal.aborted || !dialog.open) return;
      date.textContent = day;
      if (!entries.length)
        timeline.append(
          node('li', period === 'today' ? '今天还没记下生活片段。' : '昨天没有留下记录。')
        );
      for (const entry of entries) {
        const row = node('li');
        row.append(node('time', entry.time), node('span', entry.text));
        timeline.append(row);
      }
    } catch {
      if (id === request && !signal.aborted) date.textContent = '暂时无法读取记录';
    }
  }
  function render(reset = false) {
    if (!dialog.open || !life?.journal) return;
    const key =
      tab === 'days'
        ? JSON.stringify([
            period,
            life.moments?.at(-1),
            life.transactions?.at(-1),
            life.garden?.events?.at(-1),
            new Date(life.now).toDateString(),
          ])
        : JSON.stringify([life.journal, busy]);
    if (!reset && stamp === key) return;
    stamp = key;
    request++;
    if (reset || busy) errorBox.hidden = true;
    for (const btn of nav.children)
      btn.setAttribute('aria-pressed', String(tab === btn.dataset.sheet));
    const scroll = reset ? 0 : content.scrollTop;
    content.replaceChildren();
    if (tab === 'days') void showDay();
    if (tab === 'growth') renderSkills(content, life.journal);
    if (tab === 'collection') renderCollections(content, life.journal);
    if (tab === 'album') renderAlbum(content, life, busy);
    content.scrollTop = scroll;
  }
  function show(key = 'days') {
    if (!life?.journal) return;
    beforeOpen();
    tab = key;
    period = 'today';
    toggle.setAttribute('aria-expanded', 'true');
    if (!dialog.open) dialog.showModal();
    render(true);
  }
  function close() {
    if (dialog.open) dialog.close();
  }
  toggle.addEventListener('click', () => show(), { signal });
  dialog.querySelector('.coo-round-close').addEventListener('click', close, { signal });
  dialog.addEventListener(
    'close',
    () => {
      request++;
      toggle.setAttribute('aria-expanded', 'false');
    },
    { signal }
  );
  nav.addEventListener(
    'click',
    event => {
      const next = event.target.closest('button')?.dataset.sheet;
      if (next && tab !== next) {
        tab = next;
        render(true);
      }
    },
    { signal }
  );
  content.addEventListener(
    'click',
    async event => {
      const target = event.target.closest('button');
      if (!target || target.disabled) return;
      if (target.dataset.day) {
        period = target.dataset.day;
        render(true);
        return;
      }
      if (!target.dataset.frame || busy) return;
      const key = target.dataset.frame;
      busy = true;
      render();
      try {
        const state = await ctx.invoke('framePostcard', [key === 'latest' ? null : key]);
        if (signal.aborted) return;
        onState(state);
      } catch {
        if (!signal.aborted) {
          const message = '明信片未能挂上，请稍后再试。';
          if (dialog.open) {
            errorBox.textContent = message;
            errorBox.hidden = false;
          } else feedback(message);
        }
      } finally {
        busy = false;
        if (!signal.aborted) render();
      }
    },
    { signal }
  );
  return {
    show,
    close,
    receive(value) {
      life = value;
      render();
    },
    dispose() {
      close();
      dialog.remove();
      toggle.remove();
    },
  };
}
