import { afterEach, expect, it } from 'vitest'
import { normalizeConfig } from '../src/config'
import { mountBackgrounds } from '../src/renderer'

afterEach(() => { document.body.replaceChildren() })

it.each(['fullscreen', 'sidebar'] as const)('clears the DSH 0.4 fade only while %s wallpaper is visible', region => {
  document.body.innerHTML = `
    <div data-slot="root"><main><div data-slot="sidebar"><aside>
      <div class="hash_scrollRegion">
        <div data-slot="sidebar.workspaces"><div></div></div>
        <span class="hash_scrollFade" aria-hidden="true" style="background-image:linear-gradient(transparent, white)"></span>
      </div>
      <span class="hash_scrollFade" aria-hidden="true"></span>
    </aside></div></main></div>`
  const [fade, unrelated] = document.querySelectorAll('span')
  const original = fade.style.backgroundImage
  const config = normalizeConfig({ [region]: { images: ['https://example.test/wallpaper.png'] } })
  const controller = mountBackgrounds(document, config)
  try {
    expect(getComputedStyle(fade).backgroundImage).toBe('none')
    expect(unrelated.style.backgroundImage).toBe('')
    controller.update(normalizeConfig({ enabled: false }))
    expect(fade.style.backgroundImage).toBe(original)
    controller.update(config)
    expect(getComputedStyle(fade).backgroundImage).toBe('none')
  } finally {
    controller.dispose()
  }
  expect(fade.style.backgroundImage).toBe(original)
})

it('reveals global wallpaper through the DSH 0.4 center column and dock without changing their controls', () => {
  document.body.innerHTML = `
    <div data-slot="root"><main>
      <div class="hash_centerCol" style="background-color:black!important"><div class="hash_mainPanel">
        <div data-slot="main"><div data-slot="main.conversation"><div></div></div></div>
      </div></div>
      <div data-rightbar-col><div data-sidebar-right-panel>
        <section data-dockkit-pane data-dockkit-content style="background-color:white"><button style="background-color:blue"></button></section>
      </div></div>
    </main></div>`
  const center = document.querySelector<HTMLElement>('.hash_centerCol')!
  const dock = document.querySelector('section')!
  const controller = mountBackgrounds(document, normalizeConfig({
    fullscreen: { images: ['https://example.test/wallpaper.png'] },
  }))
  try {
    expect(getComputedStyle(center).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(getComputedStyle(dock).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(getComputedStyle(dock.querySelector('button')!).backgroundColor).toBe('rgb(0, 0, 255)')
    controller.update(normalizeConfig({ enabled: false }))
    expect(center.style.backgroundColor).toBe('black')
    expect(center.style.getPropertyPriority('background-color')).toBe('important')
    expect(dock.style.backgroundColor).toBe('white')
  } finally {
    controller.dispose()
  }
})
