import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const key = 'dsh-background.config.v1';
const svg = (color: string) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40" fill="${color}"/></svg>`);
const stored = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), key);
const active = (page: Page) => page.locator('#chat [data-dsh-background-plane]').evaluateAll(planes =>
  planes.filter(plane => (plane as HTMLElement).style.opacity !== '0').map(plane => (plane as HTMLElement).style.backgroundImage).join());

async function legacy(page: Page) {
  await page.goto('/');
  await page.evaluate(({ key, source }) => localStorage.setItem(key, JSON.stringify({
    chat: { images: [source], transition: 0 }, sidebar: { images: [source] },
  })), { key, source: svg('red') });
  await page.reload();
}

test('migrates a shared gallery, previews without saving, and releases all URL leases', async ({ page }) => {
  await page.addInitScript(() => {
    const live = new Set<string>();
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = blob => { const url = create(blob); live.add(url); return url };
    URL.revokeObjectURL = url => { live.delete(url); revoke(url) };
    Object.assign(window, { live });
  });
  await legacy(page);
  await expect.poll(async () => (await stored(page)).chat.images[0]).toMatch(/^idb:\/\//);
  const config = await stored(page);
  expect(config.sidebar.images).toEqual(config.chat.images);
  await expect.poll(() => active(page)).toContain('blob:');
  const slider = page.getByRole('slider', { name: '不透明度滑块', exact: true });
  await slider.focus();
  await slider.press('End');
  const plane = page.locator('#chat [data-dsh-background-plane]').first();
  await expect(plane).toHaveCSS('opacity', '1');
  expect(await stored(page)).toEqual(config);
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(plane).toHaveCSS('opacity', '0.3');
  await page.getByRole('button', { name: '预览原图' }).click();
  await expect(page.getByRole('dialog').locator('img')).toHaveAttribute('src', /^blob:/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.evaluate(() => (window as any).fixture.dispose());
  await expect.poll(() => page.evaluate(() => (window as any).live.size)).toBe(0);
});

test('a second window follows a save without deleting assets shared by another region', async ({ page, context }) => {
  await legacy(page);
  await expect.poll(async () => (await stored(page)).chat.images[0]).toMatch(/^idb:/);
  const other = await context.newPage();
  await other.goto('/');
  await expect.poll(() => active(other)).toContain('blob:');
  const reference = (await stored(page)).chat.images[0];
  await page.getByRole('button', { name: '移除', exact: true }).click();
  await page.getByRole('button', { name: '保存并应用' }).click();
  await expect(other.locator('#chat [data-dsh-background-layer]')).toHaveCount(0);
  await expect(other.locator('#sidebar [data-dsh-background-plane]').first()).toHaveCSS('background-image', /blob:/);
  const available = () => other.evaluate(async source => {
    try {
      const lease = await (window as any).fixture.session.acquire(source);
      lease.release();
      return true;
    } catch { return false; }
  }, reference);
  expect(await available()).toBe(true);
  await other.getByRole('button', { name: '侧边栏', exact: true }).click();
  await other.getByRole('button', { name: '移除', exact: true }).click();
  await other.getByRole('button', { name: '保存并应用' }).click();
  await expect(page.locator('[data-dsh-background-owner]')).toHaveCount(0);
  await expect.poll(available).toBe(false);
  await other.close();
});

test('keeps legacy data URLs when IndexedDB access is blocked', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('blocked', 'SecurityError') } }));
  await legacy(page);
  await expect.poll(() => active(page)).toContain('data:image/svg+xml');
  await page.getByRole('button', { name: '保存并应用' }).click();
  await expect(page.getByRole('status')).toContainText('已保存');
  expect((await stored(page)).chat.images).toEqual([svg('red')]);
});

