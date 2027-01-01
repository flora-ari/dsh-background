import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test('automation page reveals only fullscreen imagery and restores owned structural surfaces', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const image = (color: string) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="${color}"/></svg>`)
    ;(window as any).automationConfig = { fullscreen: { images: [image('#eeb544'), image('#53bcbe')], opacity: 1, interval: 0, transition: 0 }, chat: { images: [image('#ee66aa')], opacity: 1 }, sidebar: { images: [image('#607acc')], opacity: 1 } }
    const slot = document.createElement('div'); slot.setAttribute('data-slot', 'main')
    slot.innerHTML = '<section data-testid="task-manager-page" style="background-color:rgb(21,21,23)!important;height:500px"><header>自动化任务 <button id="automation-filter" onclick="this.dataset.selected=1" style="background-color:rgb(45,46,47)">全部</button></header><input id="automation-search" aria-label="搜索任务" style="background-color:rgb(33,34,35)"><aside id="automation-detail" style="background-color:rgb(24,25,26)"><textarea id="automation-form" style="background-color:rgb(40,41,42)"></textarea><div><aside id="nested-control" style="background-color:rgb(60,61,62)">Retention control</aside></div><div id="automation-card" style="background-color:rgb(50,51,52)">Retention card</div><footer id="automation-footer" style="background-color:rgb(70,71,72)">Footer</footer></aside></section>'
    document.querySelector('#fullscreen')!.append(slot)
    ;(window as any).fixture.apply((window as any).automationConfig)
  })
  const task = page.locator('[data-testid="task-manager-page"]')
  await expect(task).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(page.locator('#automation-detail')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(task.locator('[data-dsh-background-layer]')).toHaveCount(0)
  await expect(page.locator('#automation-form')).toHaveCSS('background-color', 'rgb(40, 41, 42)')
  await expect(page.locator('#nested-control')).toHaveCSS('background-color', 'rgb(60, 61, 62)')
  await expect(page.locator('#automation-card')).toHaveCSS('background-color', 'rgb(50, 51, 52)')
  await expect(page.locator('#automation-footer')).toHaveCSS('background-color', 'rgb(70, 71, 72)')
  await page.getByLabel('搜索任务', { exact: true }).fill('unchanged-control')
  await expect(page.getByLabel('搜索任务', { exact: true })).toHaveValue('unchanged-control')
  await page.locator('#automation-filter').click(); await expect(page.locator('#automation-filter')).toHaveAttribute('data-selected', '1')
  await expect(page.locator('#automation-filter')).toHaveCSS('background-color', 'rgb(45, 46, 47)')
  await page.screenshot({ path: 'tests/artifacts/v016-automation-fixture.png', fullPage: true })
  await page.evaluate(() => { const c = (window as any).automationConfig; (window as any).fixture.apply({ ...c, fullscreen: { ...c.fullscreen, size: '50% auto', position: 'right bottom' } }) })
  await expect(page.locator('#fullscreen > [data-dsh-background-layer] [data-dsh-background-plane]').first()).toHaveCSS('background-size', '50% auto')
  await expect(task.locator('[data-dsh-background-layer]')).toHaveCount(0)
  for (const mode of ['disabled', 'empty', 'plugin-off']) {
    await page.evaluate(mode => { const c = (window as any).automationConfig; (window as any).fixture.apply(mode === 'plugin-off' ? { ...c, enabled: false } : { ...c, fullscreen: mode === 'empty' ? { images: [] } : { ...c.fullscreen, enabled: false } }) }, mode)
    await expect(task).toHaveCSS('background-color', 'rgb(21, 21, 23)')
    await expect(page.locator('#automation-detail')).toHaveCSS('background-color', 'rgb(24, 25, 26)')
  }
  await page.evaluate(() => { const c = (window as any).automationConfig; (window as any).fixture.apply({ ...c, fullscreen: { ...c.fullscreen, interval: 0.2 } }) })
  await expect(task).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  const image = () => page.locator('#fullscreen > [data-dsh-background-layer] [data-dsh-background-plane]').evaluateAll(els => els.filter(e => (e as HTMLElement).style.opacity !== '0').map(e => getComputedStyle(e).backgroundImage).join())
  const first = await image(); await expect.poll(image).not.toBe(first)
  await page.evaluate(() => (window as any).fixture.dispose())
  await expect(task).toHaveCSS('background-color', 'rgb(21, 21, 23)')
  expect(await task.evaluate(e => (e as HTMLElement).style.getPropertyPriority('background-color'))).toBe('important')
  await expect(page.locator('#automation-detail')).toHaveCSS('background-color', 'rgb(24, 25, 26)')
})

test('height-fit image preserves vertical composition and proportional width in rendered pixels', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto('/')
  await page.evaluate(() => {
    const sidebar = document.querySelector('#sidebar') as HTMLElement
    sidebar.style.cssText = 'position:absolute;left:0;top:0;width:300px;height:900px;min-height:0;padding:0;border:0'
    const right = document.createElement('section')
    right.setAttribute('data-sidebar-right-session', 'composition-fixture')
    right.setAttribute('data-sidebar-right-panel', 'push')
    right.setAttribute('data-sidebar-right-open', '')
    right.style.cssText = 'position:absolute;left:350px;top:0'
    right.innerHTML = '<div data-dockkit-host="dock"><section id="composition-pane" data-dockkit-pane data-dockkit-content style="width:600px;height:900px"></section></div>'
    document.body.append(right)
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="900"><rect width="300" height="900" fill="#ffffff"/><path stroke="#ff0000" stroke-width="6" d="M0 90H300"/><path stroke="#00ff00" stroke-width="6" d="M0 450H300"/><path stroke="#0000ff" stroke-width="6" d="M0 810H300"/></svg>'
    ;(window as any).compositionImage = 'data:image/svg+xml,' + encodeURIComponent(svg)
    ;(window as any).fixture.apply({ sidebar: { images: [(window as any).compositionImage], opacity: 1, blur: 0, transition: 0, interval: 0, size: 'auto 100%' } })
  })
  const rightPlane = page.locator('#composition-pane [data-dsh-background-plane]').first()
  await expect(rightPlane).toHaveCSS('background-size', 'auto 100%')
  await page.waitForTimeout(100)
  const screenshot = await page.screenshot({ path: 'tests/artifacts/right-height-fit-vertical-composition.png' })
  const pixels = await page.evaluate(async base64 => {
    const image = new Image(); image.src = 'data:image/png;base64,' + base64; await image.decode()
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height
    const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0)
    return [10, 650].map(x => [0, 1, 2].map(channel => {
      const rows: number[] = []
      for (let y = 60; y < 890; y++) { const p = ctx.getImageData(x, y, 1, 1).data; if (p[channel] > 240 && p[(channel + 1) % 3] < 10 && p[(channel + 2) % 3] < 10) rows.push(y) }
      return rows.length ? (rows[0] + rows[rows.length - 1]) / 2 : null
    }))
  }, screenshot.toString('base64'))
  expect(pixels[0]).toEqual(pixels[1])
  for (const [index, y] of pixels[1].entries()) expect(y!).toBeCloseTo([89.5, 449.5, 809.5][index], 0)
  const horizontal = await page.evaluate(async base64 => {
    const image = new Image(); image.src = 'data:image/png;base64,' + base64; await image.decode()
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height
    const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0)
    const columns: number[] = []
    for (let x = 350; x < 950; x++) { const p = ctx.getImageData(x, 450, 1, 1).data; if (p[1] > 240 && p[0] < 10 && p[2] < 10) columns.push(x) }
    return { first: columns[0], last: columns[columns.length - 1], width: columns.length }
  }, screenshot.toString('base64'))
  expect(horizontal).toEqual({ first: 500, last: 799, width: 300 })
  await writeFile('tests/artifacts/right-height-fit-pixels.json', JSON.stringify({ leftMarkerY: pixels[0], rightMarkerY: pixels[1], rightImageHorizontalPixels: horizontal, source: { width: 300, height: 900 }, paneWidths: [300, 600], paneHeight: 900 }, null, 2))
  await page.evaluate(() => (window as any).fixture.apply({ sidebar: { images: [(window as any).compositionImage], opacity: 1, transition: 0, interval: 0, right: { size: '100% auto', position: 'left top' } } }))
  await expect(rightPlane).toHaveCSS('background-size', '100% auto')
  const widthScreenshot = await page.screenshot({ path: 'tests/artifacts/right-width-fit-vertical-composition.png' })
  const widthPixels = await page.evaluate(async base64 => {
    const image = new Image(); image.src = 'data:image/png;base64,' + base64; await image.decode()
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height
    const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0)
    const redRows: number[] = [], redColumns: number[] = []
    for (let y = 60; y < 890; y++) { const p = ctx.getImageData(650, y, 1, 1).data; if (p[0] > 240 && p[1] < 10 && p[2] < 10) redRows.push(y) }
    for (let x = 350; x < 950; x++) { const p = ctx.getImageData(x, 180, 1, 1).data; if (p[0] > 240 && p[1] < 10 && p[2] < 10) redColumns.push(x) }
    return { firstRedY: redRows[0], lastRedY: redRows[redRows.length - 1], redWidth: redColumns.length }
  }, widthScreenshot.toString('base64'))
  expect(widthPixels).toEqual({ firstRedY: 174, lastRedY: 185, redWidth: 600 })
  await writeFile('tests/artifacts/right-width-fit-pixels.json', JSON.stringify(widthPixels, null, 2))
  await page.evaluate(() => (window as any).fixture.apply({ sidebar: { images: [(window as any).compositionImage], opacity: 1, interval: 0, right: { size: 'cover', position: 'center' } } }))
  await expect(rightPlane).toHaveCSS('background-size', 'cover')
})

test('hover keeps the primary action and selected region readable', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--dsw-alias-button-primary-hover', 'rgb(29, 78, 216)')
    document.documentElement.style.setProperty('--dsw-alias-label-primary-foreground', 'white')
  })
  for (const selector of ['.bg-primary', '.bg-tabs button[aria-pressed="true"]']) {
    const button = page.locator(selector)
    await button.hover()
    const contrast = await button.evaluate(element => {
      const style = getComputedStyle(element)
      const luminance = (color: string) => {
        const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(value => {
          const normalized = value / 255
          return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
        })
        return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
      }
      const foreground = luminance(style.color)
      const background = luminance(style.backgroundColor)
      return { color: style.color, background: style.backgroundColor, ratio: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05) }
    })
    expect(contrast.background).toBe('rgb(29, 78, 216)')
    expect(contrast.color).toBe('rgb(255, 255, 255)')
    expect(contrast.ratio).toBeGreaterThanOrEqual(4.5)
  }
})

test('Chromium renders three independent backgrounds, keeps foreground interactive, and reloads saved configuration', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const names = ['fullscreen', 'chat', 'sidebar']
    const colors = ['#f1a636', '#61bdec', '#a4d470', '#de84ce']
    ;(window as any).fixture.apply(Object.fromEntries(names.map((name, index) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><rect width="600" height="300" fill="${colors[index]}"/><circle cx="450" cy="100" r="90" fill="white" fill-opacity=".4"/><path d="M0 230L600 130V300H0Z" fill="black" fill-opacity=".15"/></svg>`
      return [name, { enabled: true, images: [`data:image/svg+xml,${encodeURIComponent(svg)}`], opacity: 0.5, interval: 0 }]
    })))
  })
  await expect(page.locator('[data-dsh-background-layer]')).toHaveCount(3)
  await page.locator('#foreground').click()
  expect(await page.locator('#chat').evaluate(element => getComputedStyle(element).opacity)).toBe('1')
  await page.reload()
  await expect(page.locator('[data-dsh-background-layer]')).toHaveCount(3)
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('dsh-background.config.v1')!).chat.images[0])).toMatch(/^idb:\/\//)
  await expect(page.locator('#chat [data-dsh-background-plane]').first()).toHaveCSS('background-image', /blob:/)
  await page.screenshot({ path: 'tests/artifacts/four-regions.png', fullPage: true })
  await page.evaluate(() => (window as any).fixture.dispose())
  await expect(page.locator('[data-dsh-background-layer], [data-dsh-background-styles]')).toHaveCount(0)
})

