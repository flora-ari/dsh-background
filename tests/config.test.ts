import { describe, expect, it } from 'vitest'
import { createDefaultConfig, normalizeConfig } from '../src/config'

describe('configuration boundary', () => {
  it('merges a partial user configuration without sharing mutable image lists', () => {
    const first = normalizeConfig({ chat: { images: ['data:image/png;base64,AA=='], interval: 0 } })
    const second = createDefaultConfig()
    expect(first.chat.images).toEqual(['data:image/png;base64,AA=='])
    expect(first.chat.interval).toBe(0)
    expect(first.sidebar).toEqual(second.sidebar)
    first.chat.images.push('https://example.test/second.png')
    expect(second.chat.images).toEqual([])
    expect(createDefaultConfig().chat.images).toEqual([])
  })

  it('preserves per-image appearance and fractional seconds', () => {
    const config = normalizeConfig({ chat: {
      images: ['https://example.test/a.png', 'data:image/png;base64,AA=='],
      interval: 0.5, transition: 0.25,
      styles: [{ opacity: 0.25, size: 'contain', position: 'left top', blur: 2 }, {}],
    } })
    expect(config.chat.interval).toBe(0.5)
    expect(config.chat.transition).toBe(0.25)
    expect(config.chat.styles[0]).toMatchObject({ opacity: 0.25, size: 'contain', position: 'left top', blur: 2 })
  })

  it('defaults right sidebar layout independently of existing left and per-image layout', () => {
    const config = normalizeConfig({ sidebar: {
      images: ['https://example.test/sidebar.png'], size: 'contain', position: 'left top',
      styles: [{ size: '40% auto', position: 'right bottom' }],
    } })
    expect(config.sidebar.right).toEqual({ size: 'auto 100%', position: 'center' })
    expect(config.sidebar.size).toBe('contain')
    expect(config.sidebar.position).toBe('left top')
    expect(config.sidebar.styles[0]).toEqual({ size: '40% auto', position: 'right bottom' })
    expect(createDefaultConfig().sidebar.right).toEqual({ size: 'auto 100%', position: 'center' })
  })

  it('normalizes partial right sidebar layouts without sharing or mutating input', () => {
    const input = { sidebar: { right: { size: ' 120%   AUTO ' } } }
    const config = normalizeConfig(input)
    expect(config.sidebar.right).toEqual({ size: '120% auto', position: 'center' })
    expect(input.sidebar.right.size).toBe(' 120%   AUTO ')
    expect(normalizeConfig({ sidebar: { right: { position: 'RIGHT BOTTOM' } } }).sidebar.right)
      .toEqual({ size: 'auto 100%', position: 'right bottom' })
    expect(normalizeConfig({ sidebar: { right: {} } }).sidebar.right).toEqual({ size: 'auto 100%', position: 'center' })
    const first = createDefaultConfig()
    first.sidebar.right.size = 'contain'
    expect(createDefaultConfig().sidebar.right.size).toBe('auto 100%')
  })

  it('keeps scoped asset references and defaults the legacy sidebar entry to visible', () => {
    expect(normalizeConfig({}).showSidebarEntry).toBe(true)
    const config = normalizeConfig({ showSidebarEntry: false, chat: { images: ['idb://My_asset-123'] } })
    expect(config.showSidebarEntry).toBe(false)
    expect(config.chat.images).toEqual(['idb://My_asset-123'])
  })

  it.each([
    { showSidebarEntry: 1 },
    ...['blob:https://example.test/test', 'idb://', 'idb://../private', 'idb://asset?x', 'idb://x#anchor', 'idb://x\");color:red', 'idb://' + 'a'.repeat(129)].map(url => ({ chat: { images: [url] } })),
    { chat: { styles: [{ position: 'center; color: red' }], images: ['idb://x'] } },
    { chat: { size: 'url(https://example.test/)' } },
    { chat: { opacity: 2 } },
    { chat: { interval: -1 } },
    { chat: { images: ['javascript:alert(1)'] } },
    { chat: { random: 'yes' } },
    { sidebar: { typo: true } },
    { chat: { right: { size: 'cover' } } },
    { fullscreen: { right: { position: 'center' } } },
    { sidebar: { right: null } },
    { sidebar: { right: [] } },
    { sidebar: { right: { images: [] } } },
    { sidebar: { right: { opacity: 0.5 } } },
    { sidebar: { right: { size: 'fill' } } },
    { sidebar: { right: { position: 'middle' } } },
    { unknownRegion: {} },
  ])('reports invalid user input instead of silently changing it: %j', input => {
    expect(() => normalizeConfig(input)).toThrow()
    try { normalizeConfig(input) } catch (error) {
      expect(error).toHaveProperty('issues')
      expect((error as { issues: string[] }).issues.length).toBeGreaterThan(0)
    }
  })
})

it('ignores legacy sessionList while preserving existing sidebar and chat preferences', () => {
  const config = normalizeConfig({ sidebar: { images: ['https://example.test/sidebar.png'], opacity: 0.47 }, chat: { images: ['https://example.test/chat.png'], interval: 5 }, sessionList: { enabled: true, images: ['https://example.test/obsolete.png'] } })
  expect(config.sidebar.opacity).toBe(0.47)
  expect(config.sidebar.images).toEqual(['https://example.test/sidebar.png'])
  expect(config.chat.interval).toBe(5)
  expect(config.chat.images).toEqual(['https://example.test/chat.png'])
  expect(config).not.toHaveProperty('sessionList')
})
