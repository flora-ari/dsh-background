import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { normalizeConfig } from '../src/config'
import { mountBackgrounds, type BackgroundController } from '../src/renderer'
import type { ImageLease } from '../src/ports'

const gallery = ['idb://one', 'idb://two', 'idb://three']
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
const active = (host = '#chat') => [...document.querySelectorAll<HTMLElement>(`${host} [data-dsh-background-plane]`)]
  .filter(node => node.style.opacity !== '0').map(node => node.style.backgroundImage).join(' ')
const decode = vi.fn<(url: string) => Promise<void>>()
const onFailure = vi.fn()
const releases: ReturnType<typeof vi.fn>[] = []
const acquire = vi.fn(async (source: string): Promise<ImageLease> => {
  const release = vi.fn()
  releases.push(release)
  return { url: `blob:https://example.test/${source.slice(6)}`, release }
})
const options = { media: { acquire }, onFailure }
let player: BackgroundController

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('Image', class {
    src = ''
    decode() { return decode(this.src) }
    removeAttribute() { this.src = '' }
  })
  releases.length = 0
  decode.mockReset().mockResolvedValue(undefined)
  document.body.innerHTML = '<div id="chat" data-dsh-background-region="chat"><div data-chat-node-key="a">Hello</div></div>'
})
afterEach(() => {
  player?.dispose()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  document.body.replaceChildren()
})