test('opaque Harness slot surfaces reveal fullscreen imagery and recover their original colors on disable', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    document.querySelector('#layout')!.innerHTML = '<aside style="background-color:rgb(25, 30, 35)"><div data-slot="sidebar"><section style="background-color:rgb(40, 45, 50)">Opaque sidebar<button>Control</button></section></div></aside><div style="background-color:rgb(55, 60, 65)"><main data-slot="main"><div data-slot="main.conversation"><section style="background-color:rgb(70, 75, 80)">Opaque conversation</section></div></main></div>'
    ;(window as any).fixture.apply({ fullscreen: { images: ['data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2220%22%20height%3D%2220%22%3E%3Crect%20width%3D%2220%22%20height%3D%2220%22%20fill%3D%22%2361bdec%22%2F%3E%3C%2Fsvg%3E'], opacity: 0.7 }, chat: { enabled: false }, sidebar: { enabled: false } })
  })
  await expect(page.locator('[data-dsh-background-layer]')).toHaveCount(1)
  expect(await page.locator('[data-slot="sidebar"] > section').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  expect(await page.locator('[data-slot="main.conversation"] > section').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  await page.screenshot({ path: 'tests/artifacts/opaque-slots-fullscreen.png', fullPage: true })
  await page.evaluate(() => (window as any).fixture.apply({ enabled: false }))
  expect(await page.locator('[data-slot="sidebar"] > section').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(40, 45, 50)')
  expect(await page.locator('[data-slot="main.conversation"] > section').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(70, 75, 80)')
})

test('settings import local files into IndexedDB and retain independent region values', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('启用此区域', { exact: true }).check()
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
  await page.getByLabel('导入本地图片', { exact: true }).setInputFiles({ name: 'local.png', mimeType: 'image/png', buffer: pixel })
  await expect(page.getByRole('status')).toContainText('已导入 1 张图片')
  await page.getByLabel('图片不透明度（0–1）').fill('0.25')
  await page.getByLabel('轮播间隔（秒，0 表示停止）').fill('0')
  await page.getByRole('button', { name: '侧边栏', exact: true }).click()
  await page.getByLabel('启用此区域', { exact: true }).check()
  await page.getByLabel('图片地址', { exact: true }).fill('https://example.test/sidebar.png')
  await page.getByRole('button', { name: '添加图片地址', exact: true }).click()
  await page.getByLabel('图片不透明度（0–1）').fill('0.4')
  await page.getByRole('button', { name: '保存并应用' }).click()
  await expect(page.getByRole('status')).toContainText('已保存并应用')
  await expect(page.locator('#chat [data-dsh-background-layer]')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('.bg-image img')).toHaveAttribute('src', /^blob:/)
  await expect(page.getByLabel('图片不透明度（0–1）')).toHaveValue('0.25')
  await expect(page.getByLabel('轮播间隔（秒，0 表示停止）')).toHaveValue('0')
  await page.getByRole('button', { name: '侧边栏', exact: true }).click()
  await expect(page.getByLabel('图片不透明度（0–1）')).toHaveValue('0.4')
  await expect(page.locator('.bg-image img')).toHaveAttribute('src', 'https://example.test/sidebar.png')
})



test('only three region tabs remain and built-in Settings remains readable through transparent portal', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.bg-tabs button')).toHaveCount(3)
  await expect(page.getByRole('button', { name: '会话列表', exact: true })).toHaveCount(0)
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--dsw-alias-bg-layer-2', 'white')
    const overlay = document.createElement('div')
    overlay.setAttribute('role', 'presentation')
    overlay.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:1000'
    overlay.innerHTML = '<div aria-hidden="true" style="position:absolute;inset:0;background:rgba(0,0,0,.24);backdrop-filter:blur(5px)"></div><div data-shortcut-modal="settings" role="dialog" style="position:relative;width:700px;height:300px;background-color:white;color:black"><nav><button id="modal-models" style="color:white;background-color:blue">Models</button></nav><input value="readable"></div>'
    document.body.append(overlay)
    ;(window as any).fixture.apply({ fullscreen: { images: ['data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2220%22%20height%3D%2220%22%3E%3Crect%20width%3D%2220%22%20height%3D%2220%22%20fill%3D%22%2361bdec%22%2F%3E%3C%2Fsvg%3E'], opacity: 1 } })
  })
  const panel = page.locator('[data-shortcut-modal="settings"]')
  const styles = await panel.evaluate(element => ({ opacity: getComputedStyle(element).opacity, background: getComputedStyle(element).backgroundColor }))
  expect(styles.opacity).toBe('1')
  expect(styles.background).toContain('0.3')
  await page.locator('#modal-models').click()
  expect(await page.locator('#modal-models').evaluate(element => getComputedStyle(element).opacity)).toBe('1')
  expect(await panel.locator('input').inputValue()).toBe('readable')
  await page.screenshot({ path: 'tests/artifacts/settings-portal-fixture.png', fullPage: true })
  await page.evaluate(() => (window as any).fixture.apply({ enabled: false }))
  expect(await panel.evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(255, 255, 255)')
})

