// Shots of the player's chrome (the slide sidebar, collapsed and expanded, and the control dock) at several window sizes, so a layout problem
// (the dock covering the slide, a sidebar squeezing the stage, a clipped label) is seen at a glance. READ-ONLY: it opens pages by URL, moves the mouse
// and takes screenshots; every non-GET request is aborted.
//   node scripts/client-presentation/chrome-shots.mjs --deck g2g|scholarclone [--base http://localhost:3513] [--out <dir>] [--slides 1,6,203,215]
//        [--states collapsed,expanded] [--viewports 1920x1080,1366x768,1280x720,1024x768]
// Each shot opens /module/lms/learning/client-presentation/<deck>?slide=<n>&beat=99&nav=<open|closed> (expanded = nav=open, collapsed = nav=closed), waits for the
// entrance, moves the mouse once over the stage so the controls are shown (they hide again after 3.2 s) and takes the picture right away.
// Writes <out>/<deck>-s<n>-<state>-<w>x<h>.png and, per viewport, contact sheets <out>/sheet-<w>x<h>-<k>.png (3 columns, each tile named by its file).
// Prints one line per shot: the stage rect (.cp-frame), the dock rect ([data-cp-dock]), the sidebar rect ([data-cp-nav-panel] / [data-cp-nav-rail]) and
// "dock over stage": yes when the dock overlaps the stage's vertical extent (the px overlap in y and in x are printed too, so a dock that merely sits beside the stage can be told apart).
import { createRequire } from 'node:module'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1] }
const DECK = arg('deck', 'g2g')
if (DECK !== 'g2g' && DECK !== 'scholarclone') { console.error('--deck must be g2g or scholarclone'); process.exit(2) }
const base = arg('base', 'http://localhost:3513'); const out = arg('out', 'chrome-shots')
const slides = (arg('slides', null) ?? (DECK === 'g2g' ? '1,4,6,10,201,203,215' : '1,6,10,17')).split(',').map(Number).filter((n) => Number.isFinite(n) && n > 0)
const STATE_NAV = { collapsed: 'closed', expanded: 'open' }
const states = (arg('states', 'collapsed,expanded')).split(',').map((s) => s.trim()).filter(Boolean)
for (const s of states) if (!STATE_NAV[s]) { console.error(`--states: "${s}" is not collapsed or expanded`); process.exit(2) }
const viewports = (arg('viewports', '1920x1080,1366x768,1280x720,1024x768')).split(',').map((v) => { const m = /^(\d+)x(\d+)$/.exec(v.trim()); if (!m) { console.error(`--viewports: "${v}" is not <w>x<h>`); process.exit(2) } return { w: Number(m[1]), h: Number(m[2]) } })

const require = createRequire('C:/Users/MILAN/Downloads/lms_k12/')
const { chromium } = require('playwright-core')
const sharp = createRequire('C:/Users/MILAN/Downloads/g2gv0/package.json')('sharp')
const exe = (() => { try { return readdirSync(process.env.LOCALAPPDATA + '/ms-playwright').filter((d) => d.startsWith('chromium-') && !d.includes('headless')).map((d) => `${process.env.LOCALAPPDATA}/ms-playwright/${d}/chrome-win64/chrome.exe`)[0] } catch { return undefined } })()
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ executablePath: exe, headless: true }))

// Runs in the page: the rects the lead cares about, in CSS pixels of the window.
const measure = () => {
  const rect = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), opacity: Number(cs.opacity), hidden: cs.display === 'none' || cs.visibility === 'hidden' } }
  return { win: { w: window.innerWidth, h: window.innerHeight }, frame: rect('.cp-frame'), dock: rect('[data-cp-dock]'), panel: rect('[data-cp-nav-panel]'), rail: rect('[data-cp-nav-rail]') }
}
const fmt = (r) => (r ? `${r.x},${r.y} ${r.w}x${r.h}` : 'none')
const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))

