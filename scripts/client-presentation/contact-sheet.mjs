// Contact sheets of a deck: every slide at its LAST beat, tiled 3 x 3 with the slide number on each tile, so a layout problem (a wrapped label, a title
// running past the margin, uneven columns) is seen at a glance. READ-ONLY: it opens pages by URL and takes screenshots; every non-GET request is aborted.
//   node scripts/client-presentation/contact-sheet.mjs [--deck g2g|scholarclone] [--base http://localhost:3513] [--out <dir>] [--slides 1,2,201] [--tile 800]
// Writes <out>/sheet-1.png, sheet-2.png ... (nine tiles each, the slide number in the bottom right corner of its tile).
import { createRequire } from 'node:module'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1] }
const base = arg('base', 'http://localhost:3513'); const out = arg('out', 'contact-sheets'); const DECK = arg('deck', 'g2g')
const only = arg('slides', null)?.split(',').map(Number); const TW = Number(arg('tile', 800)); const TH = Math.round((TW * 9) / 16)
const G2G = DECK === 'g2g'
const PLAN = JSON.parse(readFileSync(new URL(`../../lib/client-presentation/generated/${G2G ? 'g2g/' : ''}atlas-plan.json`, import.meta.url), 'utf8'))
const ALL = [...Array.from({ length: G2G ? 10 : 17 }, (_, i) => i + 1), ...PLAN.map((a) => a.n)].filter((n) => !only || only.includes(n))
const require = createRequire('C:/Users/MILAN/Downloads/lms_k12/')
const { chromium } = require('playwright-core')
const sharp = createRequire('C:/Users/MILAN/Downloads/g2gv0/package.json')('sharp')
const exe = (() => { try { return readdirSync(process.env.LOCALAPPDATA + '/ms-playwright').filter((d) => d.startsWith('chromium-') && !d.includes('headless')).map((d) => `${process.env.LOCALAPPDATA}/ms-playwright/${d}/chrome-win64/chrome.exe`)[0] } catch { return undefined } })()
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ executablePath: exe, headless: true }))
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
await ctx.addCookies([{ name: 'gtg-session', value: '1', domain: new URL(base).hostname, path: '/' }])
await ctx.addInitScript(() => {
  localStorage.setItem('userData', JSON.stringify({ user_id: 1, token: 'local-test-session', sub_institute_id: 6, syear: 2026 }))
  localStorage.setItem('gtg-session', JSON.stringify({ user: { id: 1, email: 'test@local', name: 'Local test', role: 'admin', profileName: 'Admin', subInstituteId: 6, syear: 2026 }, isAuthenticated: true, isLoading: false }))
})
const page = await ctx.newPage()
await page.route('**/*', (route) => { const m = route.request().method(); return m === 'GET' || m === 'HEAD' || m === 'OPTIONS' ? route.continue() : route.abort() })

const tiles = []
for (const n of ALL) {
  let buf = null
  try {
    await page.goto(`${base}/module/lms/learning/client-presentation/${DECK}?slide=${n}&beat=99`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    await page.waitForSelector('.cp-scene', { timeout: 20000 })
    await page.waitForTimeout(3500)
    buf = await page.screenshot()
  } catch (e) { console.log(`slide ${n}: no picture (${String(e).slice(0, 90)})`) }
  tiles.push({ n, buf: buf ? await sharp(buf).resize(TW, TH).png().toBuffer() : await sharp({ create: { width: TW, height: TH, channels: 3, background: '#444' } }).png().toBuffer() })
  console.log(`slide ${n} ${buf ? 'ok' : 'blank'}`)
}
await browser.close()

const GAP = 10; const PER = 9; let sheets = 0
for (let s = 0; s * PER < tiles.length; s++) {
  const part = tiles.slice(s * PER, s * PER + PER); const rows = Math.ceil(part.length / 3)
  const W = TW * 3 + GAP * 4; const H = TH * rows + GAP * (rows + 1)
  const layers = []
  part.forEach((t, i) => {
    const x = GAP + (i % 3) * (TW + GAP); const y = GAP + Math.floor(i / 3) * (TH + GAP)
    layers.push({ input: t.buf, left: x, top: y })
    const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="86" height="40"><rect width="86" height="40" rx="6" fill="#ff2d55"/><text x="43" y="29" font-family="Arial" font-size="26" font-weight="700" fill="#fff" text-anchor="middle">${t.n}</text></svg>`)
    layers.push({ input: label, left: x + TW - 92, top: y + TH - 46 })
  })
  await sharp({ create: { width: W, height: H, channels: 3, background: '#222' } }).composite(layers).png().toFile(`${out}/sheet-${s + 1}.png`)
  sheets++
}
console.log(`${tiles.length} slides in ${sheets} sheet(s) in ${out}`)