test('sidebar workspace bottom fade clears locally while rows and scroll remain usable', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = '.test-workspace::after{content:"";height:24px;background:linear-gradient(180deg,transparent,var(--dsw-specific-sidebar-fill));position:absolute;bottom:0;left:0;right:0;pointer-events:none}'
    document.head.append(style)
    const sidebar = document.querySelector('#sidebar')!
    sidebar.innerHTML = '<div data-slot="sidebar.workspaces"><div class="test-workspace" style="position:relative;background-color:rgb(25,30,35);--dsw-specific-sidebar-fill:rgb(10,11,12);overflow-y:auto;height:160px"><button id="session-row" style="background-color:blue;border:1px solid red" onclick="this.dataset.clicked=1">Session row</button><div style="height:600px">Scrollable content</div></div></div><footer id="account-footer" style="background-color:rgb(50,51,52)">Account</footer>'
    ;(window as any).fixture.apply({ sidebar: { images: ['data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2220%22%20height%3D%2220%22%3E%3Crect%20width%3D%2220%22%20height%3D%2220%22%20fill%3D%22%2361bdec%22%2F%3E%3C%2Fsvg%3E'], opacity: 1 } })
  })
  const workspace = page.locator('.test-workspace')
  expect(await workspace.evaluate(element => getComputedStyle(element, '::after').backgroundImage)).not.toContain('rgb(10, 11, 12)')
  await page.locator('#session-row').click()
  await expect(page.locator('#session-row')).toHaveAttribute('data-clicked', '1')
  expect(await page.locator('#session-row').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(0, 0, 255)')
  expect(await page.locator('#account-footer').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(50, 51, 52)')
  await workspace.evaluate(element => { element.scrollTop = 300 })
  expect(await workspace.evaluate(element => element.scrollTop)).toBe(300)
  await page.evaluate(() => (window as any).fixture.dispose())
  expect(await workspace.evaluate(element => getComputedStyle(element, '::after').backgroundImage)).toContain('rgb(10, 11, 12)')
})

