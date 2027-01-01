import { expect, test } from '@playwright/test'

test('sidebar controls reveal wallpaper across tab changes and restore native fills', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = `
      .host_newSession { background: rgb(230,230,230); border: 1px solid gray; }
      .host_newSession:hover { background: rgb(180,180,180); }
      [data-dockkit-tab] { background: transparent; }
      [data-dockkit-tab][aria-selected=true] { background: rgb(80,80,80); }
      [data-dockkit-tab-quiet] { background: transparent !important; }
      [data-dockkit-tab]:hover { background: rgb(120,120,120); }
      [data-dockkit-pane] { min-height: 150px; }
    `
    document.head.append(style)
    document.querySelector('#sidebar')!.innerHTML = '<button id="new-session" class="host_newSession" onclick="this.dataset.clicked=1">新会话</button>'
    document.querySelector('#fullscreen')!.insertAdjacentHTML('beforeend', `<section data-sidebar-right-panel data-sidebar-right-session="one" data-sidebar-right-open>
      <div data-dockkit-host="dock"><section data-dockkit-pane data-dockkit-content>
      <div data-dockkit-strip role="tablist"><div role="tab" data-dockkit-tab="start" data-dockkit-tab-quiet aria-selected="true" tabindex="0">开始</div></div>
      <button id="ordinary" style="background:blue">Other control</button>
      </section></div></section>`)
    ;(window as any).controlConfig = { sidebar: { images: ['data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="blue"/></svg>')], opacity: 1, interval: 0 } }
    ;(window as any).fixture.apply((window as any).controlConfig)
  })
  const start = page.locator('[data-dockkit-tab="start"]')
  await expect(page.locator('#new-session')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.locator('#new-session').hover()
  await expect(page.locator('#new-session')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.locator('#new-session').click()
  await expect(page.locator('#new-session')).toHaveAttribute('data-clicked', '1')
  await expect(start).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.evaluate(() => {
    document.querySelector('[data-dockkit-tab-quiet]')!.removeAttribute('data-dockkit-tab-quiet')
    document.querySelector('[data-dockkit-strip]')!.insertAdjacentHTML('beforeend', '<div role="tab" data-dockkit-tab="second" aria-selected="false" tabindex="0">Second</div>')
  })
  await expect(start).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await start.hover()
  await expect(start).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.evaluate(() => {
    document.querySelector('[data-dockkit-tab="start"]')!.setAttribute('aria-selected', 'false')
    document.querySelector('[data-dockkit-tab="second"]')!.setAttribute('aria-selected', 'true')
  })
  await expect(page.locator('[data-dockkit-tab="second"]')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(page.locator('#ordinary')).toHaveCSS('background-color', 'rgb(0, 0, 255)')
  await page.evaluate(() => {
    const panel = document.querySelector('[data-sidebar-right-panel]')!
    const clone = panel.cloneNode(true) as HTMLElement
    clone.querySelectorAll('[data-dsh-background-layer]').forEach(e => e.remove())
    clone.querySelectorAll<HTMLElement>('[data-dockkit-tab]').forEach(e => e.style.removeProperty('background-color'))
    clone.setAttribute('data-sidebar-right-session', 'two')
    panel.after(clone)
  })
  await expect(page.locator('[data-dockkit-pane] > [data-dsh-background-layer]')).toHaveCount(2)
  for (const tab of await page.locator('[data-dockkit-tab]').all()) await expect(tab).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.screenshot({ path: 'tests/artifacts/v020-sidebar-controls.png' })
  await page.mouse.move(0, 0)
  await page.evaluate(() => (window as any).fixture.apply({ enabled: false }))
  await expect(page.locator('#new-session')).toHaveCSS('background-color', 'rgb(230, 230, 230)')
  await expect(page.locator('[data-dockkit-tab="second"]').first()).toHaveCSS('background-color', 'rgb(80, 80, 80)')
  await page.evaluate(() => (window as any).fixture.apply((window as any).controlConfig))
  await expect(start.first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.evaluate(() => (window as any).fixture.dispose())
  await expect(page.locator('#new-session')).toHaveCSS('background-color', 'rgb(230, 230, 230)')
})
