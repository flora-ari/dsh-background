import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mountBackgrounds } from '../src/renderer'
import { normalizeConfig } from '../src/config'

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('Image', class { async decode() {} removeAttribute() {} })
})

let controller: ReturnType<typeof mountBackgrounds> | undefined
const selectors = { fullscreen: '#fullscreen', chat: '#chat', sidebar: '#sidebar' }
const config = normalizeConfig({ fullscreen: { images: ['https://example.test/global.png'], transition: 0 } })
const el = (id: string) => document.getElementById(id)!
const flush = async () => { await vi.advanceTimersByTimeAsync(16) }
const column = (id: string) => `<section id="${id}" data-status="todo" style="background-color:rgb(42,42,42)!important;border:1px solid gray;border-radius:12px;backdrop-filter:blur(2px)"><header><span>Todo</span></header><div id="${id}-cards"><article id="${id}-nested" style="background-color:rgb(44,44,44);border:1px solid gray;border-radius:8px"><span>Task</span></article></div></section>`
const page = (id: string) => `<div data-slot="main"><main id="${id}" style="background-color:rgb(20,20,20)!important;background-image:linear-gradient(black,black)"><div id="${id}-board" style="background-color:rgb(22,22,22)"><header><input id="${id}-input" style="background-color:rgb(35,35,35)"><button id="${id}-button" style="background-color:blue">Create</button><span id="${id}-dot" style="background-color:red">Status</span><div role="status" id="${id}-status" style="background-color:rgb(60,60,60)">Saved</div></header><div id="${id}-columns">${column(`${id}-column`)}</div></div></main></div>`
const originals = (elements: HTMLElement[]) => elements.map(element => ['background-color', 'background-image', 'backdrop-filter'].map(property => [element.style.getPropertyValue(property), element.style.getPropertyPriority(property)]))

afterEach(() => { controller?.dispose(); controller = undefined; vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = '' })

