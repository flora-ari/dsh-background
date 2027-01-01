import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { normalizeConfig, type BackgroundConfig } from '../src/config'
import type { ImageLease, Language, SettingsSession } from '../src/ports'
import { createSettingsPanel, settingsMessages, type SettingsPrimitives } from '../src/settings'

const { act } = React
const mounted = new Set<() => void>()
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true) })
afterEach(() => {
  for (const unmount of mounted) unmount()
  vi.unstubAllGlobals()
})

function fixture(): BackgroundConfig {
  return normalizeConfig({
    chat: { images: ['https://example.test/chat.png'], size: 'contain', position: 'left top' },
    sidebar: {
      images: ['https://example.test/first.png', 'https://example.test/second.png'],
      size: '280px auto', position: 'left bottom', opacity: 0.65,
      interval: 4, random: true, blur: 2, transition: 0.25,
      styles: [{ size: 'contain', position: 'right top', opacity: 0.8, blur: 1 }, {}],
      right: { size: 'contain', position: 'right bottom' },
    },
  })
}

function button(panel: Element, label: string): HTMLButtonElement {
  const found = [...panel.querySelectorAll('button')].find(candidate => candidate.textContent === label || candidate.getAttribute('aria-label') === label)
  if (!found) throw new Error(`Missing settings button: ${label}`)
  return found
}

async function click(panel: Element, label: string) {
  await act(async () => { button(panel, label).click() })
}

function input(panel: Element, name: string): HTMLInputElement {
  const found = panel.querySelector<HTMLInputElement>(`input[name="${name}"]`)
  if (!found) throw new Error(`Missing input: ${name}`)
  return found
}

function preset(panel: Element, name: string): HTMLSelectElement {
  const found = panel.querySelector<HTMLSelectElement>(`select[name="${name}"]`)
  if (!found) throw new Error(`Missing select: ${name}`)
  return found
}

