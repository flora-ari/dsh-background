import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test('Windows caption joins each region image without changing native frame geometry', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 })
  await page.goto('/')
  await page.evaluate(() => {
    const frame = document.querySelector('#fullscreen') as HTMLElement
    frame.style.cssText = 'height:100vh;min-height:0;display:grid;grid-template-columns:280px minmax(0,1fr) 612px;grid-template-rows:100%;position:relative;overflow:hidden;--dsw-specific-sidebar-fill:rgb(21,21,23)'
    frame.innerHTML = '<div style="overflow:hidden;min-width:0"><div data-slot="sidebar"><aside id="sidebar" style="height:100%;min-height:0;border:0;padding:0"><button id="caption-control" style="margin-top:120px" onclick="this.dataset.clicked=1">Sidebar control</button></aside></div></div><div style="min-width:0;overflow:hidden"><div data-slot="main"><div data-slot="main.conversation"><main id="chat" style="height:100%;min-height:0;padding:0;border:0">Chat</main></div></div></div><div data-rightbar-col style="min-width:0;overflow:visible"><div data-slot="rightbar"><div data-sidebar-right-session="caption-session"><section data-sidebar-right-panel="push" data-sidebar-right-session="caption-session" data-sidebar-right-open><div data-dockkit-host="dock"><section id="caption-pane" data-dockkit-pane data-dockkit-content></section></div></section></div></div></div><div data-shell-overlay style="position:absolute;inset:0;pointer-events:none"></div>'
    const style = document.createElement('style')
    style.textContent = '#fullscreen{padding:0}#fullscreen [data-slot],#fullscreen [data-sidebar-right-session],#fullscreen [data-sidebar-right-panel],#fullscreen [data-dockkit-host],#caption-pane{height:100%}#fullscreen [data-slot]{display:block}html[data-windows-titlebar] #fullscreen{box-sizing:border-box;padding-top:var(--dsh-windows-titlebar-height);grid-template-rows:minmax(0,1fr)}html[data-windows-titlebar] #fullscreen::before{content:"";position:absolute;inset:0 0 auto;height:var(--dsh-windows-titlebar-height);background:var(--dsw-specific-sidebar-fill);-webkit-app-region:drag}'
    document.head.append(style)
    const gradient = (first: string, last: string) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="900"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${first}"/><stop offset="1" stop-color="${last}"/></linearGradient></defs><rect width="300" height="900" fill="url(#g)"/></svg>`)
    const solid = (color: string) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="900"><rect width="300" height="900" fill="${color}"/></svg>`)
    ;(window as any).captionImages = [gradient('#0000ff', '#ff0000'), gradient('#ff0000', '#00ff00')]
    ;(window as any).captionConfig = { fullscreen: { images: [solid('#eeb544')], opacity: 1 }, chat: { images: [solid('#ee66aa')], opacity: 1 }, sidebar: { images: (window as any).captionImages, opacity: 1, interval: 0, transition: 0, position: 'left top' } }
    Math.random = () => 0.99
    document.documentElement.setAttribute('data-platform', 'win32')
    document.documentElement.style.setProperty('--dsh-windows-titlebar-height', '40px')
    document.documentElement.style.setProperty('--dsw-specific-sidebar-fill', 'rgb(21,21,23)')
    document.documentElement.style.setProperty('--dsw-alias-label-primary', 'rgb(240,241,242)')
    const probe = document.createElement('span'); probe.id = 'caption-probe'
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;background-color:var(--dsw-specific-sidebar-fill)!important;color:var(--dsw-alias-label-primary)'
    document.body.append(probe)
    const unrelated = probe.cloneNode() as HTMLElement; unrelated.id = 'unrelated-probe'; unrelated.style.backgroundColor = 'rgb(44,45,46)'; document.body.append(unrelated)
    ;(window as any).captionOverlayUpdates = []
    new MutationObserver(() => (window as any).captionOverlayUpdates.push(getComputedStyle(probe).backgroundColor)).observe(document.head, { childList: true, subtree: true, characterData: true })
  })
  const geometry = () => page.locator('#fullscreen,#sidebar,#chat,#caption-pane').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { id: e.id, x: r.x, y: r.y, width: r.width, height: r.height } }))
  await page.evaluate(() => (window as any).fixture.apply((window as any).captionConfig))
  expect(await page.locator('[data-dsh-background-caption]').count()).toBe(0)
  await page.evaluate(() => document.documentElement.setAttribute('data-windows-titlebar', ''))
  const baseline = await geometry()
  const measurements: unknown[] = []
  for (const size of ['auto 100%', '100% auto', 'cover']) {
    await page.evaluate(size => { const c = (window as any).captionConfig; (window as any).fixture.apply({ ...c, sidebar: { ...c.sidebar, size, right: { size, position: 'left top' } } }) }, size)
    await page.waitForTimeout(150)
    await expect(page.locator('#caption-probe')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(page.locator('#caption-probe')).toHaveCSS('color', 'rgb(240, 241, 242)')
    await expect(page.locator('#unrelated-probe')).toHaveCSS('background-color', 'rgb(44, 45, 46)')
    expect(await page.evaluate(() => (window as any).captionOverlayUpdates)).toContain('rgba(0, 0, 0, 0)')
    expect(await geometry()).toEqual(baseline)
    const png = await page.screenshot({ path: `tests/artifacts/v017-caption-${size.replaceAll(' ', '-').replaceAll('%', 'pct')}.png` })
    const result = await page.evaluate(async ({ png, size, rightX }) => {
      const screenshot = new Image(); screenshot.src = 'data:image/png;base64,' + png; await screenshot.decode()
      const canvas = document.createElement('canvas'); canvas.width = screenshot.width; canvas.height = screenshot.height
      const ctx = canvas.getContext('2d')!; ctx.drawImage(screenshot, 0, 0)
      const read = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data]
      const regions = []
      for (const [index, width, x] of [[0, 280, 10], [1, 612, rightX + 10]]) {
        const reference = document.createElement('canvas'); reference.width = width; reference.height = 900
        const image = new Image(); image.src = (window as any).captionImages[index]; await image.decode()
        const scale = size === 'auto 100%' ? 1 : size === '100% auto' ? width / 300 : Math.max(width / 300, 1)
        reference.getContext('2d')!.drawImage(image, 0, 0, 300 * scale, 900 * scale)
        regions.push({ index, samples: [20, 39, 41, 60].map(y => ({ y, actual: read(x, y), expected: [...reference.getContext('2d')!.getImageData(10, y, 1, 1).data] })) })
      }
      return { regions, centerTop: read(500, 20), centerBody: read(500, 80) }
    }, { png: png.toString('base64'), size, rightX: baseline.find(e => e.id === 'caption-pane')!.x })
    expect(result.centerTop).toEqual([238, 181, 68, 255])
    expect(result.centerBody).toEqual([238, 102, 170, 255])
    for (const region of result.regions) for (const sample of region.samples) for (let channel = 0; channel < 4; channel++) expect(Math.abs(sample.actual[channel] - sample.expected[channel])).toBeLessThanOrEqual(2)
    measurements.push({ size, ...result })
  }
  await page.locator('#caption-control').click(); await expect(page.locator('#caption-control')).toHaveAttribute('data-clicked', '1')
  await page.evaluate(() => { const c = (window as any).captionConfig; (window as any).fixture.apply({ ...c, sidebar: { ...c.sidebar, interval: 0.2 } }) })
  const painted = (selector: string, attribute: string) => page.locator(selector).locator(`[${attribute}]`).evaluateAll(els => els.map(e => ({ image: getComputedStyle(e).backgroundImage, opacity: getComputedStyle(e).opacity })))
  const leftBefore = await painted('#sidebar', 'data-dsh-background-plane')
  await expect.poll(() => painted('#sidebar', 'data-dsh-background-plane')).not.toEqual(leftBefore)
  await expect.poll(() => painted('[data-dsh-background-caption="left"]', 'data-dsh-background-caption-plane')).toEqual(await painted('#sidebar', 'data-dsh-background-plane'))
  await expect.poll(() => painted('[data-dsh-background-caption="right"]', 'data-dsh-background-caption-plane')).toEqual(await painted('#caption-pane', 'data-dsh-background-plane'))
  await page.setViewportSize({ width: 1000, height: 700 })
  await expect.poll(() => page.locator('[data-dsh-background-caption="right"]').boundingBox()).toEqual({ x: 388, y: 0, width: 612, height: 40 })
  await page.evaluate(() => { const frame = document.querySelector('#fullscreen') as HTMLElement; frame.setAttribute('data-sidebar-collapsed', ''); frame.style.gridTemplateColumns = '0px minmax(0,1fr) 612px' })
  await expect(page.locator('[data-dsh-background-caption="left"]')).toHaveCount(0)
  await expect.poll(() => page.locator('[data-dsh-background-caption="right"]').boundingBox()).toEqual({ x: 388, y: 0, width: 612, height: 40 })
  const finalGeometry = await geometry()
  await page.evaluate(() => (window as any).fixture.apply({ ...(window as any).captionConfig, enabled: false }))
  expect(await geometry()).toEqual(finalGeometry)
  expect(await page.locator('#fullscreen').evaluate(e => getComputedStyle(e, '::before').backgroundColor)).toBe('rgb(21, 21, 23)')
  await expect(page.locator('#caption-probe')).toHaveCSS('background-color', 'rgb(21, 21, 23)')
  expect(await page.locator('#caption-probe').evaluate(e => (e as HTMLElement).style.getPropertyPriority('background-color'))).toBe('important')
  await page.evaluate(() => { document.documentElement.removeAttribute('data-windows-titlebar'); (window as any).fixture.apply((window as any).captionConfig) })
  await expect(page.locator('[data-dsh-background-caption]')).toHaveCount(0)
  await expect(page.locator('#caption-probe')).toHaveCSS('background-color', 'rgb(21, 21, 23)')
  expect((await page.locator('#caption-pane > [data-dsh-background-layer]').boundingBox())!.y).toBe((await page.locator('#caption-pane').boundingBox())!.y)
  await page.evaluate(() => (window as any).fixture.dispose())
  await expect(page.locator('[data-dsh-background-layer]')).toHaveCount(0)
  await writeFile('tests/artifacts/v017-caption-pixels.json', JSON.stringify(measurements, null, 2))
})
