import { afterEach, expect, it, vi } from 'vitest'
import { mountBackgrounds } from '../src/renderer'
import { normalizeConfig } from '../src/config'

let controller: ReturnType<typeof mountBackgrounds> | undefined
afterEach(() => { controller?.dispose(); document.body.innerHTML = '' })

it('clears message fills only in mounted regions, handles new messages and restores native styles', async () => {
  const message = '<div class="hash_userStack"><div class="hash_bubble" style="background-color:rgb(20,30,40)!important;color:rgb(220,230,240)">Message</div></div><div data-chat-node-key="answer" style="background-color:gray"><pre style="background-color:navy">Code</pre><button style="background-color:blue">Copy</button></div><div data-context-injection-body style="background-color:silver">Context</div><div data-variant="others"><pre class="hash_body" style="background-color:gray">Output</pre></div><div data-message-attachments><span class="hash_fileCard" style="background-color:white">Attachment</span></div>'
  document.body.innerHTML = `<main id="chat" data-slot="conversation.chat.flow">${message}</main><section id="outside">${message}</section>`
  const config = normalizeConfig({ chat: { images: ['https://example.test/chat.png'] } })
  controller = mountBackgrounds(document, config, { chat: '#chat', fullscreen: '#none', sidebar: '#none' })
  const bubble = document.querySelector<HTMLElement>('#chat .hash_bubble')!
  expect(getComputedStyle(bubble).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  expect(bubble.style.color).toBe('rgb(220, 230, 240)')
  for (const selector of ['[data-chat-node-key]', '[data-context-injection-body]', '.hash_body', '.hash_fileCard']) {
    expect(getComputedStyle(document.querySelector<HTMLElement>('#chat ' + selector)!).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  }
  expect(getComputedStyle(document.querySelector<HTMLElement>('#chat button')!).backgroundColor).toBe('rgb(0, 0, 255)')
  expect(getComputedStyle(document.querySelector<HTMLElement>('#chat [data-chat-node-key] pre')!).backgroundColor).toBe('rgb(0, 0, 128)')
  expect(getComputedStyle(document.querySelector<HTMLElement>('#outside .hash_bubble')!).backgroundColor).toBe('rgb(20, 30, 40)')
  document.querySelector('#chat')!.insertAdjacentHTML('beforeend', '<div class="next_userStack"><div id="new-bubble" class="next_bubble" style="background-color:red">New</div></div>')
  await Promise.resolve(); await Promise.resolve()
  expect(getComputedStyle(document.querySelector<HTMLElement>('#new-bubble')!).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  controller.update(normalizeConfig({ enabled: false }))
  expect(bubble.style.backgroundColor).toBe('rgb(20, 30, 40)')
  expect(bubble.style.getPropertyPriority('background-color')).toBe('important')
  expect(document.querySelector<HTMLElement>('#new-bubble')!.style.backgroundColor).toBe('red')
  controller.update(config)
  expect(getComputedStyle(bubble).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  controller.dispose()
  expect(bubble.style.backgroundColor).toBe('rgb(20, 30, 40)')
})

it('uses one glass layer for nested code blocks and restores every original fill and filter', () => {
  document.body.innerHTML = `<main id="chat" data-slot="conversation.chat.flow"><div data-chat-node-key="answer"><div class="hash_markdown">
    <p><code id="inline" style="background-color:gray;backdrop-filter:blur(2px)!important">Version</code></p>
    <div class="md-code-block" style="background-color:black;background-image:linear-gradient(black,black)">
      <div id="banner-wrap" style="background-color:black"><div data-code-block-banner style="background-color:black"><button>Copy</button></div></div>
      <div data-code-block-content style="background-color:black"><pre class="shiki" style="background-color:navy!important"><code><span style="color:rgb(100,120,140)">text</span></code></pre></div>
    </div></div><div data-presented-file style="background-color:gray">file</div></div></main>
    <pre id="outside" style="background-color:black">outside</pre>`
  const root = document.querySelector<HTMLElement>('.md-code-block')!
  const code = root.querySelector<HTMLElement>('pre')!
  const inline = document.querySelector<HTMLElement>('#inline')!
  const original = [root, code, inline].map(el => ['background-color', 'background-image', 'backdrop-filter'].map(prop => [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]))
  controller = mountBackgrounds(document, normalizeConfig({ chat: { images: ['https://example.test/chat.png'] } }), { chat: '#chat', fullscreen: '#none', sidebar: '#none' })
  for (const el of [root, inline, document.querySelector<HTMLElement>('[data-presented-file]')!]) {
    expect(getComputedStyle(el).backdropFilter).toBe('blur(6px)')
    expect(el.style.filter).toBe('')
    expect(getComputedStyle(el).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  }
  for (const el of root.querySelectorAll<HTMLElement>('#banner-wrap, [data-code-block-banner], [data-code-block-content], pre, pre > code')) {
    expect(getComputedStyle(el).backgroundColor).toBe('rgba(0, 0, 0, 0)')
  }
  expect(getComputedStyle(code).backdropFilter).toBe('none')
  expect(root.querySelector<HTMLElement>('span')!.style.color).toBe('rgb(100, 120, 140)')
  expect(document.querySelector<HTMLElement>('[data-chat-node-key]')!.style.backdropFilter).toBe('')
  expect(getComputedStyle(document.querySelector<HTMLElement>('#outside')!).backgroundColor).toBe('rgb(0, 0, 0)')
  controller.update(normalizeConfig({ chat: { images: [] } }))
  expect([root, code, inline].map(el => ['background-color', 'background-image', 'backdrop-filter'].map(prop => [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]))).toEqual(original)
})

it('reassigns blur when a streamed block moves into and out of another block', async () => {
  document.body.innerHTML = '<main id="chat" data-slot="conversation.chat.flow"><div class="hash_markdown"><p><code id="inline" style="backdrop-filter:blur(2px)!important">version</code></p></div><div data-context-injection-body id="context"></div></main><section id="outside"></section>'
  const config = normalizeConfig({ chat: { images: ['https://example.test/chat.png'] } })
  controller = mountBackgrounds(document, config, { chat: '#chat', fullscreen: '#none', sidebar: '#none' })
  const code = document.querySelector<HTMLElement>('#inline')!
  const markdown = code.closest('.hash_markdown')!
  const context = document.querySelector<HTMLElement>('#context')!
  expect(getComputedStyle(code).backdropFilter).toBe('blur(6px)')
  context.append(markdown)
  await vi.waitFor(() => expect(getComputedStyle(code).backdropFilter).toBe('none'))
  document.querySelector('#chat')!.append(markdown)
  await vi.waitFor(() => expect(getComputedStyle(code).backdropFilter).toBe('blur(6px)'))
  document.querySelector('#outside')!.append(markdown)
  await vi.waitFor(() => expect(code.style.backdropFilter).toBe('blur(2px)'))
  expect(code.style.getPropertyPriority('backdrop-filter')).toBe('important')
  expect(code.style.backgroundColor).toBe('')
})
