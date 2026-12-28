const previews = Object.freeze({});
const el = (tag, props) => Object.assign(document.createElement(tag), props);

export function mountLulu(ctx) {
  const { signal } = ctx;
  const panel = el('div', { className: 'lulu-panel' });
  const title = el('h2', { textContent: '噜噜的衣橱' });
  const intro = el('p', {
    textContent: '给噜噜换装、摘戴小鸟包包；也可导出配置，在装扮工作室的独立衣橱中操作。',
  });
  const status = el('p', { role: 'status', textContent: '正在连接桌宠…' });
  const row = el('div', { className: 'lulu-actions' });
  const choices = el('div', { className: 'lulu-choices' });
  let installed = false;
  let busy = false;

  function button(label, action) {
    const node = el('button');
    node.append(el('span', { textContent: label }));
    node.addEventListener('click', () => run(action), { signal });
    return node;
  }

  async function run(action) {
    if (busy) return;
    busy = true;
    for (const node of panel.querySelectorAll('button')) node.disabled = true;
    try {
      await action();
    } catch (error) {
      if (!signal.aborted) status.textContent = error.message;
    } finally {
      busy = false;
      install.disabled = installed;
      refresh.disabled = false;
      profile.disabled = false;
      for (const node of choices.children) node.disabled = !installed;
    }
  }

  async function load() {
    const { installed: ready, error, current, schemes } = await ctx.invoke('state');
    if (signal.aborted) return;
    installed = ready;
    const hint = installed ? '噜噜已安装，选择一件装扮吧。' : '先安装角色包，再选择装扮。';
    status.textContent = error ?? hint;
    choices.replaceChildren();
    for (const [id, label] of Object.entries(schemes)) {
      const choice = button(label, async () => {
        await ctx.invoke('choose', [id]);
        await load();
        if (!signal.aborted) status.textContent = '已换上：' + label;
      });
      if (Object.hasOwn(previews, id)) {
        choice.prepend(el('img', { src: previews[id], alt: '', decoding: 'async' }));
      }
      const selected = current?.figure === 'lulu-capybara' && current.scheme === id;
      choice.setAttribute('aria-pressed', String(selected));
      choices.append(choice);
    }
  }

  const install = button('安装噜噜角色包', async () => {
    status.textContent = '正在下载并校验角色包…';
    await ctx.invoke('install');
    await load();
  });
  const refresh = button('刷新', load);
  const profile = button('导出装扮工作室配置', async () => {
    const data = await ctx.invoke('profile');
    if (signal.aborted) return;
    const json = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const href = URL.createObjectURL(json);
    el('a', { download: 'lulu-wardrobe.profile.json', href }).click();
    URL.revokeObjectURL(href);
    status.textContent = '在装扮工作室的“导入配置”中选择刚下载的文件。';
  });
  row.append(install, refresh);
  panel.append(title, intro, row, status, choices, profile);
  ctx.root.replaceChildren(panel);
  void run(load);
  return { dispose: () => panel.remove() };
}

export default { panels: { lulu: { mount: mountLulu } } };
