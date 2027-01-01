import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizeConfig } from '../src/config'
import { mountBackgrounds } from '../src/renderer'

const names = ['fullscreen', 'chat', 'sidebar'] as const
const selectors = Object.fromEntries(names.map(name => [name, `#${name}`]))
let handle: ReturnType<typeof mountBackgrounds> | undefined
const image = (region: string, index: number) => `https://example.test/${region}-${index}.png`
const activeImages = (region: string) => [...document.querySelectorAll(`#${region} [data-dsh-background-plane]`)]
  .filter(node => (node as HTMLElement).style.opacity !== '0')
  .map(node => (node as HTMLElement).style.backgroundImage).join(' ')

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('Image', class { async decode() {} removeAttribute() {} })
  document.body.innerHTML = names.map(name => `<section id="${name}"><button>original content</button></section>`).join('')
})
afterEach(() => { handle?.dispose(); handle = undefined; vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = '' })

describe('background lifecycle and independently scheduled images', () => {
  it('random playback changes the visible image and global disable stops every region', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const config = normalizeConfig({ chat: { enabled: true, images: [image('chat', 0), image('chat', 1), image('chat', 2)], random: true, interval: 1, transition: 0 } })
    handle = mountBackgrounds(document, config, selectors)
    await vi.advanceTimersByTimeAsync(0)
    const initial = activeImages('chat')
    await vi.advanceTimersByTimeAsync(1000)
    expect(activeImages('chat')).not.toBe(initial)
    handle.update(normalizeConfig({ ...config, enabled: false }))
    expect(document.querySelectorAll('[data-dsh-background-layer]')).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('makes opaque Harness structural surfaces transparent and restores their precise inline colors', () => {
    document.body.innerHTML = '<div id="fullscreen" style="background-color:rgb(10, 20, 30)"><div style="background-color:rgb(40, 50, 60)"><div data-slot="sidebar"><section style="background-color:rgb(70, 80, 90)!important"><button style="background-color:blue">Control</button></section></div></div></div>'
    const surface = document.querySelector<HTMLElement>('[data-slot="sidebar"] > section')!
    handle = mountBackgrounds(document, normalizeConfig({ fullscreen: { enabled: true, images: [image('fullscreen', 0)] } }), selectors)
    expect(getComputedStyle(surface).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(surface.querySelector<HTMLElement>('button')!.style.backgroundColor).toBe('blue')
    handle.dispose()
    expect(surface.style.backgroundColor).toBe('rgb(70, 80, 90)')
    expect(surface.style.getPropertyPriority('background-color')).toBe('important')
    expect(document.querySelector<HTMLElement>('#fullscreen')!.style.backgroundColor).toBe('rgb(10, 20, 30)')
  })

  it('keeps all three backgrounds present and advances each at its own interval', async () => {
    const config = normalizeConfig(Object.fromEntries(names.map((name, index) => [name, {
      enabled: true, images: [image(name, 0), image(name, 1)], interval: index === 3 ? 0 : index + 1, transition: 0,
    }])))
    handle = mountBackgrounds(document, config, selectors)
    expect(document.querySelectorAll('[data-dsh-background-layer]')).toHaveLength(3)
    expect(document.querySelectorAll('button')).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(1000)
    expect(activeImages('fullscreen')).toContain('fullscreen-1.png')
    expect(activeImages('chat')).toContain('chat-0.png')
    expect(activeImages('sidebar')).toContain('sidebar-0.png')
    await vi.advanceTimersByTimeAsync(1000)
    expect(activeImages('chat')).toContain('chat-1.png')
    await vi.advanceTimersByTimeAsync(1000)
    expect(activeImages('sidebar')).toContain('sidebar-1.png')
    await vi.advanceTimersByTimeAsync(10000)

  })

  it('applies per-image opacity to image planes while preserving foreground content', async () => {
    handle = mountBackgrounds(document, normalizeConfig({ chat: {
      enabled: true, images: [image('chat', 0)], opacity: 0.5,
      styles: [{ opacity: 0.2, size: 'contain', position: 'left top', blur: 3 }],
    } }), selectors)
    await vi.advanceTimersByTimeAsync(0)
    const plane = document.querySelector('#chat [data-dsh-background-plane]') as HTMLElement
    expect(plane.style.opacity).toBe('0.2')
    expect(plane.style.backgroundSize).toBe('contain')
    expect(plane.style.backgroundPosition).toBe('left top')
    expect(plane.style.filter).toContain('3px')
    expect(document.querySelector<HTMLElement>('#chat')!.style.opacity).toBe('')
    expect(document.querySelector<HTMLElement>('#chat button')!.style.opacity).toBe('')
  })

  it('reattaches after an SPA replaces a host and never duplicates its layer', async () => {
    handle = mountBackgrounds(document, normalizeConfig({ chat: { enabled: true, images: [image('chat', 0)] } }), selectors)
    document.querySelector('#chat')!.outerHTML = '<section id="chat"><button>new content</button></section>'
    await vi.waitFor(() => expect(document.querySelectorAll('#chat [data-dsh-background-layer]')).toHaveLength(1))
    document.querySelector('#chat')!.append(document.createElement('p'))
    await Promise.resolve()
    expect(document.querySelectorAll('#chat [data-dsh-background-layer]')).toHaveLength(1)
  })

  it('updates images, stops timers at interval zero, and completely restores hosts on disposal', async () => {
    const host = document.querySelector<HTMLElement>('#chat')!
    host.style.position = 'absolute'
    host.style.isolation = 'auto'
    handle = mountBackgrounds(document, normalizeConfig({ chat: {
      enabled: true, images: [image('chat', 0), image('chat', 1)], interval: 1, transition: 0,
    } }), selectors)
    handle.update(normalizeConfig({ chat: { enabled: true, images: [image('new', 0), image('new', 1)], interval: 0 } }))
    await vi.advanceTimersByTimeAsync(10000)
    expect(activeImages('chat')).toContain('new-0.png')
    expect(activeImages('chat')).not.toContain('new-1.png')
    handle.dispose()
    expect(vi.getTimerCount()).toBe(0)
    expect(document.querySelectorAll('[data-dsh-background-layer], [data-dsh-background-styles]')).toHaveLength(0)
    expect(host.style.position).toBe('absolute')
    expect(host.style.isolation).toBe('auto')
    host.append(document.createElement('p'))
    await Promise.resolve()
    expect(document.querySelectorAll('[data-dsh-background-layer]')).toHaveLength(0)
  })
})



describe('official settings portal transparency', () => {
  function portal() {
    const overlay = document.createElement('div')
    overlay.setAttribute('role', 'presentation')
    overlay.innerHTML = '<div aria-hidden="true" style="background-color:rgba(0,0,0,.24);backdrop-filter:blur(5px)"></div><div data-shortcut-modal="settings" role="dialog" style="background-color:rgb(240,241,242)!important;--dsw-alias-settings-card-fill:rgb(220,221,222)"><nav><button style="background-color:blue;color:white">Models</button></nav><div><input value="readable"></div></div>'
    document.body.append(overlay)
    return { overlay, panel: overlay.lastElementChild as HTMLElement, mask: overlay.firstElementChild as HTMLElement }
  }
  it.each(names)('only changes built-in Settings for actually mounted %s imagery and restores exact originals', name => {
    const { panel, mask } = portal()
    const unrelated = document.createElement('div')
    unrelated.setAttribute('role', 'dialog')
    unrelated.style.backgroundColor = 'red'
    document.body.append(unrelated)
    handle = mountBackgrounds(document, normalizeConfig({ [name]: { enabled: true, images: [image(name, 0)] } }), selectors)
    expect(panel.style.backgroundColor).toContain('color-mix')
    expect(panel.style.opacity).toBe('')
    expect(panel.querySelector('button')!.style.backgroundColor).toBe('blue')
    expect(panel.querySelector('button')!.style.opacity).toBe('')
    expect(getComputedStyle(mask).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(getComputedStyle(mask).backdropFilter).toBe('none')
    expect(unrelated.style.backgroundColor).toBe('red')
    handle.update(normalizeConfig({ enabled: false }))
    expect(panel.style.backgroundColor).toBe('rgb(240, 241, 242)')
    expect(panel.style.getPropertyPriority('background-color')).toBe('important')
    expect(panel.style.getPropertyValue('--dsw-alias-settings-card-fill')).toBe('rgb(220,221,222)')
    expect(mask.style.backdropFilter).toBe('blur(5px)')
    expect(mask.style.backgroundColor).toBe('rgba(0, 0, 0, 0.24)')
  })
  it('does not tint no-image regions or unmatched image hosts', () => {
    const { panel } = portal()
    handle = mountBackgrounds(document, normalizeConfig({ chat: { enabled: true, images: [] } }), selectors)
    expect(panel.style.backgroundColor).toBe('rgb(240, 241, 242)')
    document.querySelector('#chat')!.remove()
    handle.update(normalizeConfig({ chat: { images: [image('chat', 0)] } }))
    expect(panel.style.backgroundColor).toBe('rgb(240, 241, 242)')
  })
  it('observes late-created and reopened portals and stops rewriting them on dispose', async () => {
    handle = mountBackgrounds(document, normalizeConfig({ sidebar: { images: [image('sidebar', 0)] } }), selectors)
    const first = portal()
    await vi.waitFor(() => expect(first.panel.style.backgroundColor).toContain('color-mix'))
    first.overlay.remove()
    const reopened = portal()
    await vi.waitFor(() => expect(reopened.panel.style.backgroundColor).toContain('color-mix'))
    handle.dispose()
    expect(reopened.panel.style.backgroundColor).toBe('rgb(240, 241, 242)')
    const afterDispose = portal()
    await Promise.resolve()
    expect(afterDispose.panel.style.backgroundColor).toBe('rgb(240, 241, 242)')
  })
})

it.each(['fullscreen', 'sidebar'])('reveals the session workspace through %s imagery and restores only its local fill', name => {
  document.body.innerHTML = '<div id="fullscreen"><aside id="sidebar"><div data-slot="sidebar.workspaces"><section id="workspace" style="background-color:rgb(25,30,35);--dsw-specific-sidebar-fill:rgb(10,11,12)!important;overflow-y:auto"><button style="background-color:blue;border:1px solid red">Selected session</button></section></div><footer id="account" style="background-color:rgb(50,51,52)">Account</footer></aside></div><main id="chat"></main>'
  const workspace = document.querySelector<HTMLElement>('#workspace')!
  const account = document.querySelector<HTMLElement>('#account')!
  handle = mountBackgrounds(document, normalizeConfig({ [name]: { images: [image(name, 0)] } }), selectors)
  expect(getComputedStyle(workspace).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  expect(workspace.style.getPropertyValue('--dsw-specific-sidebar-fill')).toBe('transparent')
  expect(workspace.style.overflowY).toBe('auto')
  expect(workspace.querySelector('button')!.style.backgroundColor).toBe('blue')
  expect(workspace.querySelector('button')!.style.border).toBe('1px solid red')
  expect(account.style.backgroundColor).toBe('rgb(50, 51, 52)')
  expect(account.style.getPropertyValue('--dsw-specific-sidebar-fill')).toBe('')
  handle.update(normalizeConfig({ enabled: false }))
  expect(workspace.style.backgroundColor).toBe('rgb(25, 30, 35)')
  expect(workspace.style.getPropertyValue('--dsw-specific-sidebar-fill')).toBe('rgb(10,11,12)')
  expect(workspace.style.getPropertyPriority('--dsw-specific-sidebar-fill')).toBe('important')
  handle.update(normalizeConfig({ [name]: { images: [image(name, 0)] } }))
  handle.dispose()
  expect(workspace.style.getPropertyValue('--dsw-specific-sidebar-fill')).toBe('rgb(10,11,12)')
})

it('suppresses underlying main foreground only while Settings is open and restores on close, disable and dispose', async () => {
  document.body.innerHTML = '<div id="fullscreen"><aside id="sidebar"><button>Sidebar</button></aside><main data-slot="main" style="visibility:visible!important"><div id="chat"><form><input value="underlying form"></form></div></main></div>'
  const main = document.querySelector<HTMLElement>('[data-slot="main"]')!
  handle = mountBackgrounds(document, normalizeConfig({ fullscreen: { images: [image('fullscreen', 0)] }, chat: { images: [image('chat', 0)] } }), selectors)
  expect(main.style.visibility).toBe('visible')
  const overlay = document.createElement('div')
  overlay.setAttribute('role', 'presentation')
  overlay.innerHTML = '<div aria-hidden="true"></div><div data-shortcut-modal="settings" role="dialog"><button>Models</button></div>'
  document.body.append(overlay)
  await vi.waitFor(() => expect(main.style.visibility).toBe('hidden'))
  expect(document.querySelector<HTMLElement>('#sidebar')!.style.visibility).toBe('')
  expect((overlay.lastElementChild as HTMLElement).style.opacity).toBe('')
  overlay.remove()
  await vi.waitFor(() => expect(main.style.visibility).toBe('visible'))
  document.body.append(overlay)
  await vi.waitFor(() => expect(main.style.visibility).toBe('hidden'))
  handle.update(normalizeConfig({ enabled: false }))
  expect(main.style.visibility).toBe('visible')
  expect(main.style.getPropertyPriority('visibility')).toBe('important')
  handle.update(normalizeConfig({ fullscreen: { images: [image('fullscreen', 0)] } }))
  expect(main.style.visibility).toBe('hidden')
  handle.dispose()
  expect(main.style.visibility).toBe('visible')
})
