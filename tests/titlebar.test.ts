import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizeConfig } from '../src/config'
import { mountBackgrounds } from '../src/renderer'

let handle: ReturnType<typeof mountBackgrounds> | undefined
let resized: ResizeObserverCallback[] = []
const disconnect = vi.fn()
const geometry = new Map<string, DOMRect>()
const image = (name: string, index: number) => `https://example.test/${name}-${index}.png`
const gallery = (name: string) => [0, 1, 2].map(index => image(name, index))
const flush = async () => { await vi.advanceTimersByTimeAsync(16) }
const element = (id: string) => document.getElementById(id)!
const caption = (side: string) => document.querySelector<HTMLElement>(`[data-dsh-background-caption="${side}"]`)!
const active = (root: Element, marker: string) => [...root.querySelectorAll<HTMLElement>(`[${marker}]`)]
  .find(plane => plane.style.opacity !== '0')!

function bounds(id: string, x: number, y: number, width: number, height: number) {
  geometry.set(id, new DOMRect(x, y, width, height))
  element(id).getBoundingClientRect = () => geometry.get(id)!
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('Image', class { async decode() {} removeAttribute() {} })
  resized = []
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { resized.push(callback) }
    observe() {}
    unobserve() {}
    disconnect = disconnect
  })
  document.documentElement.setAttribute('data-windows-titlebar', '')
  document.documentElement.style.setProperty('--dsh-windows-titlebar-height', '40px')
  document.documentElement.style.setProperty('--dsw-specific-sidebar-fill', 'rgb(21,22,23)')
  document.body.innerHTML = '<div data-slot="root"><div id="frame" data-dsh-background-caption-frame="original" style="padding-top:40px;grid-template-columns:280px 468px 612px"><aside id="column"><div data-slot="sidebar"><section id="left"><button id="toggle" style="position:fixed;top:6px;left:12px;z-index:30">Toggle</button></section></div></aside><section id="center"><main data-slot="main"><div data-slot="main.conversation"><article id="chat">Conversation</article></div></main></section><div id="right-column"><div data-sidebar-right-session="session"><section id="right" data-sidebar-right-session="session" data-sidebar-right-panel="push" data-sidebar-right-open style="width:612px"><div id="dock" data-dockkit-host="dock"><section id="pane" data-dockkit-pane="pane" data-dockkit-content="guide" style="border-left:0.5px solid black"><button>Guide</button></section></div></section></div></div><div data-shell-overlay></div></div></div><span id="probe" style="position:fixed;visibility:hidden;pointer-events:none;background-color:var(--dsw-specific-sidebar-fill)!important;color:var(--dsw-alias-label-primary)"></span><span id="unrelated" style="position:fixed;visibility:hidden;pointer-events:none;background-color:rgb(44,45,46);color:var(--dsw-alias-label-primary)"></span><div data-windows-menu>Native menu</div>'
  bounds('frame', 0, 0, 1360, 900)
  bounds('column', 0, 40, 280, 860)
  bounds('left', 0, 40, 280, 860)
  bounds('right', 748, 40, 612, 860)
  bounds('dock', 748, 40, 612, 860)
  bounds('pane', 748, 40, 612, 860)
})

afterEach(() => {
  handle?.dispose(); handle = undefined
  vi.unstubAllGlobals(); vi.useRealTimers()
  document.body.innerHTML = ''
  document.documentElement.removeAttribute('data-windows-titlebar')
  document.documentElement.removeAttribute('data-fullscreen')
  document.documentElement.style.removeProperty('--dsh-windows-titlebar-height')
  document.documentElement.style.removeProperty('--dsw-specific-sidebar-fill')
  geometry.clear()
})