test('imports a file beyond localStorage capacity, exports a portable JSON, and reimports it', async ({ page }) => {
  await page.goto('/');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'blue'; context.fillRect(0, 0, 300, 150);
    return canvas.toDataURL().split(',')[1];
  });
  const buffer = Buffer.concat([Buffer.from(png, 'base64'), Buffer.alloc(6 * 1024 * 1024)]);
  await page.getByLabel('导入本地图片', { exact: true }).setInputFiles({ name: 'large.png', mimeType: 'image/png', buffer });
  await expect(page.getByRole('status')).toContainText('已导入 1 张图片');
  const thumb = page.locator('.bg-image img');
  await expect(thumb).toHaveAttribute('src', /^blob:/);
  expect(await thumb.evaluate(async img => (await fetch((img as HTMLImageElement).src)).headers.get('content-type'))).toBe('image/webp');
  const save = page.getByRole('button', { name: '保存并应用' });
  await save.click();
  const config = await stored(page);
  expect(JSON.stringify(config).length).toBeLessThan(2000);
  expect(config.chat.images[0]).toMatch(/^idb:\/\//);
  await page.getByText('高级参数 JSON', { exact: false }).click();
  await page.getByLabel('导出时嵌入本地图片').check();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出配置', exact: true }).click();
  const download = await pending;
  const path = await download.path();
  const portable = JSON.parse(await readFile(path, 'utf8'));
  expect(portable.chat.images[0].startsWith('data:image/png;base64,')).toBe(true);
  expect(Buffer.from(portable.chat.images[0].split(',')[1], 'base64').equals(buffer)).toBe(true);
  await page.getByLabel('导入配置 JSON').setInputFiles(path);
  await expect(page.getByRole('status')).toContainText('JSON 已载入');
  await save.click();
  const updated = (await stored(page)).chat.images[0];
  expect(updated).toMatch(/^idb:\/\//);
  expect(updated).not.toEqual(config.chat.images[0]);
  await page.reload();
  await expect.poll(() => active(page)).toContain('blob:');
});

test('holds the old plane while decoding and skips a failed remote image', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve });
  await page.route('**/bad.png', route => route.fulfill({ status: 404 }));
  await page.route('**/slow.svg', async route => {
    await gate;
    await route.fulfill({ contentType: 'image/svg+xml', body: decodeURIComponent(svg('green').split(',')[1]) });
  });
  await page.goto('/');
  await page.evaluate(source => (window as any).fixture.apply({ chat: { transition: 0.1,
    images: [source, `${location.origin}/bad.png`, `${location.origin}/slow.svg`] } }), svg('blue'));
  await expect.poll(() => active(page)).toContain('blue');
  await page.evaluate(() => (window as any).fixture.actions.next());
  await expect(page.getByText(/远程图片加载失败/).first()).toBeVisible();
  expect(await active(page)).toContain('blue');
  release();
  await expect.poll(() => active(page)).toContain('slow.svg');
  await page.evaluate(() => (window as any).fixture.actions.toggle());
  await expect(page.locator('[data-dsh-background-layer]')).toHaveCount(0);
  expect((await stored(page)).enabled).toBe(true);
});