test('trajectory priority and independently randomized right sidebar survive hide/reopen while controls remain usable', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const data = (color: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="${color}"/></svg>`)}`
    document.querySelector('#chat')!.innerHTML += '<div data-slot="conversation.view"><section id="trajectory-fixture" data-conversation-composer-overlay style="position:relative;min-height:180px;background-color:rgb(12,13,14)"><div role="toolbar" id="trace-toolbar" style="background-color:rgb(30,31,32)"><button id="trace-row" style="background-color:blue" onclick="this.dataset.clicked=1">Trace row</button></div><section><div id="trace-plot" style="background-color:rgb(33,34,35)"><span id="trace-bar" style="background-color:red">Plot bar</span></div></section><div style="background-color:rgb(15,16,17)"><div data-trajectory-scroll style="height:120px;overflow:auto"><div role="table" style="background-color:rgb(18,19,20)">Trace content</div></div></div></section></div>'
    const right = document.createElement('div')
    right.innerHTML = '<section id="right-fixture" data-sidebar-right-session="fixture" data-sidebar-right-panel="normal" aria-hidden="true" style="position:relative;min-height:220px"><div data-dockkit-host="dock"><div data-dockkit-pane="pane" data-dockkit-content style="background-color:rgb(25,26,27)"><div data-sidebar-right-guide style="background-color:rgb(28,29,30)"><button id="right-row" onclick="this.dataset.clicked=1">Right control</button></div></div></div></section>'
    document.body.append(right)
    Math.random = () => 0.99
    ;(window as any).surfaceColors = { fullscreen: data('#f1a636'), chat: data('#61bdec'), sidebar: [data('#a4d470'), data('#de84ce'), data('#947ede')] }
    const colors = (window as any).surfaceColors
    ;(window as any).fixture.apply({ fullscreen: { images: [colors.fullscreen], opacity: 1 }, chat: { images: [colors.chat], opacity: 1 }, sidebar: { images: colors.sidebar, random: false, interval: 0, opacity: 1, right: { size: 'contain', position: 'left top' }, styles: [{}, {}, { opacity: 0.7, size: '80% auto', position: 'right bottom', blur: 1 }] } })
  })
  const images = (root: string) => page.locator(root).evaluate(element => {
    let current: Element | null = element
    while (current) {
      const planes = [...current.querySelectorAll(':scope > [data-dsh-background-layer] [data-dsh-background-plane], :scope > [data-dockkit-host] [data-dsh-background-plane]')].filter(plane => getComputedStyle(plane).opacity !== '0')
      if (planes.length) return planes.map(plane => decodeURIComponent(getComputedStyle(plane).backgroundImage)).join(' ')
      current = current.parentElement
    }
    return ''
  })
  await expect.poll(() => images('#trajectory-fixture')).toContain('#61bdec')
  expect(await page.locator('#trajectory-fixture').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  for (const selector of ['#trace-toolbar', '#trace-plot']) expect(await page.locator(selector).evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  expect(await page.locator('#trace-row').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(0, 0, 255)')
  expect(await page.locator('#trace-bar').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(255, 0, 0)')
  await page.locator('#trace-row').click()
  await expect(page.locator('#trace-row')).toHaveAttribute('data-clicked', '1')
  await expect(page.locator('#right-fixture [data-dsh-background-layer]')).toHaveCount(0)
  await page.evaluate(() => { const right = document.querySelector('#right-fixture')!; right.setAttribute('data-sidebar-right-open', ''); right.removeAttribute('aria-hidden') })
  await expect.poll(() => images('#right-fixture')).toContain('#947ede')
  const activeRight = page.locator('#right-fixture [data-dsh-background-plane]').filter({ visible: true }).first()
  expect(await activeRight.evaluate(element => getComputedStyle(element).backgroundSize)).toBe('contain')
  expect(await activeRight.evaluate(element => getComputedStyle(element).backgroundPosition)).toBe('0% 0%')
  expect(await page.locator('#right-fixture [data-dockkit-content]').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  await expect.poll(() => images('#sidebar')).toContain('#a4d470')
  await page.locator('#right-row').click()
  await expect(page.locator('#right-row')).toHaveAttribute('data-clicked', '1')
  expect(await page.locator('#right-row').evaluate(element => getComputedStyle(element).opacity)).toBe('1')
  await page.screenshot({ path: 'tests/artifacts/v013-trajectory-right-fixture.png', fullPage: true })
  await page.evaluate(() => { const right = document.querySelector('#right-fixture')!; right.removeAttribute('data-sidebar-right-open'); right.setAttribute('aria-hidden', 'true'); Math.random = () => 0.4 })
  await expect(page.locator('#right-fixture [data-dsh-background-layer]')).toHaveCount(0)
  await page.evaluate(() => { const right = document.querySelector('#right-fixture')!; right.setAttribute('data-sidebar-right-open', ''); right.removeAttribute('aria-hidden') })
  await expect.poll(() => images('#right-fixture')).toContain('#de84ce')
  await expect.poll(() => images('#sidebar')).toContain('#a4d470')
  await page.evaluate(() => { const colors = (window as any).surfaceColors; (window as any).fixture.apply({ fullscreen: { images: [colors.fullscreen], opacity: 1 }, chat: { images: [] }, sidebar: { images: [] } }) })
  await expect.poll(() => images('#trajectory-fixture')).toContain('#f1a636')
  await expect(page.locator('#right-fixture [data-dsh-background-layer]')).toHaveCount(0)
  await page.evaluate(() => (window as any).fixture.dispose())
  expect(await page.locator('#trajectory-fixture').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(12, 13, 14)')
  await expect(page.locator('[data-dsh-background-layer]')).toHaveCount(0)
})



test('right layout persists independently and height-fit planes follow resized native pane geometry', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => (window as any).fixture.apply({ sidebar: { images: ['data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22200%22%20height%3D%22100%22%3E%3Crect%20width%3D%22200%22%20height%3D%22100%22%20fill%3D%22%2361bdec%22%2F%3E%3C%2Fsvg%3E'], size: '50% auto', position: 'right bottom', interval: 0, transition: 0 } }))
  await page.reload()
  const addRight = () => page.evaluate(() => {
    const right = document.createElement('section')
    right.id = 'layout-right'
    right.setAttribute('data-sidebar-right-session', 'layout-fixture')
    right.setAttribute('data-sidebar-right-panel', 'push')
    right.setAttribute('data-sidebar-right-open', '')
    right.innerHTML = '<div data-dockkit-host="dock"><section id="layout-pane" data-dockkit-pane="pane" data-dockkit-content style="position:relative;width:600px;height:400px"><button id="layout-control" onclick="this.dataset.clicked=1">Right control</button></section></div>'
    document.body.append(right)
  })
  await addRight()
  const rightPlane = page.locator('#layout-pane [data-dsh-background-plane]').first()
  const leftPlane = page.locator('#sidebar > [data-dsh-background-layer] [data-dsh-background-plane]').first()
  await expect(rightPlane).toHaveCSS('background-size', 'auto 100%')
  await expect(rightPlane).toHaveCSS('background-position', '50% 50%')
  await expect(leftPlane).toHaveCSS('background-size', '50% auto')
  await page.getByRole('button', { name: '侧边栏', exact: true }).click()
  await page.getByRole('combobox', { name: '右侧图片缩放方式', exact: true }).selectOption('custom')
  await page.getByLabel('右侧自定义图片尺寸', { exact: true }).fill('50% auto')
  await page.getByLabel('右侧图片位置', { exact: true }).fill('right bottom')
  await page.getByRole('button', { name: '保存并应用', exact: true }).click()
  await expect(rightPlane).toHaveCSS('background-size', '50% auto')
  await expect(rightPlane).toHaveCSS('background-position', '100% 100%')
  await expect(leftPlane).toHaveCSS('background-size', '50% auto')
  await page.reload()
  await page.getByRole('button', { name: '侧边栏', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '右侧图片缩放方式', exact: true })).toHaveValue('custom')
  await expect(page.getByLabel('右侧自定义图片尺寸', { exact: true })).toHaveValue('50% auto')
  await expect(page.getByLabel('右侧图片位置', { exact: true })).toHaveValue('right bottom')
  await addRight()
  await expect(rightPlane).toHaveCSS('background-size', '50% auto')
  await page.getByRole('button', { name: '恢复右侧铺满', exact: true }).click()
  await page.getByRole('button', { name: '保存并应用', exact: true }).click()
  await expect(rightPlane).toHaveCSS('background-size', 'auto 100%')
  for (const [width, height] of [[300, 500], [700, 250]]) {
    await page.locator('#layout-pane').evaluate((element, dimensions) => { element.style.width = `${dimensions[0]}px`; element.style.height = `${dimensions[1]}px` }, [width, height])
    const paneBounds = await page.locator('#layout-pane').boundingBox()
    const planeBounds = await rightPlane.boundingBox()
    expect(planeBounds).toEqual(paneBounds)
    await expect(rightPlane).toHaveCSS('background-size', 'auto 100%')
  }
  await page.locator('#layout-control').click()
  await expect(page.locator('#layout-control')).toHaveAttribute('data-clicked', '1')
  await expect(leftPlane).toHaveCSS('background-size', '50% auto')
  await page.screenshot({ path: 'tests/artifacts/right-independent-layout-fixture.png', fullPage: true })
})