it('reveals every main-page shell and applies one column blur while preserving controls and foreground colors', async () => {
  document.body.innerHTML = `<div id="fullscreen">${page('plugin')}</div><div id="outside">${page('unmanaged')}</div>`
  const nodes = [el('plugin'), el('plugin-board'), el('plugin-column'), el('plugin-column-nested')]
  const before = originals(nodes)
  const click = vi.fn()
  el('plugin-button').addEventListener('click', click)
  controller = mountBackgrounds(document, config, selectors)
  for (const node of nodes) expect(getComputedStyle(node).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  expect(getComputedStyle(el('plugin')).backgroundImage).toBe('none')
  expect(getComputedStyle(el('plugin-column')).backdropFilter).toBe('blur(6px)')
  expect(getComputedStyle(el('plugin-column-nested')).backdropFilter).toBe('none')
  expect(el('plugin-column').style.filter).toBe('')
  expect(el('plugin-column').style.opacity).toBe('')
  expect(getComputedStyle(el('plugin-input')).backgroundColor).toBe('rgb(35, 35, 35)')
  expect(getComputedStyle(el('plugin-button')).backgroundColor).toBe('rgb(0, 0, 255)')
  expect(getComputedStyle(el('plugin-dot')).backgroundColor).toBe('rgb(255, 0, 0)')
  expect(getComputedStyle(el('plugin-status')).backgroundColor).toBe('rgb(60, 60, 60)')
  expect(getComputedStyle(el('unmanaged')).backgroundColor).toBe('rgb(20, 20, 20)')
  expect(getComputedStyle(el('unmanaged-column')).backdropFilter).toBe('blur(2px)')
  el('plugin-button').click()
  expect(click).toHaveBeenCalledOnce()
  await flush()
  expect(getComputedStyle(el('plugin-column')).backdropFilter).toBe('blur(6px)')
  expect(document.querySelectorAll('[data-dsh-background-layer]')).toHaveLength(1)
  controller.update(normalizeConfig({ enabled: false }))
  expect(originals(nodes)).toEqual(before)
  controller.update(config)
  controller.dispose()
  expect(originals(nodes)).toEqual(before)
})

it('handles new columns and moving cards without stacking blur or leaving styles on detached pages', async () => {
  document.body.innerHTML = `<div id="fullscreen">${page('plugin')}</div><div id="outside"></div>`
  controller = mountBackgrounds(document, config, selectors)
  el('plugin-columns').insertAdjacentHTML('beforeend', column('new'))
  await flush()
  expect(getComputedStyle(el('new')).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  expect(getComputedStyle(el('new')).backdropFilter).toBe('blur(6px)')
  const nested = el('new-nested')
  expect(getComputedStyle(nested).backdropFilter).toBe('none')
  el('plugin-columns').append(nested)
  await flush()
  expect(getComputedStyle(nested).backdropFilter).toBe('blur(6px)')
  el('outside').append(nested)
  await flush()
  expect(getComputedStyle(nested).backgroundColor).toBe('rgb(44, 44, 44)')
  expect(nested.style.backdropFilter).toBe('')
  const detached = el('plugin')
  const detachedColumn = el('new')
  detached.remove()
  await flush()
  expect(detached.style.backgroundColor).toBe('rgb(20, 20, 20)')
  expect(detached.style.getPropertyPriority('background-color')).toBe('important')
  expect(detachedColumn.style.backgroundColor).toBe('rgb(42, 42, 42)')
  expect(detachedColumn.style.backdropFilter).toBe('blur(2px)')
})

it('uses the mounted sidebar layout for marked plugins and right-pane tab roots without adding image layers or clocks', async () => {
  document.body.innerHTML = `<aside id="sidebar"><div data-dsh-plugin="custom-tools" id="marked" style="background-color:rgb(18,18,18)">${column('marked-panel')}</div><div data-slot="sidebar.right.pane.tab"><div id="right-tab" style="background-color:rgb(19,19,19)">${column('right-panel')}</div></div></aside><div data-dsh-plugin="custom-tools" id="outside" style="background-color:rgb(18,18,18)">${column('outside-panel')}</div>`
  const sidebarConfig = normalizeConfig({ sidebar: { images: ['https://example.test/side-1.png', 'https://example.test/side-2.png'], interval: 1, transition: 0 } })
  controller = mountBackgrounds(document, sidebarConfig, selectors)
  await vi.advanceTimersByTimeAsync(0)
  expect(getComputedStyle(el('marked')).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  expect(getComputedStyle(el('right-tab')).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  expect(getComputedStyle(el('marked-panel')).backdropFilter).toBe('blur(6px)')
  expect(getComputedStyle(el('right-panel')).backdropFilter).toBe('blur(6px)')
  expect(getComputedStyle(el('outside')).backgroundColor).toBe('rgb(18, 18, 18)')
  expect(getComputedStyle(el('outside-panel')).backdropFilter).toBe('blur(2px)')
  expect(document.querySelectorAll('[data-dsh-background-layer]')).toHaveLength(1)
  expect(document.querySelector('[data-dsh-background-layer]')!.getAttribute('data-dsh-background-layer')).toBe('sidebar')
  expect(vi.getTimerCount()).toBe(1)
  await vi.advanceTimersByTimeAsync(1000)
  await flush()
  expect(vi.getTimerCount()).toBe(1)
  expect(getComputedStyle(el('right-panel')).backdropFilter).toBe('blur(6px)')
  controller.update(normalizeConfig({ sidebar: { images: [] } }))
  expect(el('marked').style.backgroundColor).toBe('rgb(18, 18, 18)')
  expect(el('right-panel').style.backdropFilter).toBe('blur(2px)')
  expect(vi.getTimerCount()).toBe(0)
})

it('does not style plugin pages when their layout has no mounted image', () => {
  document.body.innerHTML = `<div id="fullscreen">${page('plugin')}</div><div id="chat"></div>`
  const nodes = [el('plugin'), el('plugin-board'), el('plugin-column')]
  const before = originals(nodes)
  controller = mountBackgrounds(document, normalizeConfig({ fullscreen: { images: [] }, chat: { images: ['https://example.test/chat.png'] } }), selectors)
  expect(originals(nodes)).toEqual(before)
  controller.update(normalizeConfig({ fullscreen: { images: ['https://example.test/global.png'] } }))
  expect(getComputedStyle(el('plugin')).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  controller.update(normalizeConfig({ fullscreen: { enabled: false, images: ['https://example.test/global.png'] } }))
  expect(originals(nodes)).toEqual(before)
})

it('keeps native conversation and automation contents under their existing compatibility rules', () => {
  document.body.innerHTML = `<div id="fullscreen"><div data-slot="main"><div data-slot="main.conversation"><main id="chat"><div id="native-chat-panel" style="background-color:rgb(32,32,32);border:1px solid gray;border-radius:8px"><span>Conversation</span></div></main></div></div><div data-slot="main"><section data-testid="task-manager-page" style="background-color:rgb(20,20,20)"><article id="native-task" style="background-color:rgb(35,35,35);border:1px solid gray;border-radius:8px"><span>Native task</span></article></section></div></div>`
  controller = mountBackgrounds(document, config, selectors)
  expect(getComputedStyle(el('native-chat-panel')).backgroundColor).toBe('rgb(32, 32, 32)')
  expect(el('native-chat-panel').style.backdropFilter).toBe('')
  expect(getComputedStyle(el('native-task')).backgroundColor).toBe('rgb(35, 35, 35)')
  expect(el('native-task').style.backdropFilter).toBe('')
})
