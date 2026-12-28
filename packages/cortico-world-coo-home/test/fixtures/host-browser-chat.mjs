import assert from 'node:assert/strict';

export async function verifyHostBrowserChat({
  page,
  provider,
  invoke,
  openPanel,
  until,
  homePrompt,
  prefix,
}) {
  const root = page.getByTestId('coo-home-root');
  await root.getByTestId('home-chat-toggle').click();
  assert.equal(
    await page.evaluate(() => window.__neutralAudio.started),
    0,
    'Opening a page replayed saved chat audio'
  );
  const input = root.getByTestId('home-chat-input'),
    send = root.getByTestId('home-chat-send');
  const reply = '<b>中性回复</b>：已经接受的活动仍需实际完成。';
  await provider.plan({ id: 'browser-chat', steps: [{ text: reply, chunkMs: 600 }] });
  const beforeTyping = (await invoke('chatHistory')).chat.messages.length;
  await input.fill('中性浏览器测试');
  await input.press('Shift+Enter');
  await input.press('End');
  await input.type('请说明家园状态。');
  assert.match(await input.inputValue(), /\n/, 'Shift+Enter must add a newline');
  const composing = await input.evaluate(element => {
    element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '中' }));
    const current = new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    });
    element.dispatchEvent(current);
    element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '中' }));
    const legacy = new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      keyCode: 229,
      bubbles: true,
      cancelable: true,
    });
    element.dispatchEvent(legacy);
    return { currentPrevented: current.defaultPrevented, legacyPrevented: legacy.defaultPrevented };
  });
  assert.deepEqual(composing, { currentPrevented: false, legacyPrevented: false });
  await page.waitForTimeout(150);
  assert.equal(
    (await invoke('chatHistory')).chat.messages.length,
    beforeTyping,
    'Newlines or IME composition sent a message'
  );
  await input.press('Enter');
  await root.getByTestId('home-chat-partial').waitFor({ state: 'visible' });
  assert.equal(await send.isDisabled(), true);
  assert.equal(await root.getByTestId('home-chat-cancel').isVisible(), true);
  await until(
    async () => (await invoke('status')).chat.job?.status === 'done',
    'browser home response completed'
  );
  await root.getByTestId('home-chat-log').getByText(reply, { exact: true }).waitFor();
  assert.equal(
    await root.getByTestId('home-chat-log').locator('b,img,script').count(),
    0,
    'Model text was interpreted as HTML'
  );
  await until(
    async () => await page.evaluate(() => window.__neutralAudio.started > 0),
    'neutral selected-pack audio rendered'
  );
  assert.equal(await page.evaluate(() => window.__neutralAudio.contexts.length), 1);
  await provider.plan({
    id: 'browser-chat-hidden',
    steps: [{ text: '中性后台手动回复，只保存，不补播。', delayMs: 400 }],
  });
  await input.fill('中性后台手动回复测试');
  await send.click();
  await root.evaluate(element => {
    element.style.display = 'none';
  });
  await until(
    async () => await page.evaluate(() => window.__neutralAudio.active.size === 0),
    'hidden page stops current sound'
  );
  const silent = await page.evaluate(() => window.__neutralAudio.started);
  await until(
    async () => (await invoke('status')).chat.job?.status === 'done',
    'explicit manual request finishes while hidden'
  );
  assert.equal(
    await page.evaluate(() => window.__neutralAudio.started),
    silent,
    'A hidden manual reply played audio'
  );
  await root.evaluate(element => {
    element.style.display = '';
  });
  await page.waitForTimeout(250);
  assert.equal(
    await page.evaluate(() => window.__neutralAudio.started),
    silent,
    'Returning to the page replayed hidden speech'
  );
  await page.reload({ waitUntil: 'load' });
  await page.getByText('coo家园', { exact: true }).first().click();
  await root.waitFor();
  await root.getByTestId('home-chat-toggle').click();
  await root
    .getByTestId('home-chat-log')
    .getByText('中性后台手动回复，只保存，不补播。', { exact: true })
    .waitFor();
  await page.waitForTimeout(250);
  assert.equal(
    await page.evaluate(() => window.__neutralAudio.started),
    0,
    'Remount replayed saved speech'
  );
  await provider.plan({
    id: 'browser-chat-cancel',
    steps: [{ text: 'This cancelled browser reply must not appear.', delayMs: 10000 }],
  });
  await input.fill('中性慢回复测试');
  await send.click();
  await root.getByTestId('home-chat-cancel').waitFor({ state: 'visible' });
  await root.getByTestId('home-chat-cancel').click();
  await until(
    async () => (await invoke('status')).chat.job?.status === 'cancelled',
    'browser cancellation'
  );
  assert.ok(!(await root.getByTestId('home-chat-log').innerText()).includes('must not appear'));
  assert.equal(
    await root.getByTestId('home-brain-settings').count(),
    0,
    'Configuration remained in the chat drawer'
  );
  const beforePages = await invoke('status');
  const audioContexts = await page.evaluate(() => window.__neutralAudio.contexts.length);
  await openPanel('settings');
  const settings = page.locator('.configview'),
    field = title =>
      settings
        .locator('.configrow')
        .filter({ has: page.getByText(title, { exact: true }) })
        .locator('input');
  await settings.getByRole('checkbox', { name: 'AI 自主计划', exact: true }).uncheck();
  await field('计划间隔').fill('15');
  await field('每日家园自主请求上限').fill('3');
  await field('每日主动汇报上限').fill('1');
  await until(
    async () => (await invoke('status')).brain.settings.dailyCalls === 3,
    'brain UI settings saved'
  );
  await settings.getByRole('checkbox', { name: '自主生活', exact: true }).uncheck();
  await until(async () => !(await invoke('status')).life.autonomy, 'native life settings saved');
  assert.equal(await page.getByTestId('coo-home-root').count(), 0);
  assert.equal(
    await settings.locator('canvas,iframe').count(),
    0,
    'Settings mounted rendering resources'
  );
  await until(
    async () => await page.evaluate(() => window.__neutralAudio.active.size === 0),
    'leaving home releases active audio'
  );
  assert.equal(
    await page.evaluate(() => window.__neutralAudio.contexts.length),
    audioContexts,
    'Settings started a second audio instance'
  );
  const brain = (await invoke('status')).brain;
  assert.equal(brain.settings.aiEnabled, false);
  assert.equal(brain.settings.intervalMinutes, 15);
  assert.equal(brain.settings.dailyReports, 1);
  await openPanel('environment');
  const environment = page.locator('.template-library'),
    text = environment.locator('.cm-content');
  const prompt =
    'NEUTRAL_BROWSER_HOME_ENVIRONMENT\n窗边留一盏暖灯。<script>neutral()</script>\n{{home.needs}}';
  await text.fill(prompt);
  await environment.getByRole('button', { name: '保存', exact: true }).click();
  await until(async () => (await homePrompt()).content === prompt, 'native environment saved');
  assert.equal(await environment.locator('.varchip').count(), 5);
  assert.ok(!JSON.stringify(await prefix()).includes('NEUTRAL_BROWSER_HOME_ENVIRONMENT'));
  assert.equal(
    await environment.locator('canvas,iframe,script').count(),
    0,
    'Environment mounted rendering resources or interpreted user HTML'
  );
  assert.equal(await page.evaluate(() => window.__neutralAudio.contexts.length), audioContexts);
  await openPanel('settings');
  assert.equal(await field('计划间隔').inputValue(), '15');
  assert.equal(await field('每日家园自主请求上限').inputValue(), '3');
  await openPanel('environment');
  assert.equal((await homePrompt()).content, prompt);
  await environment.getByRole('button', { name: '恢复默认版本', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '仍要继续', exact: true }).click();
  await until(
    async () => (await homePrompt()).origin === 'package',
    'native environment restored to default'
  );
  const afterPages = await invoke('status');
  assert.equal(afterPages.life.current?.id, beforePages.life.current?.id);
  assert.deepEqual(afterPages.life.garden, beforePages.life.garden);
  assert.deepEqual(
    afterPages.chat.messages,
    beforePages.chat.messages,
    'Native pages changed the home conversation'
  );
  await openPanel('home');
  await root.getByTestId('home-chat-toggle').click();
  await root
    .getByTestId('home-chat-log')
    .getByText('中性后台手动回复，只保存，不补播。', { exact: true })
    .waitFor();
  assert.equal((await root.locator('canvas').count()) >= 1, true);
  assert.equal(await root.locator('iframe').count(), 1);
  const life = (await invoke('status')).life;
  page.once('dialog', dialog => dialog.accept());
  await root.getByTestId('home-chat-clear').click();
  await until(
    async () => (await invoke('chatHistory')).chat.messages.length === 0,
    'browser clears independent history'
  );
  const after = (await invoke('status')).life;
  assert.equal(after.current?.id, life.current?.id);
  assert.deepEqual(
    after.garden.plots.map(p => p.harvests),
    life.garden.plots.map(p => p.harvests)
  );
  await root.getByTestId('home-chat-close').click();
  return {
    streaming: true,
    cancellation: true,
    textEscaped: true,
    enterSends: true,
    shiftEnterNewline: true,
    imeDoesNotSend: true,
    nativePages: {
      settingsSaved: true,
      environmentSavedAndReset: true,
      noSceneOrAudio: true,
      homeStatePreserved: true,
    },
    independentClear: true,
    selectedNeutralPackAudio: true,
    hiddenManualCompletionSilent: true,
    noHistoryAudioReplay: true,
  };
}
