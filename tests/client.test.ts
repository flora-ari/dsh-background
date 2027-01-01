import { afterEach, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { normalizeConfig } from '../src/config'
import { STORAGE_KEY } from '../src/storage'

afterEach(() => { document.body.innerHTML = ''; window.localStorage.clear(); vi.useRealTimers() })

it('registers the main page, sidebar and Settings with a native icon and releases all slots', async () => {
  vi.useFakeTimers()
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeConfig({ chat: { enabled: true, images: ['https://example.test/first.png', 'https://example.test/second.png'], interval: 1 } })))
  document.body.innerHTML = '<main data-dsh-background-region="chat">Conversation</main>'
  let registration: any
  window.__ModuleLoader__ = { load: module => { registration = module } }
  await import('../src/client')
  expect(registration.id).toBe('dsh-background-ari')
  expect(document.querySelectorAll('[data-dsh-background-layer]')).toHaveLength(0)
  vi.runOnlyPendingTimers()
  const seats: any[] = []
  const disposers: any[] = []
  let release: (() => void) | undefined
  const createElement = vi.fn((type, props) => ({ type, props }))
  const plugin = registration.factory(() => ({ createElement, useRef: vi.fn(), useEffect: vi.fn() }))
  expect(plugin.inject).toEqual(['slots'])
  plugin.apply({
    effect: (effect: () => () => void) => { release = effect(); return release },
    slots: {
      inject: (name: string, effect: () => () => void) => effect(),
      register: (options: any, component: any) => { seats.push({ options, component }); const dispose = vi.fn(); disposers.push(dispose); return dispose },
    },
  })
  expect(seats.map(seat => seat.options.name).sort()).toEqual(['main', 'plugins.bundle.config', 'settings.section', 'settings.section.icon', 'sidebar.panellist'])
  expect(seats.find(seat => seat.options.name === 'plugins.bundle.config').options.key).toBe('dsh-background-ari')
  const main = seats.find(seat => seat.options.name === 'main')
  const sidebar = seats.find(seat => seat.options.name === 'sidebar.panellist')
  const settings = seats.find(seat => seat.options.name === 'settings.section')
  expect(settings.options).toMatchObject({ id: 'dsh-background', order: 35, label: '背景 / Background' })
  const settingsIcon = seats.find(seat => seat.options.name === 'settings.section.icon')
  expect(settingsIcon.options.id).toBe(settings.options.id)
  expect(settingsIcon.component).toBe(sidebar.component)
  expect(disposers).toHaveLength(5)
  expect(main.options.key).toBe(sidebar.options.id)
  expect(sidebar.options.label).toBe('背景设置')
  const page = main.component()
  expect(page.props.style).toMatchObject({
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    height: '100%', minHeight: 0, minWidth: 0, overflow: 'auto',
    boxSizing: 'border-box', padding: '24px', paddingTop: '24px',
  })
  expect(page.props.style.justifyContent).not.toBe('center')
  expect(settings.component().props.style).toEqual({ height: '100%', minHeight: 0, overflow: 'auto' })
  const originalPlatform = document.documentElement.dataset.platform
  try {
    document.documentElement.dataset.platform = 'darwin'
    expect(main.component().props.style.paddingTop).toBe('calc(24px + var(--dsh-frame-top-clearance, 0px))')
  } finally {
    if (originalPlatform === undefined) delete document.documentElement.dataset.platform
    else document.documentElement.dataset.platform = originalPlatform
  }
  // Official ui-schedule registers its sidebar row at order 10.
  const rows = [{ id: 'schedules', order: 10 }, sidebar.options].sort((a, b) => a.order - b.order)
  expect(rows.map(row => row.id)).toEqual(['schedules', 'dsh-background'])
  const icon = sidebar.component({ size: 20, active: true })
  expect(icon.type).toBe('img')
  expect(icon.props).toMatchObject({ alt: '', 'aria-hidden': true, width: 20, height: 20 })
  expect(icon.props.src).toMatch(/icon\.png|^data:image\/png;base64,/)
  expect([...readFileSync('asset/icon.png').subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  expect(document.querySelectorAll('[data-dsh-background-layer]')).toHaveLength(1)
  release!()
  for (const dispose of disposers) expect(dispose).toHaveBeenCalledTimes(1)
  expect(document.querySelectorAll('[data-dsh-background-layer], [data-dsh-background-styles]')).toHaveLength(0)
  expect(vi.getTimerCount()).toBe(0)
})
