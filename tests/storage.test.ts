import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizeConfig } from '../src/config'
import { createConfigStore, STORAGE_KEY } from '../src/storage'

let store: ReturnType<typeof createConfigStore> | undefined
beforeEach(() => window.localStorage.clear())
afterEach(() => { store?.dispose(); store = undefined })

describe('saved preferences', () => {
  it('survives a fresh store and returns copies callers cannot mutate', () => {
    store = createConfigStore(window)
    store.save(normalizeConfig({ chat: { images: ['data:image/png;base64,AA=='], interval: 0 } }))
    store.load().config.chat.images.push('https://example.test/unwanted.png')
    store.dispose()
    store = createConfigStore(window)
    expect(store.load().config.chat.images).toEqual(['data:image/png;base64,AA=='])
    expect(store.load().config.chat.interval).toBe(0)
  })
  it('reports corrupt saved JSON while leaving it available for recovery', () => {
    window.localStorage.setItem(STORAGE_KEY, '{bad')
    store = createConfigStore(window)
    expect(store.load().error).toBeTruthy()
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('{bad')
    store.save(normalizeConfig({}))
    expect(store.load().error).toBeUndefined()
  })
  it('notifies on valid cross-window updates, ignores invalid data, and unsubscribes on dispose', () => {
    store = createConfigStore(window)
    const listener = vi.fn()
    store.subscribe(listener)
    const next = normalizeConfig({ sidebar: { opacity: 0.6 } })
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: JSON.stringify(next), storageArea: window.localStorage }))
    expect(listener).toHaveBeenCalledTimes(1)
    expect(store.load().config.sidebar.opacity).toBe(0.6)
    window.localStorage.setItem(STORAGE_KEY, '{bad')
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: '{bad', storageArea: window.localStorage }))
    expect(store.load().config.sidebar.opacity).toBe(0.6)
    expect(listener).toHaveBeenCalledTimes(1)
    store.dispose()
    window.localStorage.removeItem(STORAGE_KEY)
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: null, storageArea: window.localStorage }))
    expect(listener).toHaveBeenCalledTimes(1)
  })
  it('does not apply settings that cannot be persisted', () => {
    store = createConfigStore(window)
    const original = store.load().config
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Quota exceeded', 'QuotaExceededError') })
    expect(() => store!.save(normalizeConfig({ chat: { opacity: 0.8 } }))).toThrow('Quota exceeded')
    expect(store.load().config).toEqual(original)
  })
})
