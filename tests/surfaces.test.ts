import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizeConfig } from '../src/config'
import { mountBackgrounds } from '../src/renderer'

let handle: ReturnType<typeof mountBackgrounds> | undefined
const selectors = { fullscreen: '#fullscreen', chat: '#chat', sidebar: '#sidebar' }
const img = (name: string, index: number) => `https://example.test/${name}-${index}.png`
const gallery = (name: string) => [0, 1, 2].map(index => img(name, index))
const active = (root: string) => {
  let element = document.querySelector(root)
  while (element) {
    const planes = [...element.querySelectorAll(':scope > [data-dsh-background-layer] [data-dsh-background-plane], :scope > [data-dockkit-host] [data-dsh-background-plane]')].filter(plane => (plane as HTMLElement).style.opacity !== '0')
    if (planes.length) return planes.map(plane => (plane as HTMLElement).style.backgroundImage).join(' ')
    element = element.parentElement
  }
  return ''
}
const flush = async () => { await vi.advanceTimersByTimeAsync(16) }
function openRight() { const right = document.querySelector('#right')!; right.setAttribute('data-sidebar-right-open', ''); right.removeAttribute('aria-hidden') }
function closeRight() { const right = document.querySelector('#right')!; right.removeAttribute('data-sidebar-right-open'); right.setAttribute('aria-hidden', 'true') }

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('Image', class { async decode() {} removeAttribute() {} })
  document.body.innerHTML = '<div id="fullscreen"><aside id="sidebar"><button>Left sidebar</button></aside><main id="chat"><div data-slot="conversation.view"><section id="trajectory" data-conversation-composer-overlay style="background-color:rgb(12,13,14)!important"><div id="trace-toolbar" role="toolbar" style="background-color:rgb(30,31,32)"><button id="trace-control" style="background-color:blue">Trace control</button></div><section><div id="trace-plot" style="background-color:rgb(33,34,35)"><span id="trace-bar" style="background-color:red">Bar</span></div></section><div id="trace-split" style="background-color:rgb(15,16,17)"><div data-trajectory-scroll><button>Trace row</button></div></div></section></div></main></div><div data-sidebar-right-session="session"><section id="right" data-sidebar-right-session="session" data-sidebar-right-panel="normal" aria-hidden="true"><div data-dockkit-host="dock"><div id="right-pane" data-dockkit-pane="pane" data-dockkit-content style="background-color:rgb(18,19,20)!important"><button id="right-control" style="background-color:blue">Right control</button></div></div></section></div>'
})
afterEach(() => { handle?.dispose(); handle = undefined; vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = '' })

function addAutomationPage(parent: Element = document.querySelector('#fullscreen')!) {
  const main = document.createElement('main')
  main.setAttribute('data-slot', 'main')
  main.innerHTML = '<section data-testid="task-manager-page" style="background-color:rgb(21,22,23)!important;display:flex;height:100%;overflow:hidden"><div><div style="overflow:auto"><div><input type="search" aria-label="Search tasks" style="background-color:rgb(24,25,26)"><button aria-pressed="true" style="background-color:rgb(27,28,29)">Active tasks</button><article style="background-color:rgb(30,31,32)">Task card</article></div></div></div><aside style="background-color:rgb(33,34,35);flex:0 0 47%"><div><textarea style="background-color:rgb(36,37,38)">Prompt</textarea><p role="status" style="background-color:rgb(39,40,41)">Notice</p><aside style="background-color:rgb(45,46,47)">Nested card</aside></div><footer style="background-color:rgb(42,43,44)"><button>Save changes</button></footer></aside></section>'
  parent.append(main)
  return main.querySelector<HTMLElement>('[data-testid="task-manager-page"]')!
}