test('built factory uses the shared React tree, hot language, keyed settings and runtime-only actions', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.evaluate(({ key, images }) => {
    const w = window as any;
    w.fixture.dispose();
    document.querySelector('#chat')!.setAttribute('data-dsh-background-region', 'chat');
    localStorage.setItem(key, JSON.stringify({ chat: { images, transition: 0 } }));
    w.__ModuleLoader__ = { load(registration: any) { w.module = registration } };
  }, { key, images: [svg('red'), svg('blue')] });
  await page.addScriptTag({ path: 'dist/client.js' });
  const result = await page.evaluate(() => {
    const w = window as any;
    const { React, createRoot } = w.fixture;
    const root = createRoot(document.querySelector('#settings'));
    let active = 'zh';
    let dict: any;
    const listeners = new Set<() => void>();
    const slots = new Map<string, any>();
    const shortcuts = new Map<string, any>();
    const requested: string[] = [];
    const services: any = {
      locale: {
        register(namespace: string, messages: any) { dict = messages; return () => { dict = null } },
        bind: () => (id: string, params: any) => dict[active][id].replace(/\{(\w+)\}/g, (_: string, key: string) => String(params[key])),
        getSnapshot: () => ({ active }),
        subscribe(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn) },
      },
      shortcuts: { register(entry: any) { shortcuts.set(entry.id, entry); return () => shortcuts.delete(entry.id) } },
      layout: { selectPanel(id: string) { w.selected = id } },
      commandUi: { register(command: any) { w.command = command; return () => { w.command = null } } },
    };
    const plugin = w.module.factory((name: string) => {
      requested.push(name);
      if (name === 'react') return React;
      if (name === '@deepseek-ai/dsh-client-ui-primitives') return {
        Button: ({ variant, size, ...props }: any) => React.createElement('button', { ...props, 'data-platform-button': variant ?? 'ghost' }),
      };
      throw new Error(name);
    });
    plugin.apply({
      slots: {
        inject: (_: string, attach: () => void) => attach(),
        register(options: any, component: any) { slots.set(options.name, { options, component }); return () => slots.delete(options.name) },
      },
      effect(attach: () => void) { w.off = attach(); return w.off },
      inject(names: string[], attach: (scope: any) => void) { if (names.every(name => services[name])) return attach(services) },
    });
    const seat = slots.get('plugins.bundle.config');
    root.render(React.createElement(seat.component, { view: 'page' }));
    Object.assign(w, { slots, shortcuts, root, switchLanguage() { active = 'en'; listeners.forEach(fn => fn()) } });
    return { requested, key: seat.options.key, inject: plugin.inject };
  });
  expect(result).toEqual({ requested: ['react', '@deepseek-ai/dsh-client-ui-primitives'], key: 'dsh-background-ari', inject: ['slots'] });
  await expect(page.locator('button[data-platform-button]').first()).toBeVisible();
  await expect.poll(async () => (await stored(page)).chat.images[0]).toMatch(/^idb:/);
  await page.getByLabel('图片不透明度（0–1）').fill('0.67');
  await page.evaluate(() => (window as any).switchLanguage());
  await expect(page.getByLabel('Image opacity (0–1)', { exact: true })).toHaveValue('0.67');
  await page.getByLabel('Show sidebar entry').uncheck();
  await page.getByRole('button', { name: 'Save and apply' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).slots.has('sidebar.panellist'))).toBe(false);
  await page.evaluate(() => (window as any).shortcuts.get('dsh-background.toggle').resolve({ modal: null }).run());
  await expect(page.locator('[data-dsh-background-layer]')).toHaveCount(0);
  const name = await page.evaluate(async () => {
    const w = window as any;
    const options = await w.command.ui.options();
    for (const item of options) w.command.ui.onSelect(item);
    return [w.command.name, w.selected, options.length];
  });
  expect(name).toEqual(['bg', 'dsh-background', 4]);
  await expect.poll(() => active(page)).toContain('blob:');
  expect((await stored(page)).chat.opacity).toBe(0.67);
  expect(await page.evaluate(() => {
    const w = window as any;
    w.root.unmount(); w.off();
    return [w.slots.size, w.shortcuts.size, w.command];
  })).toEqual([0, 0, null]);
  await expect(page.locator('[data-dsh-background-owner], [data-dsh-background-settings-icon-style]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('dynamic message glass does not stack, and floating surfaces mirror the same image geometry', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(source => {
    const chat = document.querySelector('#chat')!;
    chat.insertAdjacentHTML('beforeend', `<div data-chat-node-key="stream"><div class="hash_markdown">
      <p><code id="inline">text</code></p><div class="md-code-block"><pre id="code" style="background-color:black!important"><code>code</code></pre></div>
      <div data-presented-file>file</div></div></div>
      <div data-composer-seat data-conversation-region="composer"><div data-composer-card>
      <button>+</button><div data-trigger-menu data-menu-material><button>Menu item</button></div></div></div>`);
    (window as any).fixture.apply({ chat: { images: [source], opacity: 0.2 } });
  }, svg('pink'));
  for (const selector of ['#inline', '.md-code-block', '[data-presented-file]']) {
    await expect(page.locator(selector)).toHaveCSS('backdrop-filter', 'blur(6px)');
  }
  await expect(page.locator('#code')).toHaveCSS('backdrop-filter', 'none');
  await expect(page.locator('#code')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.evaluate(() => document.querySelector('.md-code-block')!.append(document.querySelector('#inline')!));
  await expect(page.locator('#inline')).toHaveCSS('backdrop-filter', 'none');
  const scenes = page.locator('[data-dsh-composer-scene]');
  await expect(scenes).toHaveCount(2);
  const bounds = await page.locator('#chat > [data-dsh-background-layer]').boundingBox();
  for (const scene of await scenes.all()) {
    await expect(scene).toHaveCSS('filter', 'blur(4px)');
    await expect.poll(() => scene.boundingBox()).toEqual(bounds);
    await expect(scene.locator('[data-dsh-composer-plane]').first()).toHaveCSS('background-image', /pink/);
  }
  await page.evaluate(() => (window as any).fixture.dispose());
  await expect(scenes).toHaveCount(0);
  await expect(page.locator('#code')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
});