describe('Windows caption projection lifecycle', () => {
  it('shares sidebar scenes and current images while the middle uses global, with no additional carousel clock', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    handle = mountBackgrounds(document, normalizeConfig({
      fullscreen: { images: gallery('global'), interval: 1, transition: 0 },
      chat: { images: [image('chat', 0)] },
      sidebar: { images: gallery('sidebar'), interval: 2, transition: 0, size: 'contain', position: 'left top' },
    }))
    await vi.advanceTimersByTimeAsync(0)
    expect(element('left').querySelector<HTMLElement>(':scope > [data-dsh-background-layer]')!.style.top).toBe('-40px')
    expect(element('pane').querySelector<HTMLElement>(':scope > [data-dsh-background-layer]')!.style.top).toBe('-40px')
    expect(caption('left').style).toMatchObject({ left: '0px', width: '280px', height: '40px', pointerEvents: 'none' })
    expect(caption('left').querySelector<HTMLElement>('[data-dsh-background-caption-scene]')!.style.height).toBe('900px')
    expect(caption('right').style).toMatchObject({ left: '748.5px', width: '611.5px', height: '40px' })
    expect(caption('right').querySelector<HTMLElement>('[data-dsh-background-caption-scene]')!.style).toMatchObject({ width: '611.5px', height: '900px' })
    const left = active(caption('left'), 'data-dsh-background-caption-plane')
    const right = active(caption('right'), 'data-dsh-background-caption-plane')
    expect(left.style.backgroundImage).toContain('sidebar-0.png')
    expect(left.style.backgroundSize).toBe('contain')
    expect(left.style.backgroundPosition).toBe('left top')
    expect(right.style.backgroundImage).toContain('sidebar-2.png')
    expect(right.style.backgroundSize).toBe('auto 100%')
    expect(right.style.backgroundRepeat).toBe('no-repeat')
    expect(right.style.opacity).toBe(active(element('pane'), 'data-dsh-background-plane').style.opacity)
    expect(element('frame').getAttribute('data-dsh-background-caption-frame')).not.toBe('original')
    expect(document.querySelectorAll('[data-dsh-background-layer]')).toHaveLength(4)
    expect(vi.getTimerCount()).toBe(3)
    await vi.advanceTimersByTimeAsync(1000)
    const globalLayer = element('frame').querySelector(':scope > [data-dsh-background-layer="fullscreen"]')!
    expect(active(globalLayer, 'data-dsh-background-plane').style.backgroundImage).toContain('global-1.png')
    expect(left.style.backgroundImage).not.toContain('chat-0.png')
    await vi.advanceTimersByTimeAsync(1000)
    expect(active(caption('left'), 'data-dsh-background-caption-plane').style.backgroundImage).toContain('sidebar-1.png')
    expect(active(caption('right'), 'data-dsh-background-caption-plane').style.backgroundImage).toContain('sidebar-0.png')
    expect(vi.getTimerCount()).toBe(3)
  })

  it('preserves native controls, theme tokens and probe color, and restores its exact fill through head notifications', async () => {
    const probe = element('probe')
    const originalPriority = probe.style.getPropertyPriority('background-color')
    const originalGrid = element('frame').style.gridTemplateColumns
    const originalToggle = element('toggle').style.cssText
    const updates: string[] = []
    const appearance = new MutationObserver(() => updates.push(probe.style.backgroundColor))
    appearance.observe(document.head, { childList: true, subtree: true, characterData: true })
    handle = mountBackgrounds(document, normalizeConfig({ sidebar: { images: [image('sidebar', 0)] } }))
    await flush()
    expect(updates).toContain('transparent')
    expect(element('frame').getAttribute('data-dsh-background-caption-frame')).toBe('original')
    expect(caption('left').style.backgroundColor).toBe('var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-base, Canvas))')
    expect(caption('right').style.backgroundColor).toBe('var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-base, Canvas))')
    expect(probe.style.color).toBe('var(--dsw-alias-label-primary)')
    expect(document.documentElement.style.getPropertyValue('--dsw-specific-sidebar-fill')).toBe('rgb(21,22,23)')
    expect(element('unrelated').style.backgroundColor).toBe('rgb(44, 45, 46)')
    expect(element('toggle').style.cssText).toBe(originalToggle)
    expect(element('right').style.width).toBe('612px')
    expect(element('frame').style.gridTemplateColumns).toBe(originalGrid)
    handle.update(normalizeConfig({ enabled: false }))
    await flush()
    expect(document.querySelectorAll('[data-dsh-background-caption]')).toHaveLength(0)
    expect(probe.style.backgroundColor).toBe('var(--dsw-specific-sidebar-fill)')
    expect(probe.style.getPropertyPriority('background-color')).toBe(originalPriority)
    expect(updates.at(-1)).toBe('var(--dsw-specific-sidebar-fill)')
    handle.update(normalizeConfig({ fullscreen: { images: [image('global', 0)] } }))
    expect(probe.style.backgroundColor).toBe('transparent')
    handle.dispose()
    await flush()
    expect(probe.style.backgroundColor).toBe('var(--dsw-specific-sidebar-fill)')
    expect(probe.style.getPropertyPriority('background-color')).toBe(originalPriority)
    expect(element('frame').getAttribute('data-dsh-background-caption-frame')).toBe('original')
    expect(disconnect).toHaveBeenCalled()
    expect(document.querySelectorAll('[data-dsh-background-owner]')).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
    appearance.disconnect()
  })

  it('leaves ordinary Web untouched and follows late native markers and actual fullscreen padding', async () => {
    document.documentElement.removeAttribute('data-windows-titlebar')
    handle = mountBackgrounds(document, normalizeConfig({ sidebar: { images: [image('sidebar', 0)] } }))
    const layer = element('left').querySelector<HTMLElement>(':scope > [data-dsh-background-layer]')!
    expect(layer.style.top).toBe('')
    expect(document.querySelectorAll('[data-dsh-background-caption]')).toHaveLength(0)
    expect(element('probe').style.backgroundColor).toBe('var(--dsw-specific-sidebar-fill)')
    document.documentElement.setAttribute('data-windows-titlebar', '')
    document.documentElement.setAttribute('data-fullscreen', 'true')
    await flush()
    expect(caption('left')).toBeTruthy()
    expect(layer.style.top).toBe('-40px')
    element('frame').style.paddingTop = '0px'
    await flush()
    expect(layer.style.top).toBe('')
    expect(document.querySelectorAll('[data-dsh-background-caption]')).toHaveLength(0)
    expect(element('probe').style.backgroundColor).toBe('var(--dsw-specific-sidebar-fill)')
  })

  it('clips collapsed columns and resizes top panes while leaving lower panes and native geometry alone', async () => {
    const dock = document.createElement('div')
    dock.setAttribute('data-dockkit-host', 'dock')
    dock.innerHTML = '<section id="lower" data-dockkit-pane="lower" data-dockkit-content="lower-tab"></section>'
    element('right').append(dock)
    bounds('lower', 748, 500, 612, 400)
    bounds('pane', 748, 40, 612, 400)
    handle = mountBackgrounds(document, normalizeConfig({ sidebar: { images: gallery('sidebar'), interval: 1 } }))
    expect(document.querySelectorAll('[data-dsh-background-caption="right"]')).toHaveLength(1)
    expect(element('lower').querySelector<HTMLElement>('[data-dsh-background-layer]')!.style.top).toBe('')
    expect(caption('right').querySelector<HTMLElement>('[data-dsh-background-caption-scene]')!.style.height).toBe('440px')
    bounds('column', 0, 40, 100, 860)
    bounds('pane', 900, 40, 460, 500)
    for (const notify of resized) notify([], {} as ResizeObserver)
    await flush()
    expect(caption('left').style.width).toBe('100px')
    expect(caption('left').querySelector<HTMLElement>('[data-dsh-background-caption-scene]')!.style.width).toBe('280px')
    expect(caption('right').style.left).toBe('900.5px')
    expect(caption('right').querySelector<HTMLElement>('[data-dsh-background-caption-scene]')!.style.height).toBe('540px')
    expect(element('right').style.width).toBe('612px')
    element('right').removeAttribute('data-sidebar-right-open')
    await flush()
    expect(document.querySelectorAll('[data-dsh-background-caption="right"]')).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(1)
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    element('right').setAttribute('data-sidebar-right-open', '')
    await flush()
    expect(active(caption('right'), 'data-dsh-background-caption-plane').style.backgroundImage).toContain('sidebar-2.png')
    expect(vi.getTimerCount()).toBe(2)
  })

  it('cancels geometry animation sampling when backgrounds are disabled during a native dock transition', () => {
    const requested = vi.spyOn(window, 'requestAnimationFrame')
    const cancelled = vi.spyOn(window, 'cancelAnimationFrame')
    handle = mountBackgrounds(document, normalizeConfig({ sidebar: { images: gallery('sidebar'), interval: 1 } }))
    const transition = new Event('transitionrun', { bubbles: true })
    Object.defineProperty(transition, 'propertyName', { value: 'transform' })
    element('dock').dispatchEvent(transition)
    expect(requested).toHaveBeenCalledTimes(1)
    const frame = requested.mock.results[0]!.value
    handle.update(normalizeConfig({ enabled: false }))
    expect(cancelled).toHaveBeenCalledWith(frame)
    expect(vi.getTimerCount()).toBe(0)
    expect(document.querySelectorAll('[data-dsh-background-caption]')).toHaveLength(0)
  })
})

 it('isolates both sidebar wallpapers and removes the owned matte on disable, empty gallery and dispose', () => {
 const config = normalizeConfig({fullscreen:{images:gallery('global')},chat:{images:gallery('chat')},sidebar:{images:gallery('left'),opacity:0.3}})
 handle = mountBackgrounds(document, config)
 const layer = () => element('left').querySelector<HTMLElement>(':scope > [data-dsh-background-layer]')
 expect(layer()!.style.backgroundColor).toBe('var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-base, Canvas))')
 expect(caption('left').style.backgroundColor).toBe(layer()!.style.backgroundColor)
 expect(element('pane').querySelector<HTMLElement>(':scope > [data-dsh-background-layer]')!.style.backgroundColor).toBe(layer()!.style.backgroundColor)
 expect(caption('right').style.backgroundColor).toBe(layer()!.style.backgroundColor)
 expect(element('chat').querySelector<HTMLElement>(':scope > [data-dsh-background-layer]')!.style.backgroundColor).toBe('')
 handle.update(normalizeConfig({...config,sidebar:{...config.sidebar,images:[]}}))
 expect(layer()).toBeNull(); expect(document.querySelector('[data-dsh-background-caption="left"]')).toBeNull()
 handle.update(config); expect(layer()).not.toBeNull()
 handle.update(normalizeConfig({...config,enabled:false})); expect(layer()).toBeNull()
 handle.update(config); handle.dispose(); handle=undefined
 expect(document.querySelectorAll('[data-dsh-background-layer],[data-dsh-background-caption]')).toHaveLength(0)
 expect(element('frame').getAttribute('data-dsh-background-caption-frame')).toBe('original')
 })
