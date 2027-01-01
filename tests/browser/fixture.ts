import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { createApplication } from '../../src/application'
import { normalizeConfig } from '../../src/config'
import { createSettingsPanel, settingsMessages } from '../../src/settings'

const app = createApplication(window, { fullscreen: '#fullscreen', chat: '#chat', sidebar: '#sidebar' })
const root = createRoot(document.querySelector('#settings')!)
const Panel = createSettingsPanel(React, {}, {
  t: (key, params) => settingsMessages.zh[key].replace(/\{(\w+)\}/g, (_, name) => String(params?.[name])),
  subscribe: () => () => {}, getSnapshot: () => 'zh',
}, app.createSession)
root.render(React.createElement(Panel))
const session = app.createSession()
Object.assign(window, { fixture: {
  apply: (input: unknown) => session.save(normalizeConfig(input)),
  dispose: () => { root.unmount(); app.dispose() },
  actions: app.actions,
  session,
  React, createRoot,
} })
