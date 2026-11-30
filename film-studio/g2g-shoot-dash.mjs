// Renders the drawn dashboards of the G2G tours (components/domain/lms/client-presentation/scenes/dash-art.tsx) ONCE to transparent PNGs at 2x,
// for the G2G film: node film-studio/g2g-shoot-dash.mjs [--out D:/client-presentation-assets/g2g-film/dash]
// Method: tsx loads dash-art.tsx, react-dom/server turns <DashArt kind=.../> into static markup (no hooks, no animation: the pointer, cursor and
// ripple carry opacity 0, so they do not show; every other element is drawn in its final state), Chrome screenshots the SVG with Manrope loaded.
// These are drawings with the words "Illustrative sample" in their own corner, not product screenshots.
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'

const here = dirname(fileURLToPath(import.meta.url))
const repo = join(here, '..')
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1] }
const out = arg('out', 'D:/client-presentation-assets/g2g-film/dash'); mkdirSync(out, { recursive: true })
const KINDS = ['task-dashboard', 'intelligence-findings', 'agent-dashboard', 'agent-analytics', 'agent-reflection', 'talent-dashboard', 'recruitment-board', 'my-capability', 'my-learning', 'my-assessment', 'workflows']

// a tsconfig that makes esbuild compile the JSX (the app's tsconfig says "preserve" for Next)
const tsconfig = join(tmpdir(), 'g2g-dash-tsconfig.json')
writeFileSync(tsconfig, JSON.stringify({ compilerOptions: { jsx: 'react-jsx', module: 'esnext', moduleResolution: 'bundler', target: 'es2022', esModuleInterop: true, paths: { '@/*': [repo.replace(/\\/g, '/') + '/*'] } } }))
const { tsImport } = await import(pathToFileURL(join(repo, 'node_modules/tsx/dist/esm/api/index.mjs')).href)
const { createElement } = await import(pathToFileURL(join(repo, 'node_modules/react/index.js')).href)
globalThis.React = await import(pathToFileURL(join(repo, 'node_modules/react/index.js')).href).then((m) => m.default ?? m)   // esbuild compiles the JSX with React.createElement
const server = await import(pathToFileURL(join(repo, 'node_modules/react-dom/server.node.js')).href)
const mod = await tsImport(pathToFileURL(join(repo, 'components/domain/lms/client-presentation/scenes/dash-art.tsx')).href, { parentURL: import.meta.url, tsconfig })
const DashArt = mod.DashArt

const font = readFileSync(join(repo, 'components/domain/lms/client-presentation/fonts/Manrope-latin.woff2')).toString('base64')
const { chromium } = createRequire('C:/Users/MILAN/Downloads/lms_k12/')('playwright-core')
const browser = await chromium.launch({ headless: true, channel: 'chrome' })
const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 })).newPage()
for (const kind of KINDS) {
  const svg = server.renderToStaticMarkup(createElement(DashArt, { kind }))
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face { font-family: 'Manrope'; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 200 800; }
    html, body { margin: 0; background: transparent; } svg { display: block; width: 1200px; height: 800px; } svg text { font-family: 'Manrope', sans-serif; }
    svg .da-sw-on, svg .da-empty { display: none; } /* states the pointer swaps in; drawn together they overlap in static markup */
  </style></head><body>${svg}</body></html>`
  await page.setContent(html, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(out, `${kind}.png`), omitBackground: true, clip: { x: 0, y: 0, width: 1200, height: 800 } })
  const hidden = await page.evaluate(() => [...document.querySelectorAll('.da-cursor,.da-ripple')].map((e) => e.getAttribute('opacity')))
  console.log(kind, 'svg bytes', svg.length, 'pointer opacity attrs', hidden.join(','))
}
await browser.close()
