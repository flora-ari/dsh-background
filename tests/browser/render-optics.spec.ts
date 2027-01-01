import { expect, test } from '@playwright/test'

test('streamed glass and aligned composer, menu and settings projections follow the same decoded planes', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const chat = document.querySelector('#chat')!
    chat.innerHTML = `<div data-slot="conversation.chat.flow"><div data-chat-node-key="a"><div class="hash_markdown">
      <div class="md-code-block" style="background-color:black"><pre style="background-color:navy!important">sample</pre></div>
    </div></div></div><section data-composer-seat data-conversation-region="composer" style="background-image:linear-gradient(red, blue)">
      <div data-composer-card style="background-color:green;height:100px">
        <button class="hash_add" aria-haspopup="listbox">+</button>
        <div data-trigger-menu data-menu-material style="position:absolute;top:-40px;width:100px;height:40px;background-color:red">Menu</div>
      </div></section>`
    const image = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="5" height="5"><rect width="5" height="5" fill="blue"/></svg>')
    ;(window as any).fixture.apply({ chat: { images: [image], opacity: .3 } })
  })
  const code = page.locator('#chat .md-code-block')
  await expect(code).toHaveCSS('backdrop-filter', 'blur(6px)')
  await expect(code.locator('pre')).toHaveCSS('backdrop-filter', 'none')
  await expect(code.locator('pre')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await code.evaluate(root => root.insertAdjacentHTML('beforeend', '<div data-presented-file style="background-color:gray">output</div>'))
  await expect(code.locator('[data-presented-file]')).toHaveCSS('backdrop-filter', 'none')
  await expect(page.locator('[data-composer-seat]')).toHaveCSS('background-image', 'none')
  await expect(page.locator('[data-trigger-menu]')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(page.locator('[data-dsh-composer-scene]')).toHaveCount(2)
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', `<div role="presentation"><div aria-hidden="true"></div><section data-shortcut-modal="settings" style="position:fixed;inset:80px;background-color:white"></section></div>`)
  })
  const layer = page.locator('#chat > [data-dsh-background-layer]')
  for (const selector of ['[data-composer-card]', '[data-trigger-menu]', '[data-shortcut-modal="settings"]']) {
    const settings = selector.includes('settings')
    const kind = settings ? 'settings' : 'composer'
    const scene = page.locator(`${selector} > [data-dsh-${kind}-background] > [data-dsh-${kind}-scene]`)
    await expect(scene).toHaveCSS('filter', settings ? 'blur(6px)' : 'blur(4px)')
    await expect(scene.locator(`[data-dsh-${kind}-plane]`).first()).toHaveCSS('background-image', /data:image\/svg/)
    await expect.poll(() => scene.boundingBox()).toEqual(await layer.boundingBox())
  }
  await page.evaluate(() => (window as any).fixture.dispose())
  await expect(page.locator('[data-dsh-background-owner]')).toHaveCount(0)
  await expect(code.locator('pre')).toHaveCSS('background-color', 'rgb(0, 0, 128)')
  await expect(code).toHaveCSS('background-color', 'rgb(0, 0, 0)')
})
