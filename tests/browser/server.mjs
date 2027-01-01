import { build } from 'esbuild'
import { mkdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'

await mkdir('tests/artifacts', { recursive: true })
await build({ entryPoints: ['tests/browser/fixture.ts'], bundle: true, format: 'esm', outfile: 'tests/artifacts/fixture.js' })
const html = `<!doctype html><meta charset="utf-8"><title>Background integration fixture</title>
<style>body{margin:0;font-family:sans-serif}#fullscreen{min-height:100vh;padding:20px}#layout{display:grid;grid-template-columns:280px 1fr;gap:20px}#sidebar,#chat{position:relative;min-height:300px;padding:20px;border:1px solid #888}#sessionList{position:relative;min-height:160px;padding:12px;border:1px solid #888}</style>
<div id="fullscreen"><div id="layout"><aside id="sidebar"><h2>Sidebar</h2><div id="sessionList"><button>Session 1</button><button>Session 2</button></div></aside><main id="chat"><h1>Conversation</h1><p>Foreground remains readable and interactive.</p><button id="foreground">Send</button></main></div></div><div id="settings"></div><script type="module" src="/fixture.js"></script>`
createServer(async (request, response) => {
  if (request.url === '/fixture.js') { response.setHeader('content-type', 'text/javascript'); response.end(await readFile('tests/artifacts/fixture.js')); }
  else { response.setHeader('content-type', 'text/html'); response.end(html); }
}).listen(4177, '127.0.0.1')