describe('native automation page fullscreen background', () => {
  it('reveals the mounted global carousel without adding a page layer or changing controls', async () => {
    const page = addAutomationPage()
    const outside = addAutomationPage(document.body)
    const selected = page.querySelector<HTMLButtonElement>('button')!
    const onClick = vi.fn()
    selected.addEventListener('click', onClick)
    handle = mountBackgrounds(document, normalizeConfig({
      fullscreen: { images: gallery('fullscreen'), interval: 1, transition: 0 },
      chat: { images: [img('chat', 0)] },
    }), selectors)
    await vi.advanceTimersByTimeAsync(0)
    expect(getComputedStyle(page).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(page.style.getPropertyPriority('background-color')).toBe('important')
    expect(page.style.display).toBe('flex')
    expect(page.style.height).toBe('100%')
    expect(page.style.overflow).toBe('hidden')
    expect(page.style.opacity).toBe('')
    expect(getComputedStyle(page.querySelector<HTMLInputElement>('input')!).backgroundColor).toBe('rgb(24, 25, 26)')
    expect(getComputedStyle(selected).backgroundColor).toBe('rgb(27, 28, 29)')
    expect(selected.getAttribute('aria-pressed')).toBe('true')
    expect(getComputedStyle(page.querySelector<HTMLElement>('article')!).backgroundColor).toBe('rgb(30, 31, 32)')
    const detail = page.querySelector<HTMLElement>(':scope > aside')!
    expect(getComputedStyle(detail).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(detail.style.flex).toBe('0 0 47%')
    expect(getComputedStyle(detail.querySelector<HTMLTextAreaElement>('textarea')!).backgroundColor).toBe('rgb(36, 37, 38)')
    expect(getComputedStyle(detail.querySelector<HTMLElement>('[role="status"]')!).backgroundColor).toBe('rgb(39, 40, 41)')
    expect(getComputedStyle(detail.querySelector<HTMLElement>('footer')!).backgroundColor).toBe('rgb(42, 43, 44)')
    expect(getComputedStyle(detail.querySelector<HTMLElement>('aside')!).backgroundColor).toBe('rgb(45, 46, 47)')
    selected.click()
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(getComputedStyle(outside).backgroundColor).toBe('rgb(21, 22, 23)')
    expect(outside.style.getPropertyPriority('background-color')).toBe('important')
    expect(getComputedStyle(outside.querySelector<HTMLElement>(':scope > aside')!).backgroundColor).toBe('rgb(33, 34, 35)')
    expect(page.querySelectorAll('[data-dsh-background-layer]')).toHaveLength(0)
    expect(document.querySelectorAll('[data-dsh-background-layer="fullscreen"]')).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(1)
    const globalImage = () => [...document.querySelectorAll<HTMLElement>('#fullscreen > [data-dsh-background-layer="fullscreen"] [data-dsh-background-plane]')]
      .find(plane => plane.style.opacity !== '0')!.style.backgroundImage
    expect(globalImage()).toContain('fullscreen-0.png')
    await vi.advanceTimersByTimeAsync(1000)
    expect(globalImage()).toContain('fullscreen-1.png')
    expect(vi.getTimerCount()).toBe(1)
  })

  it.each([
    ['disabled global region', { fullscreen: { enabled: false, images: [img('fullscreen', 0)] } }],
    ['empty global gallery', { fullscreen: { images: [] } }],
    ['disabled plugin', { enabled: false, fullscreen: { images: [img('fullscreen', 0)] } }],
  ])('restores the original page fill when there is a %s, even with chat configured', (_name, next) => {
    const page = addAutomationPage()
    handle = mountBackgrounds(document, normalizeConfig({ fullscreen: { images: [img('fullscreen', 0)] } }), selectors)
    expect(getComputedStyle(page).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    handle.update(normalizeConfig({ ...next, chat: { images: [img('chat', 0)] } }))
    expect(page.style.backgroundColor).toBe('rgb(21, 22, 23)')
    expect(page.style.getPropertyPriority('background-color')).toBe('important')
    expect(page.querySelector<HTMLElement>(':scope > aside')!.style.backgroundColor).toBe('rgb(33, 34, 35)')
    expect(page.querySelector<HTMLElement>(':scope > aside')!.style.getPropertyPriority('background-color')).toBe('')
  })

  it('leaves the page fill intact when fullscreen is configured but has no mounted host', () => {
    const page = addAutomationPage()
    handle = mountBackgrounds(document, normalizeConfig({
      fullscreen: { images: [img('fullscreen', 0)] }, chat: { images: [img('chat', 0)] },
    }), { ...selectors, fullscreen: '#missing-fullscreen' })
    expect(page.style.backgroundColor).toBe('rgb(21, 22, 23)')
    expect(page.style.getPropertyPriority('background-color')).toBe('important')
    expect(document.querySelectorAll('[data-dsh-background-layer="fullscreen"]')).toHaveLength(0)
    expect(page.querySelector<HTMLElement>(':scope > aside')!.style.backgroundColor).toBe('rgb(33, 34, 35)')
  })

  it('handles navigation-created pages and restores their exact inline fill on removal and disposal', async () => {
    handle = mountBackgrounds(document, normalizeConfig({ fullscreen: { images: gallery('fullscreen'), interval: 1 } }), selectors)
    const page = addAutomationPage()
    await flush()
    expect(getComputedStyle(page).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    const detail = page.querySelector<HTMLElement>(':scope > aside')!
    detail.remove()
    await flush()
    expect(detail.style.backgroundColor).toBe('rgb(33, 34, 35)')
    page.append(detail)
    await flush()
    expect(getComputedStyle(detail).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    page.parentElement!.remove()
    await flush()
    expect(page.style.backgroundColor).toBe('rgb(21, 22, 23)')
    expect(page.style.getPropertyPriority('background-color')).toBe('important')
    expect(page.querySelector<HTMLElement>(':scope > aside')!.style.backgroundColor).toBe('rgb(33, 34, 35)')
    const reopened = addAutomationPage()
    await flush()
    expect(getComputedStyle(reopened).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(vi.getTimerCount()).toBe(1)
    handle.dispose()
    expect(reopened.style.backgroundColor).toBe('rgb(21, 22, 23)')
    expect(reopened.style.getPropertyPriority('background-color')).toBe('important')
    expect(reopened.querySelector<HTMLElement>(':scope > aside')!.style.backgroundColor).toBe('rgb(33, 34, 35)')
    expect(reopened.querySelector<HTMLElement>(':scope > aside')!.style.getPropertyPriority('background-color')).toBe('')
    expect(document.querySelectorAll('[data-dsh-background-layer], [data-dsh-background-styles]')).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('trajectory and independent right sidebar backgrounds', () => {
  it('prefers enabled chat imagery for trajectory and falls back to fullscreen when chat has no images or is disabled', async () => {
    handle = mountBackgrounds(document, normalizeConfig({ chat: { images: [img('chat', 0)], opacity: 0.4 }, fullscreen: { images: [img('fullscreen', 0)] } }), selectors)
    await vi.advanceTimersByTimeAsync(0)
    expect(active('#trajectory')).toContain('chat-0.png')
    expect(active('#trajectory')).not.toContain('fullscreen-0.png')
    expect(getComputedStyle(document.querySelector<HTMLElement>('#trace-toolbar')!).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(getComputedStyle(document.querySelector<HTMLElement>('#trace-plot')!).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(document.querySelector<HTMLElement>('#trace-control')!.style.backgroundColor).toBe('blue')
    expect(document.querySelector<HTMLElement>('#trace-bar')!.style.backgroundColor).toBe('red')
    handle.update(normalizeConfig({ chat: { images: [] }, fullscreen: { images: [img('fullscreen', 0)] } }))
    expect(active('#trajectory')).toContain('fullscreen-0.png')
    handle.update(normalizeConfig({ chat: { enabled: false, images: [img('chat', 0)] }, fullscreen: { images: [img('fullscreen', 0)] } }))
    expect(active('#trajectory')).toContain('fullscreen-0.png')
    handle.update(normalizeConfig({ enabled: false }))
    expect(document.querySelectorAll('#trajectory [data-dsh-background-layer]')).toHaveLength(0)
    expect(document.querySelector<HTMLElement>('#trajectory')!.style.backgroundColor).toBe('rgb(12, 13, 14)')
    expect(document.querySelector<HTMLElement>('#trajectory')!.style.getPropertyPriority('background-color')).toBe('important')
  })
  it('randomizes each right-open even for sequential config and keeps left sidebar image independent', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    handle = mountBackgrounds(document, normalizeConfig({ sidebar: { images: gallery('sidebar'), random: false, interval: 0, transition: 0 } }), selectors)
    expect(document.querySelectorAll('#right [data-dsh-background-layer]')).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(0)
    expect(active('#sidebar')).toContain('sidebar-0.png')
    openRight(); await flush()
    expect(active('#right')).toContain('sidebar-2.png')
    expect(active('#sidebar')).toContain('sidebar-0.png')
    closeRight(); await flush()
    expect(document.querySelectorAll('#right [data-dsh-background-layer]')).toHaveLength(0)
    vi.mocked(Math.random).mockReturnValue(0.4)
    openRight(); await flush()
    expect(active('#right')).toContain('sidebar-1.png')
    expect(active('#sidebar')).toContain('sidebar-0.png')
    document.querySelector('#right')!.parentElement!.setAttribute('hidden', '')
    await flush()
    expect(document.querySelectorAll('#right [data-dsh-background-layer]')).toHaveLength(0)
  })
  it('starts right carousel at opening time, stops it on close, and preserves shared per-image opacity and blur', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    handle = mountBackgrounds(document, normalizeConfig({ sidebar: { images: gallery('sidebar'), random: false, interval: 1, transition: 0, styles: [{}, {}, { opacity: 0.23, size: 'contain', position: 'left top', blur: 2 }] } }), selectors)
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(400)
    openRight(); await flush()
    expect(active('#right')).toContain('sidebar-2.png')
    const plane = [...document.querySelectorAll<HTMLElement>('#right [data-dsh-background-plane]')].find(element => element.style.opacity !== '0')!
    expect(plane.style.opacity).toBe('0.23')
    expect(plane.style.backgroundSize).toBe('auto 100%')
    expect(plane.style.backgroundPosition).toBe('center center')
    expect(plane.style.filter).toContain('2px')
    await vi.advanceTimersByTimeAsync(600)
    expect(active('#sidebar')).toContain('sidebar-1.png')
    expect(active('#right')).toContain('sidebar-2.png')
    await vi.advanceTimersByTimeAsync(416)
    expect(active('#right')).toContain('sidebar-0.png')
    expect(getComputedStyle(document.querySelector<HTMLElement>('#right-pane')!).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    closeRight(); await flush()
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(600)
    expect(active('#sidebar')).toContain('sidebar-2.png')
    handle.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('applies independent right layout on update while retaining its image and left per-image layout', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const sidebar = {
      images: gallery('sidebar'), random: false, interval: 0, transition: 0,
      size: '80% auto', position: 'left bottom',
      styles: [{ size: 'contain', position: 'left top' }, {}, { size: '40% auto', position: 'right top', opacity: 0.23, blur: 2 }],
    }
    handle = mountBackgrounds(document, normalizeConfig({ sidebar }), selectors)
    openRight(); await flush()
    const currentPlane = (root: string) => [...document.querySelectorAll<HTMLElement>(`${root} [data-dsh-background-plane]`)]
      .find(element => element.style.opacity !== '0')!
    expect(currentPlane('#sidebar').style.backgroundSize).toBe('contain')
    expect(currentPlane('#sidebar').style.backgroundPosition).toBe('left top')
    expect(currentPlane('#right').style.backgroundSize).toBe('auto 100%')
    expect(currentPlane('#right').style.backgroundPosition).toBe('center center')
    const calls = random.mock.calls.length
    handle.update(normalizeConfig({ sidebar: { ...sidebar, right: { size: '120% auto', position: 'right bottom' } } }))
    expect(active('#right')).toContain('sidebar-2.png')
    expect(random.mock.calls).toHaveLength(calls)
    expect(currentPlane('#right').style.backgroundSize).toMatch(/^120%(?: auto)?$/)
    expect(currentPlane('#right').style.backgroundPosition).toBe('right bottom')
    expect(currentPlane('#right').style.opacity).toBe('0.23')
    expect(currentPlane('#right').style.filter).toContain('2px')
    expect(currentPlane('#sidebar').style.backgroundSize).toBe('contain')
    expect(currentPlane('#sidebar').style.backgroundPosition).toBe('left top')
    handle.update(normalizeConfig({ sidebar }))
    expect(active('#right')).toContain('sidebar-2.png')
    expect(currentPlane('#right').style.backgroundSize).toBe('auto 100%')
    expect(currentPlane('#right').style.backgroundPosition).toBe('center center')
  })

  it('keeps right layers within new and resized dock panes without changing native panel sizing', async () => {
    openRight()
    const right = document.querySelector<HTMLElement>('#right')!
    right.style.width = '612px'
    const pane = document.querySelector<HTMLElement>('#right-pane')!
    pane.style.height = '900px'
    handle = mountBackgrounds(document, normalizeConfig({ sidebar: { images: [img('sidebar', 0)], size: 'contain', position: 'left top' } }), selectors)
    const second = document.createElement('section')
    second.setAttribute('data-dockkit-pane', 'second')
    second.setAttribute('data-dockkit-content', 'second-tab')
    second.style.width = '306px'
    second.style.height = '700px'
    const dock = document.createElement('div')
    dock.setAttribute('data-dockkit-host', 'dock')
    dock.append(second)
    right.append(dock)
    await flush()
    expect(right.style.width).toBe('612px')
    expect(right.getAttribute('data-sidebar-right-panel')).toBe('normal')
    expect(second.style.width).toBe('306px')
    expect(second.style.height).toBe('700px')
    const layer = second.querySelector<HTMLElement>(':scope > [data-dsh-background-layer]')!
    const plane = layer.querySelector<HTMLElement>('[data-dsh-background-plane]')!
    expect(getComputedStyle(layer).position).toBe('absolute')
    expect(getComputedStyle(layer).inset).toBe('0px')
    expect(plane.style.backgroundSize).toBe('auto 100%')
    expect(plane.style.backgroundPosition).toBe('center center')
    second.style.width = '400px'
    second.style.height = '500px'
    await flush()
    expect(second.querySelector(':scope > [data-dsh-background-layer]')).toBe(layer)
    expect(second.style.width).toBe('400px')
    expect(second.style.height).toBe('500px')
    expect(getComputedStyle(layer).position).toBe('absolute')
    expect(getComputedStyle(layer).inset).toBe('0px')
    handle.dispose()
    expect(second.style.width).toBe('400px')
    expect(second.style.height).toBe('500px')
    expect(second.querySelector('[data-dsh-background-layer]')).toBeNull()
    expect(second.style.position).toBe('')
    expect(second.style.isolation).toBe('')
  })
  it('removes right imagery on missing gallery and restores precise surfaces and controls on disposal', async () => {
    openRight()
    handle = mountBackgrounds(document, normalizeConfig({ sidebar: { images: [img('sidebar', 0)] }, chat: { images: [img('chat', 0)] } }), selectors)
    await vi.advanceTimersByTimeAsync(0)
    expect(active('#right')).toContain('sidebar-0.png')
    expect(document.querySelector<HTMLElement>('#right-control')!.style.backgroundColor).toBe('blue')
    handle.update(normalizeConfig({ sidebar: { images: [] }, chat: { images: [img('chat', 0)] } }))
    expect(document.querySelectorAll('#right [data-dsh-background-layer]')).toHaveLength(0)
    handle.dispose()
    expect(document.querySelectorAll('[data-dsh-background-layer], [data-dsh-background-styles]')).toHaveLength(0)
    expect(document.querySelector<HTMLElement>('#right-pane')!.style.backgroundColor).toBe('rgb(18, 19, 20)')
    expect(document.querySelector<HTMLElement>('#right-pane')!.style.getPropertyPriority('background-color')).toBe('important')
    expect(document.querySelector<HTMLElement>('#trajectory')!.style.backgroundColor).toBe('rgb(12, 13, 14)')
    expect(document.querySelector<HTMLElement>('#trace-split')!.style.backgroundColor).toBe('rgb(15, 16, 17)')
  })
})
