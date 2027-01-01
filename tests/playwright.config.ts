import { existsSync } from 'node:fs'
import { chromium, defineConfig } from '@playwright/test'

const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH
  ?? (existsSync(chromium.executablePath()) ? undefined : [
    `${process.env.ProgramFiles}/Google/Chrome/Application/chrome.exe`,
    `${process.env['ProgramFiles(x86)']}/Microsoft/Edge/Application/msedge.exe`,
  ].find(path => existsSync(path)))

export default defineConfig({
  testDir: './browser',
  outputDir: './artifacts/browser-results',
  reporter: [['list'], ['html', { outputFolder: 'tests/artifacts/browser-report', open: 'never' }]],
  use: { baseURL: 'http://127.0.0.1:4177', browserName: 'chromium', screenshot: 'only-on-failure', launchOptions: { executablePath } },
  webServer: { command: 'node tests/browser/server.mjs', cwd: '..', url: 'http://127.0.0.1:4177', reuseExistingServer: false },
})
