import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { normalizeConfig } from '../src/config'
import { mountBackgrounds } from '../src/renderer'

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('Image', class { async decode() {} removeAttribute() {} })
})

let controller: ReturnType<typeof mountBackgrounds> | undefined
afterEach(() => { controller?.dispose(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = '' })
const selectors = { fullscreen: '#frame', chat: '#chat', sidebar: '#sidebar' }
const flush = async () => { await vi.advanceTimersByTimeAsync(16) }
const config = normalizeConfig({ fullscreen: { images: ['https://example.test/global-a.png', 'https://example.test/global-b.png'], interval: 1, transition: 0 }, sidebar: { images: ['https://example.test/sidebar.png'], opacity: .3 } })

function setup() {
  document.body.innerHTML = '<div id="frame"><aside id="sidebar"><span id="timestamp" style="visibility:visible">5 days ago</span></aside><main data-slot="main"><div id="chat">Main text</div></main></div>'
  const overlay = document.createElement('div')
  overlay.setAttribute('role', 'presentation')
  overlay.innerHTML = '<div aria-hidden="true"></div><section data-shortcut-modal="settings" role="dialog" style="background-color:rgb(30,31,32)!important;backdrop-filter:blur(2px)!important;isolation:auto"><nav><button style="background-color:blue">Models</button></nav><input value="Settings"/></section>'
  document.body.append(overlay)
  return { overlay, panel: overlay.lastElementChild as HTMLElement }
}

it('paints only aligned wallpaper scenes over an opaque base while keeping sidebar text outside the panel visible', () => {
  const { panel } = setup()
  controller = mountBackgrounds(document, config, selectors)
  const clip = panel.querySelector<HTMLElement>('[data-dsh-settings-background]')!
  expect(clip).not.toBeNull()
  expect(clip.style.backgroundColor).toContain('--dsw-alias-bg-base')
  expect(clip.style.pointerEvents).toBe('none')
  expect(clip.getAttribute('aria-hidden')).toBe('true')
  const scenes = [...clip.querySelectorAll<HTMLElement>('[data-dsh-settings-scene]')]
  expect(scenes).toHaveLength(2)
  expect(scenes.every(scene => scene.style.filter === 'blur(6px)')).toBe(true)
  expect(clip.textContent).toBe('')
  expect(panel.style.filter).toBe('')
  expect(getComputedStyle(panel.querySelector('button')!).backgroundColor).toBe('rgb(0, 0, 255)')
  expect(panel.querySelector('input')!.value).toBe('Settings')
  expect(getComputedStyle(document.querySelector<HTMLElement>('#timestamp')!).visibility).toBe('visible')
  expect(document.querySelector<HTMLElement>('#sidebar')!.style.visibility).toBe('')
  expect(panel.querySelectorAll('[data-dsh-composer-background]')).toHaveLength(0)
})

it('follows existing carousel planes and repairs a removed image base', async () => {
  const { panel } = setup()
  controller = mountBackgrounds(document, config, selectors)
  await vi.advanceTimersByTimeAsync(0)
  const active = () => [...panel.querySelectorAll<HTMLElement>('[data-dsh-settings-plane]')].filter(plane => plane.style.opacity !== '0').map(plane => plane.style.backgroundImage).join(' ')
  expect(active()).toContain('global-a.png')
  await vi.advanceTimersByTimeAsync(1000)
  expect(active()).toContain('global-b.png')
  expect(active()).toContain('sidebar.png')
  panel.querySelector('[data-dsh-settings-background]')!.remove()
  await flush()
  expect(panel.querySelectorAll('[data-dsh-settings-background]')).toHaveLength(1)
  expect(active()).toContain('global-b.png')
})

it('restores native settings styles on disable, portal removal and disposal without conflicting with the renderer', async () => {
  const { panel, overlay } = setup()
  const original = panel.style.cssText
  controller = mountBackgrounds(document, config, selectors)
  controller.update(normalizeConfig({ enabled: false }))
  expect(panel.querySelector('[data-dsh-settings-background]')).toBeNull()
  expect(panel.style.cssText).toBe(original)
  expect(panel.hasAttribute('data-dsh-settings-surface')).toBe(false)
  controller.update(config)
  expect(panel.querySelector('[data-dsh-settings-background]')).not.toBeNull()
  overlay.remove()
  await flush()
  expect(panel.style.cssText).toBe(original)
  expect(panel.querySelector('[data-dsh-settings-background]')).toBeNull()
  document.body.append(overlay)
  await flush()
  expect(panel.querySelector('[data-dsh-settings-background]')).not.toBeNull()
  controller.dispose()
  expect(panel.style.cssText).toBe(original)
})