function fill(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function choose(panel: Element, name: string, value: string) {
  const field = preset(panel, name)
  act(() => {
    field.value = value
    field.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(field.value).toBe(value)
}

function edit(panel: Element, name: string, value: string) {
  if (name.endsWith('size') && preset(panel, `${name}Preset`).value !== 'custom') choose(panel, `${name}Preset`, 'custom')
  const field = input(panel, name)
  if (name.endsWith('size')) expect(field.closest('label')!.hidden).toBe(false)
  fill(field, value)
}

const upload = async (panel: Element, files: File[], accept = 'image/*') => {
  const field = panel.querySelector<HTMLInputElement>(`input[accept="${accept}"]`)!
  Object.defineProperty(field, 'files', { value: files, configurable: true })
  await act(async () => { field.dispatchEvent(new Event('change', { bubbles: true })) })
}

async function mount(initial = fixture(), primitives: SettingsPrimitives = {}, options: Partial<SettingsSession> = {}) {
  let saved = initial
  let locale: 'zh' | 'en' = 'zh'
  const translations = new Set<() => void>()
  const subscribers = new Set<(config: BackgroundConfig) => void>()
  const failures = new Set<() => void>()
  const failed = new Set<string>()
  const language: Language = {
    getSnapshot: () => locale,
    subscribe(listener) { translations.add(listener); return () => translations.delete(listener) },
    t: (key, params) => settingsMessages[locale][key]!.replace(/\{(\w+)\}/g, (_, k) => String(params?.[k])),
  }
  function publish(config: BackgroundConfig) {
    saved = config
    subscribers.forEach(listener => listener(config))
  }
  const session = {
    load: () => ({ config: saved }),
    subscribe(listener) { subscribers.add(listener); return () => subscribers.delete(listener) },
    subscribeFailures(listener) { failures.add(listener); return () => failures.delete(listener) },
    failed: source => failed.has(source),
    acquire: vi.fn(async (source: string, thumbnail?: boolean): Promise<ImageLease> => ({
      url: source.startsWith('idb:') ? `blob:${thumbnail ? 'thumb' : 'full'}` : source,
      release: vi.fn(),
    })),
    preview: vi.fn(), save: vi.fn(publish), cancel: vi.fn(), focus: vi.fn(), select: vi.fn(),
    migrate: vi.fn(async (config: BackgroundConfig) => config), inline: vi.fn(async (config: BackgroundConfig) => config),
    importImage: vi.fn(async () => 'idb://file'),
    ...options,
  } satisfies SettingsSession
  const createSession = vi.fn(() => session)
  const Panel = createSettingsPanel(React, primitives, language, createSession)
  expect(createSession).not.toHaveBeenCalled()
  const panel = document.createElement('div')
  document.body.append(panel)
  const root = createRoot(panel)
  const unmount = () => {
    act(() => root.unmount())
    panel.remove()
    mounted.delete(unmount)
  }
  mounted.add(unmount)
  await act(async () => root.render(React.createElement(Panel)))
  return {
    panel, session, unmount, createSession, subscribers, failures, translations,
    saved: () => saved, status: () => panel.querySelector('[role=status]')?.textContent,
    publish: async (config: BackgroundConfig) => act(async () => publish(config)),
    language: (next: typeof locale) => act(() => { locale = next; translations.forEach(listener => listener()) }),
    fail: (source: string, state: boolean) => act(() => {
      if (state) failed.add(source); else failed.delete(source)
      failures.forEach(listener => listener())
    }),
  }
}

describe('region and right sidebar layouts', () => {
  it.each([
    ['全局背景', 'fullscreen', 'sizePreset'], ['聊天区域', 'chat', 'sizePreset'],
    ['侧边栏', 'sidebar', 'sizePreset'], ['侧边栏', 'right', 'right.sizePreset'],
  ] as const)('saves and reloads every fit preset for %s (%s) without changing other fields', async (label, target, name) => {
    const initial = fixture()
    let ui = await mount(initial)
    for (const size of ['auto 100%', '100% auto', 'cover', 'contain', '100% 100%']) {
      await click(ui.panel, label)
      expect(preset(ui.panel, name).options[0].textContent).toContain('高度铺满')
      expect(preset(ui.panel, name).options[1].textContent).toContain('宽度铺满')
      choose(ui.panel, name, size)
      expect(ui.session.save).not.toHaveBeenCalled()
      await click(ui.panel, '保存并应用')
      const expected = fixture()
      if (target === 'right') expected.sidebar.right.size = size
      else expected[target].size = size
      expect(ui.session.save).toHaveBeenCalledExactlyOnceWith(expected)
      ui.unmount()
      ui = await mount(ui.saved())
      await click(ui.panel, label)
      expect(preset(ui.panel, name).value).toBe(size)
      expect(input(ui.panel, name.replace(/Preset$/, '')).closest('label')!.hidden).toBe(true)
    }
    expect(initial).toEqual(fixture())
  })

  it('persists right custom size and position, then resets just that layout', async () => {
    const ui = await mount()
    await click(ui.panel, '侧边栏')
    edit(ui.panel, 'size', '210px auto')
    edit(ui.panel, 'position', 'left top')
    edit(ui.panel, 'right.size', '65% auto')
    edit(ui.panel, 'right.position', 'right 12px bottom 8px')
    expect(ui.session.save).not.toHaveBeenCalled()
    await click(ui.panel, '保存并应用')
    expect(ui.status()).toBe('背景配置已保存并应用。')
    const first = ui.saved()
    ui.unmount()
    const next = await mount(first)
    await click(next.panel, '侧边栏')
    expect(input(next.panel, 'right.size').value).toBe('65% auto')
    expect(input(next.panel, 'right.position').value).toBe('right 12px bottom 8px')
    expect([...next.panel.querySelectorAll('.bg-image img')].map(img => img.getAttribute('src'))).toEqual(first.sidebar.images)
    await click(next.panel, '恢复右侧铺满')
    expect(preset(next.panel, 'right.sizePreset').value).toBe('auto 100%')
    expect(input(next.panel, 'right.position').value).toBe('center')
    expect(next.session.save).not.toHaveBeenCalled()
    await click(next.panel, '保存并应用')
    expect(next.saved().sidebar).toEqual({
      ...fixture().sidebar, size: '210px auto', position: 'left top', right: { size: 'auto 100%', position: 'center' },
    })
    expect(first.sidebar.right).toEqual({ size: '65% auto', position: 'right 12px bottom 8px' })
  })

  it('migrates JSON from the editor and file picker, preserving legacy defaults and explicit layouts', async () => {
    const { panel, session, saved } = await mount()
    const { right: _right, ...legacySidebar } = fixture().sidebar
    await click(panel, '侧边栏')
    fill(panel.querySelector('textarea')!, JSON.stringify({ sidebar: legacySidebar }))
    await click(panel, '载入 JSON')
    expect(session.migrate).toHaveBeenCalledExactlyOnceWith(normalizeConfig({ sidebar: legacySidebar }))
    expect(preset(panel, 'right.sizePreset').value).toBe('auto 100%')
    expect(input(panel, 'right.position').value).toBe('center')
    expect(session.save).not.toHaveBeenCalled()
    await upload(panel, [new File([JSON.stringify(fixture())], 'prefs.json')], '.json,application/json')
    expect(session.migrate).toHaveBeenCalledTimes(2)
    expect(preset(panel, 'right.sizePreset').value).toBe('contain')
    expect(input(panel, 'right.position').value).toBe('right bottom')
    await click(panel, '保存并应用')
    expect(saved()).toEqual(fixture())
  })
})

describe('settings session', () => {
  it('normalizes every preview, keeps drafts through locale changes, and cancels on exit', async () => {
    const ui = await mount()
    const { panel, session } = ui
    expect(session.focus).toHaveBeenCalledExactlyOnceWith('chat')
    fill(panel.querySelector<HTMLInputElement>('input[type=range]')!, '0.43')
    expect(input(panel, 'opacity').value).toBe('0.43')
    edit(panel, 'position', '  RIGHT   top  ')
    expect(session.preview).toHaveBeenLastCalledWith(expect.objectContaining({ chat: expect.objectContaining({ position: 'right top', opacity: 0.43 }) }))
    edit(panel, 'opacity', '1.25')
    await click(panel, '保存并应用')
    expect(ui.status()).toContain('背景配置无效')
    ui.language('en')
    expect(ui.status()).toContain('Invalid background settings')
    expect(input(panel, 'opacity').value).toBe('1.25')
    expect(session.preview).toHaveBeenCalledTimes(2)
    expect(session.save).not.toHaveBeenCalled()
    await click(panel, 'Cancel')
    expect(session.cancel).toHaveBeenCalledTimes(1)
    expect(input(panel, 'opacity').value).toBe('0.3')
    await click(panel, 'Sidebar')
    expect(session.focus).toHaveBeenLastCalledWith('sidebar')
    expect(ui.createSession).toHaveBeenCalledTimes(1)
    ui.unmount()
    expect(session.cancel).toHaveBeenCalledTimes(2)
    for (const set of [ui.subscribers, ui.failures, ui.translations]) expect(set.size).toBe(0)
  })

  it('reacts to persistent changes and reports save failures without discarding the draft', async () => {
    const save = vi.fn(() => { throw new Error('quota') })
    const ui = await mount(fixture(), {}, { save })
    await ui.publish(normalizeConfig({ chat: { opacity: 0.9 } }))
    expect(input(ui.panel, 'opacity').value).toBe('0.9')
    edit(ui.panel, 'opacity', '0.2')
    await click(ui.panel, '保存并应用')
    expect(ui.status()).toContain('背景配置保存失败')
    expect(ui.status()).toContain('其他页面')
    ui.language('en')
    expect(ui.status()).toMatch(/Could not save backgrounds.*another window[\s\S]*quota/)
    expect(input(ui.panel, 'opacity').value).toBe('0.2')
  })

  it('uses a shared switch with native fallbacks and persists the sidebar entry', async () => {
    const ui = await mount(fixture(), {
      Switch: ({ label, checked, onChange }) => React.createElement('button', {
        role: 'switch', 'aria-label': label, 'aria-checked': checked, onClick: () => onChange(!checked),
      }),
    })
    const entry = button(ui.panel, '显示侧栏入口')
    expect(entry.getAttribute('aria-checked')).toBe('true')
    await click(ui.panel, '显示侧栏入口')
    await click(ui.panel, '保存并应用')
    expect(ui.saved().showSidebarEntry).toBe(false)
  })

  it('rejects malformed JSON before migration and reports read failures in the active language', async () => {
    const ui = await mount(fixture(), {}, { load: () => ({ config: fixture(), error: 'read failure' }) })
    ui.language('en')
    expect(ui.status()).toContain('Could not read saved backgrounds')
    fill(ui.panel.querySelector('textarea')!, '{')
    await click(ui.panel, 'Load JSON')
    expect(ui.status()).toContain('Invalid JSON')
    expect(ui.session.migrate).not.toHaveBeenCalled()
    expect(ui.session.preview).not.toHaveBeenCalled()
  })

  it('previews migrated references instead of input data URLs and never previews failed migrations', async () => {
    const migrated = normalizeConfig({ chat: { images: ['idb://converted'] } })
    const migrate = vi.fn().mockResolvedValueOnce(migrated).mockRejectedValueOnce(new Error('migration failed'))
    const ui = await mount(fixture(), {}, { migrate })
    const json = JSON.stringify({ chat: { images: ['data:image/png;base64,QQ=='] } })
    fill(ui.panel.querySelector('textarea')!, json)
    await click(ui.panel, '载入 JSON')
    expect(ui.session.preview).toHaveBeenCalledExactlyOnceWith(migrated)
    expect(ui.panel.querySelector('img')!.src).toBe('blob:thumb')
    fill(ui.panel.querySelector('textarea')!, json)
    await click(ui.panel, '载入 JSON')
    expect(ui.status()).toContain('migration failed')
    expect(ui.session.preview).toHaveBeenCalledOnce()
    await click(ui.panel, '保存并应用')
    expect(ui.saved()).toEqual(migrated)
  })

  it('only inlines on request and clears pending download URLs on unmount', async () => {
    const create = vi.fn(() => 'blob:download')
    const revoke = vi.fn()
    vi.stubGlobal('URL', class extends URL { static createObjectURL = create; static revokeObjectURL = revoke })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const ui = await mount()
    await click(ui.panel, '导出配置')
    expect(ui.session.inline).not.toHaveBeenCalled()
    expect(create).toHaveBeenCalledOnce()
    ui.unmount()
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:download')
    const next = await mount()
    act(() => next.panel.querySelector<HTMLInputElement>('details.bg-block input[type=checkbox]')!.click())
    await click(next.panel, '导出配置')
    expect(next.session.inline).toHaveBeenCalledExactlyOnceWith(fixture())
    expect(create).toHaveBeenCalledTimes(2)
  })
})

async function expandStyle(row: Element) {
  await act(async () => {
    const details = row.querySelector('details')!
    const toggled = new Promise(resolve => details.addEventListener('toggle', resolve, { once: true }))
    details.querySelector('summary')!.click()
    await toggled
  })
}

describe('gallery', () => {
  it('resets a custom per-image size to the region preset and hides the custom input', async () => {
    const ui = await mount()
    const row = ui.panel.querySelector('.bg-image')!
    await expandStyle(row)
    edit(row, 'styles[0].size', '150% auto')
    expect(preset(row, 'styles[0].sizePreset').value).toBe('custom')
    await click(row, '恢复区域样式')
    expect(preset(row, 'styles[0].sizePreset').value).toBe('contain')
    expect(input(row, 'styles[0].size').closest('label')!.hidden).toBe(true)
    await click(ui.panel, '保存并应用')
    expect(ui.saved().chat.styles).toEqual([{}])
  })
  it('moves styles with their image, including inherited defaults, and selects the new index', async () => {
    const initial = fixture()
    initial.sidebar.styles.pop()
    const { panel, session, saved } = await mount(initial)
    await click(panel, '侧边栏')
    await click(panel.querySelector('.bg-image')!, '下移')
    const row = panel.querySelectorAll('.bg-image')[1]!
    await click(row, '设为当前图片')
    expect(session.select).toHaveBeenCalledWith('sidebar', 1)
    expect(row.querySelector('input')).toBeNull()
    await expandStyle(row)
    expect(input(row, 'styles[1].opacity').value).toBe('0.8')
    edit(row, 'styles[1].blur', '3')
    await click(panel, '保存并应用')
    expect(saved().sidebar.images).toEqual([...initial.sidebar.images].reverse())
    expect(saved().sidebar.styles).toEqual([{}, { ...initial.sidebar.styles[0], blur: 3 }])
    await click(panel.querySelector('.bg-image')!, '移除')
    await click(panel, '保存并应用')
    expect(saved().sidebar.styles).toEqual([{ ...initial.sidebar.styles[0], blur: 3 }])
    expect(initial.sidebar.styles).toEqual([fixture().sidebar.styles[0]])
  })

  it('rejects unsupported URLs and appends valid URLs and local imports only to the active region', async () => {
    const ui = await mount()
    await click(ui.panel, '全局背景')
    const address = ui.panel.querySelector<HTMLInputElement>('input[type=url]')!
    fill(address, 'file:///bad')
    await click(ui.panel, '添加图片地址')
    expect(ui.status()).toContain('HTTP')
    expect(ui.session.preview).not.toHaveBeenCalled()
    fill(address, 'https://example.test')
    await click(ui.panel, '添加图片地址')
    const file = new File(['local'], 'local.png', { type: 'image/png' })
    await upload(ui.panel, [file])
    expect(ui.session.importImage).toHaveBeenCalledExactlyOnceWith(file, false)
    expect(ui.status()).toContain('已导入 1 张图片')
    expect(ui.session.save).not.toHaveBeenCalled()
    await click(ui.panel, '保存并应用')
    expect(ui.saved().fullscreen.images).toEqual(['https://example.test/', 'idb://file'])
    expect(ui.saved().chat).toEqual(fixture().chat)
  })

  it('reports and clears remote errors from renderer updates', async () => {
    const ui = await mount()
    const url = fixture().chat.images[0]
    ui.fail(url, true)
    expect(ui.panel.querySelector('.bg-image .bg-error')?.textContent).toContain('远程图片加载失败')
    ui.fail(url, false)
    expect(ui.panel.querySelector('.bg-image .bg-error')).toBeNull()
  })

  it.each([false, true])('leases the original only while previewing (shared lightbox: %s)', async shared => {
    const releases: Record<string, ReturnType<typeof vi.fn>> = {}
    const acquire = vi.fn(async (_: string, thumbnail?: boolean) => {
      const url = thumbnail ? 'blob:thumb' : 'blob:original'
      return { url, release: releases[url] = vi.fn() }
    })
    const ui = await mount(fixture(), shared ? {
      ImageLightbox: ({ src, labels, onClose }) => React.createElement('button', { onClick: onClose, 'data-src': src }, labels.close),
    } : {}, { acquire })
    expect(acquire).toHaveBeenCalledExactlyOnceWith(fixture().chat.images[0], true)
    expect(ui.panel.querySelector('img')!.src).toBe('blob:thumb')
    await click(ui.panel, '预览原图')
    expect(shared ? button(ui.panel, '关闭预览').dataset.src : ui.panel.querySelector('dialog img')!.getAttribute('src')).toBe('blob:original')
    await click(ui.panel, '关闭预览')
    expect(releases['blob:original']).toHaveBeenCalledOnce()
    expect(releases['blob:thumb']).not.toHaveBeenCalled()
    ui.unmount()
    expect(releases['blob:thumb']).toHaveBeenCalledOnce()
  })

  it('captures Escape before the outer settings dialog and returns focus to the thumbnail', async () => {
    const { panel } = await mount()
    const outer = vi.fn()
    document.addEventListener('keydown', outer, true)
    try {
      const opener = button(panel, '预览原图')
      await click(panel, '预览原图')
      expect(document.activeElement).toBe(button(panel, '关闭预览'))
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      act(() => { document.activeElement!.dispatchEvent(escape) })
      expect(escape.defaultPrevented).toBe(true)
      expect(outer).not.toHaveBeenCalled()
      expect(panel.querySelector('dialog')).toBeNull()
      expect(document.activeElement).toBe(opener)
      opener.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(outer).toHaveBeenCalledOnce()
    } finally {
      document.removeEventListener('keydown', outer, true)
    }
  })

  it('only shows the latest original when two reads resolve in reverse order', async () => {
    const first = Promise.withResolvers<ImageLease>()
    const second = Promise.withResolvers<ImageLease>()
    const releaseFirst = vi.fn()
    const releaseSecond = vi.fn()
    const initial = normalizeConfig({ chat: { images: ['idb://first', 'idb://second'] } })
    const { panel } = await mount(initial, {}, {
      async acquire(source, thumbnail) {
        if (thumbnail) return { url: 'blob:thumb', release: vi.fn() }
        return source === 'idb://first' ? first.promise : second.promise
      },
    })
    const rows = panel.querySelectorAll('.bg-image')
    await click(rows[0]!, '预览原图')
    await click(rows[1]!, '预览原图')
    await act(async () => second.resolve({ url: 'blob:second', release: releaseSecond }))
    await act(async () => first.resolve({ url: 'blob:first', release: releaseFirst }))
    expect(panel.querySelectorAll('dialog')).toHaveLength(1)
    expect(panel.querySelector('dialog img')!.getAttribute('src')).toBe('blob:second')
    expect(releaseFirst).toHaveBeenCalledOnce()
    expect(releaseSecond).not.toHaveBeenCalled()
    await click(panel, '关闭预览')
    expect(releaseSecond).toHaveBeenCalledOnce()
  })

  it('retries the same original after an acquisition failure without reloading its thumbnail', async () => {
    const acquire = vi.fn()
      .mockResolvedValueOnce({ url: 'blob:thumb', release: vi.fn() })
      .mockRejectedValueOnce(new Error('Temporary read error'))
      .mockResolvedValueOnce({ url: 'blob:retried', release: vi.fn() })
    const { panel } = await mount(normalizeConfig({ chat: { images: ['idb://image'] } }), {}, { acquire })
    await click(panel, '预览原图')
    expect(panel.querySelector('[role=alert]')?.textContent).toContain('图片加载失败')
    await click(panel, '预览原图')
    expect(acquire.mock.calls).toEqual([['idb://image', true], ['idb://image', false], ['idb://image', false]])
    expect(panel.querySelector('[role=alert]')).toBeNull()
    expect(panel.querySelector('dialog img')!.getAttribute('src')).toBe('blob:retried')
  })

  it('passes compression to the importer and ignores late imports after cancellation', async () => {
    const imported = Promise.withResolvers<string>()
    const importImage = vi.fn(() => imported.promise)
    const ui = await mount(fixture(), {}, { importImage })
    const file = new File(['example'], 'example.png', { type: 'image/png' })
    act(() => ui.panel.querySelector<HTMLInputElement>('.bg-block:has(input[type=file]) input[type=checkbox]')!.click())
    await upload(ui.panel, [file])
    expect(importImage).toHaveBeenCalledExactlyOnceWith(file, true)
    expect(button(ui.panel, '保存并应用').disabled).toBe(true)
    await click(ui.panel, '取消')
    await act(async () => imported.resolve('idb://image'))
    expect(ui.session.preview).not.toHaveBeenCalled()
    expect(ui.panel.querySelectorAll('.bg-image')).toHaveLength(1)
  })

  it('releases thumbnails that resolve after switching regions', async () => {
    const thumbnail = Promise.withResolvers<ImageLease>()
    const release = vi.fn()
    const ui = await mount(fixture(), {}, { acquire: () => thumbnail.promise })
    await click(ui.panel, '全局背景')
    await act(async () => thumbnail.resolve({ url: 'blob:late', release }))
    expect(release).toHaveBeenCalledOnce()
  })
})
