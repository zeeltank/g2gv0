// Turns the approved, masked K12 captures into the optimised WebP pictures the deck and the PowerPoint use.
//   node scripts/client-presentation/process-screens.mjs [--from D:/client-presentation-incoming]
// Reads  docs/client-presentation/content/atlas/screens-approved.json: [{ id, dir, crop?: {x,y,w,h} }]  (dir = the capture folder under --from, e.g. k12b)
// Writes public/client-presentation/atlas/<id>.webp (1600 x 900, an optional crop of the 1920 x 1080 capture first) and
//        docs/client-presentation/atlas-screens.json (the register: where each picture came from, how it was masked, who authorised it).
// Only the captures listed as approved are used; a capture is approved after its still-readable text and the picture have been reviewed
// (capture-k12.mjs masks every page before the picture is taken; nothing unmasked is ever written).
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1] }
const from = arg('from', 'D:/client-presentation-incoming')
// --deck g2g reads content/g2g/screens-approved.json, writes public/client-presentation/g2g-atlas/ and docs/client-presentation/g2g-atlas-screens.json (ScholarClone's paths are the default)
const deck = arg('deck', 'scholarclone')
const G2G = deck === 'g2g'
const sharp = createRequire(join(root, 'package.json'))('sharp')
const approved = JSON.parse(readFileSync(join(root, 'docs/client-presentation/content', G2G ? 'g2g' : 'atlas', 'screens-approved.json'), 'utf8'))
const outDir = join(root, 'public/client-presentation', G2G ? 'g2g-atlas' : 'atlas'); mkdirSync(outDir, { recursive: true })
const register = []
for (const a of approved.screens) {
  const src = join(from, a.dir, `${a.id}.png`)
  if (!existsSync(src)) { console.log('missing', src); continue }
  let img = sharp(src)
  // redact: rectangles (in capture pixels) painted over with the page's own background colour before the crop (text a page shows that the masker cannot know is private)
  if (a.redact?.length) {
    const fills = []
    for (const r of a.redact) {
      const px = await sharp(src).extract({ left: Math.max(0, r.x - 20), top: Math.min(1079, r.y + Math.floor(r.h / 2)), width: 1, height: 1 }).raw().toBuffer()
      fills.push({ input: { create: { width: r.w, height: r.h, channels: 3, background: { r: px[0], g: px[1], b: px[2] } } }, left: r.x, top: r.y })
    }
    img = sharp(await sharp(src).composite(fills).png().toBuffer())
  }
  const c = a.crop ?? { x: 0, y: 0, w: 1920, h: 1080 }
  img = img.extract({ left: c.x, top: c.y, width: c.w, height: c.h }).resize(1600, 900, { fit: 'cover' })
  const outId = a.as ?? a.id   // `as`: the name the picture is published under (when the same page is reached through another menu path)
  const dst = join(outDir, `${outId}.webp`)
  await img.webp({ quality: 84 }).toFile(dst)
  register.push({ id: outId, file: `client-presentation/${G2G ? 'g2g-atlas' : 'atlas'}/${outId}.webp`, source: G2G ? 'G2G product (https://g2gv0.vercel.app, tenant 6 Admin login named by the owner)' : 'K12 product (live school, demo login)', captured_on: approved.captured_on, crop: a.crop ?? null, redact: a.redact ?? null, personal_data_masked: true, masked_by: `scripts/client-presentation/${G2G ? 'capture-g2g' : 'capture-k12'}.mjs (default-deny masker) and a review of the still-readable text`, authorised_by: approved.authorised_by })
}
writeFileSync(join(root, 'docs/client-presentation', G2G ? 'g2g-atlas-screens.json' : 'atlas-screens.json'), JSON.stringify({ note: approved.note, screens: register }, null, 1) + '\n', 'utf8')
console.log(`wrote ${register.length} pictures to ${outDir}`)
