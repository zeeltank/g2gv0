// Stills of the film for design review: node shot.mjs --times 1,2.5,3.6 [--out dir] [--only 1] [--base http://127.0.0.1:3320] [--page /g2g.html]
//   --sheet <prefix> tiles the stills into contact sheets <out>/<prefix>-1.png, -2.png ... (--per 6 stills per sheet, --cols 2, --scale 0.5, each labelled with its time)
// Uses the installed Google Chrome on the NVIDIA GPU (the flags found by the research); aborts if the renderer is a software one.
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1] }
const { chromium } = createRequire('C:/Users/MILAN/Downloads/lms_k12/')('playwright-core')
const times = arg('times', '0').split(',').map(Number)
const out = arg('out', 'out/stills'); mkdirSync(out, { recursive: true })
const sheet = arg('sheet', null); const per = Number(arg('per', 6)), cols = Number(arg('cols', 2)), scale = Number(arg('scale', 0.5)); const shots = []
const base = arg('base', 'http://127.0.0.1:3320'); const only = arg('only', null); const pagePath = arg('page', '/')
const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--ignore-gpu-blocklist'] })
const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage()
const errs = []
page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)))
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)) })
await page.goto(`${base}${pagePath}?render=1${only ? '&only=' + only : ''}`, { waitUntil: 'load' })
await page.waitForFunction('window.__ready === true', null, { timeout: 120000 })
const gl = await page.evaluate(() => window.__gl)
console.log('renderer:', gl.renderer)
if (/swiftshader|microsoft basic/i.test(gl.renderer)) { console.log('FAIL software renderer'); process.exit(1) }
for (const t of times) {
  const t0 = Date.now()
  await page.evaluate((x) => window.seek(x), t)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const file = join(out, `t${String(t).replace('.', '_')}.png`)
  await page.screenshot({ path: file }); shots.push({ t, file })
  console.log('t', t, Date.now() - t0, 'ms')
}
if (sheet) {   // contact sheets: --per stills each, --cols wide, every still scaled by --scale and labelled with its time
  const tw = Math.round(1920 * scale), th = Math.round(1080 * scale)
  const sp = await (await browser.newContext({ viewport: { width: tw * cols, height: th * Math.ceil(per / cols) } })).newPage()
  for (let k = 0; k * per < shots.length; k++) {
    const part = shots.slice(k * per, (k + 1) * per)
    await sp.setContent(`<body style="margin:0;background:#222;display:grid;grid-template-columns:repeat(${cols},${tw}px)">` + part.map((s) => `<div style="position:relative"><img style="display:block;width:${tw}px" src="data:image/png;base64,${readFileSync(s.file).toString('base64')}"><b style="position:absolute;left:8px;top:6px;font:700 20px sans-serif;color:#ff0;background:#000a;padding:2px 6px">t ${s.t}</b></div>`).join('') + '</body>')
    await sp.screenshot({ path: join(out, `${sheet}-${k + 1}.png`), fullPage: true })
    console.log('sheet', join(out, `${sheet}-${k + 1}.png`))
  }
}
if (errs.length) console.log('ERRORS', errs.join('\n'))
await browser.close()