const shots = []   // { vp, file, name, ok }
for (const vp of viewports) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } })
  await ctx.addCookies([{ name: 'gtg-session', value: '1', domain: new URL(base).hostname, path: '/' }])
  await ctx.addInitScript(() => {
    localStorage.setItem('userData', JSON.stringify({ user_id: 1, token: 'local-test-session', sub_institute_id: 6, syear: 2026 }))
    localStorage.setItem('gtg-session', JSON.stringify({ user: { id: 1, email: 'test@local', name: 'Local test', role: 'admin', profileName: 'Admin', subInstituteId: 6, syear: 2026 }, isAuthenticated: true, isLoading: false }))
  })
  const page = await ctx.newPage()
  await page.route('**/*', (route) => { const m = route.request().method(); return m === 'GET' || m === 'HEAD' || m === 'OPTIONS' ? route.continue() : route.abort() })
  for (const n of slides) {
    for (const state of states) {
      const name = `${DECK}-s${n}-${state}-${vp.w}x${vp.h}`; const file = `${out}/${name}.png`
      let ok = false
      try {
        await page.goto(`${base}/module/lms/learning/client-presentation/${DECK}?slide=${n}&beat=99&nav=${STATE_NAV[state]}`, { waitUntil: 'domcontentloaded', timeout: 90000 })
        await page.waitForSelector('.cp-scene', { timeout: 20000 })
        await page.waitForTimeout(3500)   // the entrance, and the controls have hidden themselves by now
        const box = await page.locator('.cp-frame').first().boundingBox()
        await page.mouse.move(box ? box.x + box.width / 2 : vp.w / 2, box ? box.y + box.height / 2 : vp.h / 2)   // one move over the stage: the controls show for 3.2 s
        await page.waitForTimeout(250)   // let their fade-in finish
        const m = await page.evaluate(measure)
        writeFileSync(file, await page.screenshot())   // well inside the 3.2 s
        ok = true
        const side = m.panel ? `nav-panel ${fmt(m.panel)}${m.rail ? `, nav-rail ${fmt(m.rail)}` : ''}` : m.rail ? `nav-rail ${fmt(m.rail)}` : 'sidebar none'
        const oy = m.frame && m.dock ? overlap(m.frame.y, m.frame.y + m.frame.h, m.dock.y, m.dock.y + m.dock.h) : 0
        const ox = m.frame && m.dock ? overlap(m.frame.x, m.frame.x + m.frame.w, m.dock.x, m.dock.x + m.dock.w) : 0
        const shown = m.dock ? (m.dock.hidden || m.dock.opacity < 0.5 ? ' [dock NOT visible: opacity ' + m.dock.opacity + ']' : '') : ''
        console.log(`${name}: stage ${fmt(m.frame)} | dock ${fmt(m.dock)}${shown} | ${side} | dock over stage: ${oy > 0 ? 'yes' : 'no'} (y ${oy}px, x ${ox}px)`)
      } catch (e) { console.log(`${name}: no picture (${String(e).slice(0, 110)})`) }
      shots.push({ vp, file, name, ok })
    }
  }
  await ctx.close()
}
await browser.close()

// Contact sheets, one series per viewport: three tiles across, up to nine tiles a sheet, the file name on each tile.
const TW = 640; const GAP = 10; const PER = 9; let sheets = 0
for (const vp of viewports) {
  const mine = shots.filter((s) => s.vp === vp); const TH = Math.round((TW * vp.h) / vp.w)
  for (let k = 0; k * PER < mine.length; k++) {
    const part = mine.slice(k * PER, k * PER + PER); const rows = Math.ceil(part.length / 3)
    const layers = []
    for (const [i, t] of part.entries()) {
      const x = GAP + (i % 3) * (TW + GAP); const y = GAP + Math.floor(i / 3) * (TH + GAP)
      const tile = t.ok ? await sharp(readFileSync(t.file)).resize(TW, TH, { fit: 'fill' }).png().toBuffer() : await sharp({ create: { width: TW, height: TH, channels: 3, background: '#444' } }).png().toBuffer()
      layers.push({ input: tile, left: x, top: y })
      const text = t.ok ? t.name : `${t.name} (no picture)`; const lw = Math.min(TW - 12, 18 + text.length * 10)
      layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${lw}" height="30"><rect width="${lw}" height="30" rx="5" fill="#ff2d55"/><text x="9" y="21" font-family="Arial" font-size="17" font-weight="700" fill="#fff">${text}</text></svg>`), left: x + 6, top: y + 6 })
    }
    await sharp({ create: { width: TW * 3 + GAP * 4, height: TH * rows + GAP * (rows + 1), channels: 3, background: '#222' } }).composite(layers).png().toFile(`${out}/sheet-${vp.w}x${vp.h}-${k + 1}.png`)
    sheets++
  }
}
console.log(`${shots.filter((s) => s.ok).length} of ${shots.length} shots, ${sheets} sheet(s) in ${out}`)