it('commits only decoded current requests, releases stale leases and keeps the previous plane until the fade ends', async () => {
  const slow = deferred<void>()
  const latest = deferred<void>()
  decode.mockResolvedValueOnce(undefined).mockReturnValueOnce(slow.promise).mockReturnValueOnce(latest.promise)
  player = mountBackgrounds(document, normalizeConfig({ chat: { images: gallery, transition: .5 } }), {}, options)
  expect(active()).toBe('')
  await tick()
  expect(active()).toContain('/one')
  player.next('chat')
  await tick()
  expect(active()).toContain('/one')
  player.next('chat')
  await tick()
  expect(releases[1]).toHaveBeenCalledOnce()
  latest.resolve()
  await tick()
  expect(active()).toContain('/three')
  slow.reject(new Error('stale'))
  await tick(499)
  expect(active()).toContain('/three')
  expect(onFailure).not.toHaveBeenCalledWith(gallery[1], true)
  expect(releases[0]).not.toHaveBeenCalled()
  await tick(1)
  expect(releases[0]).toHaveBeenCalledOnce()
  expect(document.querySelector('[data-dsh-background-plane="0"]')?.getAttribute('style')).not.toContain('/one')
  player.dispose()
  for (const release of releases) expect(release).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('limits failure traversal to each distinct source and reports recovery on a later selection', async () => {
  decode.mockRejectedValue(new Error('bad image'))
  const config = normalizeConfig({ chat: { images: [...gallery, gallery[0]], interval: 1 } })
  player = mountBackgrounds(document, config, {}, options)
  await tick(5000)
  expect(acquire).toHaveBeenCalledTimes(3)
  for (const source of gallery) expect(onFailure).toHaveBeenCalledWith(source, true)
  for (const release of releases) expect(release).toHaveBeenCalledOnce()
  expect(active()).toBe('')
  decode.mockResolvedValueOnce(undefined)
  player.select('chat', 1)
  await tick()
  expect(active()).toContain('/two')
  expect(onFailure).toHaveBeenCalledWith(gallery[1], false)
  player.next('chat')
  await tick()
  expect(active()).toContain('/two')
  expect(acquire).toHaveBeenCalledTimes(6)
})

it('skips an unresponsive remote image and a missing local image without losing the current image', async () => {
  const remote = 'https://example.test/hung.png'
  decode.mockResolvedValueOnce(undefined).mockReturnValueOnce(new Promise(() => {}))
  player = mountBackgrounds(document, normalizeConfig({ chat: { images: [gallery[0], remote, gallery[1], gallery[2]] } }), {}, options)
  await tick()
  acquire.mockRejectedValueOnce(new Error('missing'))
  player.next('chat')
  await tick(14_999)
  expect(active()).toContain('/one')
  await tick(1)
  expect(active()).toContain('/three')
  expect(onFailure).toHaveBeenCalledWith(remote, true)
  expect(onFailure).toHaveBeenCalledWith(gallery[1], true)
})

it('releases acquisitions that finish after removal, empty galleries, disable and disposal', async () => {
  const slow = deferred<ImageLease>()
  const release = vi.fn()
  const config = normalizeConfig({ chat: { images: gallery, interval: 1 } })
  acquire.mockReturnValueOnce(slow.promise)
  player = mountBackgrounds(document, config, {}, options)
  player.update(normalizeConfig({ chat: { images: [] } }))
  slow.resolve({ url: 'blob:stale', release })
  await tick()
  expect(release).toHaveBeenCalledOnce()
  expect(decode).not.toHaveBeenCalled()
  expect(acquire).toHaveBeenCalledTimes(1)
  player.update(config)
  await tick()
  player.select('chat', 1)
  await tick()
  player.update(normalizeConfig({ chat: { images: [gallery[2]] } }))
  await tick()
  expect(releases[0]).toHaveBeenCalledOnce()
  expect(releases[1]).toHaveBeenCalledOnce()
  player.update(normalizeConfig({ enabled: false }))
  expect(releases[2]).toHaveBeenCalledOnce()
  player.update(config)
  await tick()
  document.querySelector('#chat')!.remove()
  await tick(16)
  expect(releases[3]).toHaveBeenCalledOnce()
  player.dispose()
  expect(vi.getTimerCount()).toBe(0)
})

it('resumes remaining time only after both visibility and manual pause allow playback', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const config = normalizeConfig({ chat: { images: gallery, interval: 1, transition: 0 } })
  player = mountBackgrounds(document, config, {}, options)
  await tick(400)
  hidden.mockReturnValue(true)
  document.dispatchEvent(new Event('visibilitychange'))
  player.setPaused(true)
  await tick(1000)
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await tick(1000)
  expect(active()).toContain('/one')
  player.setPaused(false)
  await tick(599)
  expect(active()).toContain('/one')
  await tick(1)
  expect(active()).toContain('/two')
  player.setPaused(true)
  player.next('fullscreen')
  await tick(2000)
  expect(active()).toContain('/three')
  expect(vi.getTimerCount()).toBe(0)
})

it('cancels auto-decode when the interval is set to zero but leaves manual playback available', async () => {
  const pending = deferred<void>()
  decode.mockResolvedValueOnce(undefined).mockReturnValueOnce(pending.promise)
  const config = normalizeConfig({ chat: { images: gallery, transition: 0, interval: 1 } })
  player = mountBackgrounds(document, config, {}, options)
  await tick(1000)
  expect(decode).toHaveBeenCalledTimes(2)
  player.update({ ...config, chat: { ...config.chat, interval: 0 } })
  pending.resolve()
  await tick(5000)
  expect(releases[1]).toHaveBeenCalledOnce()
  expect(active()).toContain('/one')
  player.next('chat')
  await tick()
  expect(active()).toContain('/two')
  expect(vi.getTimerCount()).toBe(0)
})

it('falls back from short galleries; left selection does not change either right pane or restart its clock', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(.99)
  document.body.insertAdjacentHTML('beforeend', `<aside id="left" data-dsh-background-region="sidebar"></aside>
    <div id="right" data-sidebar-right-panel data-sidebar-right-session data-sidebar-right-open>
      <div data-dockkit-host="dock"><div data-dockkit-pane></div><div data-dockkit-pane></div></div>
    </div>`)
  const config = normalizeConfig({ chat: { images: [gallery[0]] }, sidebar: { images: gallery, interval: 1, transition: 0 } })
  player = mountBackgrounds(document, config, {}, options)
  await tick(400)
  expect(acquire).toHaveBeenCalledTimes(3)
  player.next('chat')
  await tick()
  expect(active('#left')).toContain('/two')
  expect(active('#right').match(/\/three/g)).toHaveLength(2)
  player.select('sidebar', 0)
  await tick(600)
  expect(active('#right').match(/\/one/g)).toHaveLength(2)
  expect(active('#left')).toContain('/one')
  player.update(normalizeConfig({ sidebar: { ...config.sidebar, interval: 0 } }))
  await tick(5000)
  expect(active('#left')).toContain('/one')
  expect(active('#right').match(/\/one/g)).toHaveLength(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('leaves no styles, observers or event listeners when disabled and resumes with the same user pause', async () => {
  const observe = vi.spyOn(MutationObserver.prototype, 'observe')
  const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect')
  const resized = vi.fn()
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect = resized })
  const docOn = vi.spyOn(document, 'addEventListener')
  const docOff = vi.spyOn(document, 'removeEventListener')
  const winOn = vi.spyOn(window, 'addEventListener')
  const winOff = vi.spyOn(window, 'removeEventListener')
  const config = normalizeConfig({ chat: { images: gallery, transition: 0, interval: 1 } })
  const disabled = { ...config, enabled: false }
  player = mountBackgrounds(document, disabled, {}, options)
  expect(observe).not.toHaveBeenCalled()
  expect(document.querySelector('[data-dsh-background-styles]')).toBeNull()
  player.update(config)
  player.setPaused(true)
  await tick()
  disconnect.mockClear()
  player.update(disabled)
  expect(disconnect).toHaveBeenCalledOnce()
  expect(resized).toHaveBeenCalledTimes(2)
  expect(document.querySelector('[data-dsh-background-owner],[data-dsh-background-chat]')).toBeNull()
  for (const key of ['visibilitychange', 'scroll', 'transitionrun', 'transitionend', 'transitioncancel']) {
    const registered = docOn.mock.calls.find(([name]) => name === key)!
    expect(docOff).toHaveBeenCalledWith(...registered)
  }
  expect(winOff).toHaveBeenCalledWith(...winOn.mock.calls.find(([name]) => name === 'resize')!)
  expect(vi.getTimerCount()).toBe(0)
  player.update(config)
  await tick(1000)
  expect(active()).toContain('/one')
  player.setPaused(false)
  await tick(1000)
  expect(active()).toContain('/two')
})

it('matches and restores an important trajectory ancestor when its scroll child appears late', async () => {
  const chat = document.getElementById('chat')!
  chat.innerHTML = '<div data-slot="conversation.view"><section data-conversation-composer-overlay style="background-color:navy!important"><div></div></section></div>'
  const trajectory = chat.querySelector('section')!
  player = mountBackgrounds(document, normalizeConfig({ chat: { images: gallery } }), {}, options)
  expect(trajectory.style.backgroundColor).toBe('navy')
  const scroll = document.createElement('div')
  scroll.setAttribute('data-trajectory-scroll', '')
  trajectory.firstElementChild!.append(scroll)
  await tick(16)
  expect(getComputedStyle(trajectory).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  scroll.remove()
  await tick(16)
  expect(trajectory.style.backgroundColor).toBe('navy')
  expect(trajectory.style.getPropertyPriority('background-color')).toBe('important')
})

it('realigns a moved composer and menu once per frame without rescanning the document', async () => {
  const chat = document.getElementById('chat')!
  chat.insertAdjacentHTML('beforeend', `<div data-composer-seat data-conversation-region="composer">
    <div data-composer-card><button>+</button><section data-trigger-menu data-menu-material></section></div>
  </div>`)
  player = mountBackgrounds(document, normalizeConfig({ chat: { images: gallery } }), {}, options)
  await tick()
  const clips = [...chat.querySelectorAll<HTMLElement>('[data-dsh-composer-background]')]
  expect(clips).toHaveLength(2)
  const measure = vi.spyOn(chat.querySelector('[data-dsh-background-layer]')!, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(10, 21, 350, 500))
  clips.forEach((clip, i) => vi.spyOn(clip, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 50 + i * 15, 100, 60)))
  const scans = vi.spyOn(document, 'querySelectorAll')
  const message = chat.querySelector('[data-chat-node-key]')!
  message.textContent = 'streaming text'
  await tick(16)
  expect(measure).not.toHaveBeenCalled()
  const code = document.createElement('code')
  message.append(code)
  chat.prepend(code)
  await tick(16)
  expect(scans).not.toHaveBeenCalled()
  expect(measure).toHaveBeenCalledOnce()
  clips.forEach((clip, i) => expect(clip.querySelector<HTMLElement>('[data-dsh-composer-scene]')!.style.top).toBe(`${-29 - i * 15}px`))
})

it('reclassifies a plugin card that changes from a neutral background to semantic color', async () => {
  document.getElementById('chat')!.insertAdjacentHTML('beforeend', '<div data-dsh-plugin><section style="background-color:gray;border-radius:10px"><span>Preview</span></section></div>')
  const card = document.querySelector('section')!
  player = mountBackgrounds(document, normalizeConfig({ chat: { images: gallery } }), {}, options)
  expect(getComputedStyle(card).backdropFilter).toBe('blur(6px)')
  card.style.backgroundColor = 'red'
  await tick(16)
  expect(getComputedStyle(card).backgroundColor).toBe('rgb(255, 0, 0)')
  expect(card.hasAttribute('data-dsh-plugin-surface')).toBe(false)
})

it('uses the latest external !important value for restoration and leaves ordinary fills inline', async () => {
  const chat = document.getElementById('chat')!
  const block = chat.querySelector<HTMLElement>('[data-chat-node-key]')!
  block.style.backgroundColor = 'navy'
  player = mountBackgrounds(document, normalizeConfig({ chat: { images: gallery } }), {}, options)
  expect(block.style.backgroundColor).toBe('navy')
  expect(getComputedStyle(block).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  block.style.setProperty('background-color', 'green', 'important')
  await tick(16)
  expect(getComputedStyle(block).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  block.style.setProperty('background-color', 'red', 'important')
  await tick(16)
  player.dispose()
  expect(block.style.backgroundColor).toBe('red')
  expect(block.style.getPropertyPriority('background-color')).toBe('important')
})

it('avoids layout and plugin scans during stream updates and rapid previews without restarting the image clock', async () => {
  document.body.insertAdjacentHTML('beforeend', '<main data-dsh-background-region="fullscreen"><div data-dsh-plugin><section><div></div></section></div></main>')
  const config = normalizeConfig({ fullscreen: { images: [gallery[0]] }, chat: { images: gallery, interval: 1, transition: 0 } })
  player = mountBackgrounds(document, config, {}, options)
  await tick(500)
  const query = vi.spyOn(document, 'querySelectorAll')
  const computed = vi.spyOn(window, 'getComputedStyle')
  const frame = vi.spyOn(window, 'requestAnimationFrame')
  const message = document.querySelector('[data-chat-node-key]')!
  for (let i = 0; i < 10; i++) {
    message.textContent = `stream ${i}`
    message.setAttribute('data-progress', String(i))
    message.append(document.createElement('span'))
    player.update({ ...config, chat: { ...config.chat, opacity: i / 10 } })
  }
  await tick(499)
  expect(query).not.toHaveBeenCalled()
  expect(computed).not.toHaveBeenCalled()
  expect(frame).not.toHaveBeenCalled()
  expect(acquire).toHaveBeenCalledTimes(2)
  await tick(1)
  expect(active()).toContain('/two')
})
