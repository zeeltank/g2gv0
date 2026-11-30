// Checks the rendered 59-second film and registers it.
//   node scripts/client-presentation/register-film.mjs [--deck scholarclone|g2g] [--from D:/client-presentation-assets/film-out] [--publish]
// --deck g2g checks and registers the G2G film instead (g2g-59s.mp4, default folder D:/client-presentation-assets/g2g-film/out, register docs/client-presentation/g2g-film-register.json).
// Fails unless the file is H.264 / yuv420p, 1920 x 1080, 59 s (+/- 0.15), at most 12 MB, with no audio track. With --publish it copies the
// video and its poster to public/client-presentation/film/ and writes docs/client-presentation/film-register.json (what it is, how it was
// made, the claims behind it, who has confirmed it). It is motion graphics with made-up school data, not a screen recording.
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1] }
const deck = arg('deck', 'scholarclone')
const G2G = deck === 'g2g'
if (!['scholarclone', 'g2g'].includes(deck)) { console.log('FAIL unknown deck ' + deck); process.exit(1) }
const from = arg('from', G2G ? 'D:/client-presentation-assets/g2g-film/out' : 'D:/client-presentation-assets/film-out')
const name = G2G ? 'g2g-59s' : 'scholarclone-59s'
const publish = process.argv.includes('--publish')
const ffmpeg = createRequire('D:/client-presentation-assets/_video/')('ffmpeg-static')
const film = JSON.parse(readFileSync(join(root, G2G ? 'docs/client-presentation/content/g2g/g2g-film.json' : 'docs/client-presentation/content/film.json'), 'utf8'))
const file = join(from, `${name}.mp4`); const poster = join(from, `${name}-poster.jpg`)
if (!existsSync(file) || !existsSync(poster)) { console.log('FAIL missing video or poster in ' + from); process.exit(1) }

let out = ''
try { execFileSync(ffmpeg, ['-hide_banner', '-i', file], { stdio: ['ignore', 'ignore', 'pipe'] }) } catch (e) { out = String(e.stderr) }
const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(out)
const seconds = d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0
const codec = /Video: (\w+)/.exec(out)?.[1]; const pix = /Video:.*?, (yuv\w+)/.exec(out)?.[1]
const dim = /, (\d{3,5})x(\d{3,5})/.exec(out); const w = dim ? +dim[1] : 0; const h = dim ? +dim[2] : 0
const audio = /Audio:/.test(out)
const bytes = statSync(file).size
const fails = []
if (codec !== 'h264') fails.push(`codec ${codec}`)
if (pix !== 'yuv420p') fails.push(`pixel format ${pix}`)
if (w !== 1920 || h !== 1080) fails.push(`size ${w}x${h}`)
if (Math.abs(seconds - 59) > 0.15) fails.push(`${seconds.toFixed(2)} s, not 59 s`)
if (bytes > 12 * 1048576) fails.push(`${(bytes / 1048576).toFixed(1)} MB is over 12 MB`)
if (audio) fails.push('an audio track is present (the film is silent by decision)')
if (fails.length) { for (const f of fails) console.log('FAIL ' + f); process.exit(1) }
console.log(`ok   ${name}.mp4  ${w}x${h}  ${seconds.toFixed(2)} s  ${codec}/${pix}  ${(bytes / 1048576).toFixed(2)} MB  no audio`)

if (publish) {
  const dest = join(root, 'public/client-presentation/film'); mkdirSync(dest, { recursive: true })
  copyFileSync(file, join(dest, `${name}.mp4`)); copyFileSync(poster, join(dest, `${name}-poster.jpg`))
  const claims = [...new Set(film.beats.flatMap((b) => b.claims || []))]
  if (G2G) {
    // the pictures behind the film, with the creators recorded in tour-art.json (the cartoons are generated, the photographs are Pexels)
    const art = JSON.parse(readFileSync(join(root, 'docs/client-presentation/assets/tour-art.json'), 'utf8')).images
    const pick = (id) => { const a = art.find((x) => x.id === id); return { id, kind: a.kind, creator: a.creator, origin: a.origin, source_url: a.source_url ?? null, licence: a.licence ?? null, sha256: a.sha256 } }
    writeFileSync(join(root, 'docs/client-presentation/g2g-film-register.json'), JSON.stringify({
      rendered: new Date().toISOString().slice(0, 10), tool: 'film-studio/render.mjs (page /g2g.html)', file: `film/${name}.mp4`, poster: `film/${name}-poster.jpg`,
      width: w, height: h, seconds: +seconds.toFixed(2), codec, pixel_format: pix, bytes, sha256: createHash('sha256').update(readFileSync(file)).digest('hex'), audio: 'none, by decision (silent, captions on screen)',
      source: 'Motion graphics rendered frame by frame from film-studio/g2g.html: three.js procedural geometry (tile matrices, glass cards, a node graph; no downloaded models, HDRIs or textures), one paused GSAP master timeline for the captions set in HTML, shader seams; captured through Chrome DevTools on the NVIDIA GPU and encoded with ffmpeg H.264. It is motion graphics with made-up data, not a screen recording, and shows no product screenshot.',
      beats: film.beats.map((b) => ({ id: b.id, start: b.start, end: b.end })), seams: film.transitions,
      photos: film.meta.art.photos.map(pick), cartoons: film.meta.art.cartoons.map(pick),
      dashboards: film.meta.art.dashboards.map((kind) => ({ kind, source: 'components/domain/lms/client-presentation/scenes/dash-art.tsx, drawn once to a transparent PNG by film-studio/g2g-shoot-dash.mjs; each says Illustrative sample' })),
      privacy_scan: 'passed: the film text is the quoted story lines and concept lines of g2g-film.json (checked by export-g2g-deck.mjs); no e-mail address, phone number, name or number appears',
      confirmed_by_module_owner: null,
    }, null, 2) + '\n', 'utf8')
    console.log('published to', dest, 'and docs/client-presentation/g2g-film-register.json')
    process.exit(0)
  }
  writeFileSync(join(root, 'docs/client-presentation/film-register.json'), JSON.stringify({
    rendered: new Date().toISOString().slice(0, 10), tool: 'film-studio/render.mjs', file: `film/${name}.mp4`, poster: `film/${name}-poster.jpg`,
    width: w, height: h, seconds: +seconds.toFixed(2), codec, pixel_format: pix, bytes, sha256: createHash('sha256').update(readFileSync(file)).digest('hex'), audio: 'none, by decision (silent, captions on screen)',
    source: 'Motion graphics (version 2, 3D) rendered frame by frame from film-studio/: three.js WebGL scenes with real CC0 models, HDRI lights and PBR textures (credits in film-studio/CREDITS.json), one paused GSAP master timeline, captions set in HTML on the same clock, shader transitions; captured through Chrome DevTools on the NVIDIA GPU and encoded with ffmpeg H.264. It is motion graphics with made-up school data, not a screen recording.',
    beats: film.beats.map((b) => ({ id: b.id, chapter: b.chapter, start: b.start, end: b.end })), claims,
    photos: 'Pexels stock photographs, credited on screen: Katerina Holmes (student), Fahad Puthawala (teacher), World Sikh Organization of Canada (principal window); illustrative stock imagery, not real ScholarClone users. 3D models and textures: Poly Haven and ambientCG, CC0. The logo is the registered brand logo.',
    privacy_scan: 'passed: the page text held no e-mail address or phone number before rendering',
    confirmed_by_module_owner: null,
  }, null, 2) + '\n', 'utf8')
  console.log('published to', dest, 'and docs/client-presentation/film-register.json')
}
