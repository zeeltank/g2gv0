// Checks the G2G story and writes the two deck files the app imports:
//   node scripts/client-presentation/export-g2g-deck.mjs [--check-only]
// Reads  docs/client-presentation/content/g2g/g2g.story.json
// Writes lib/client-presentation/generated/g2g.deck.json     (the full deck WITH presenter notes: imported only by the signed-in presenter window)
//        lib/client-presentation/generated/g2g.public.json   (the same deck with every presenter note emptied: what the browser and the public share link carry)
// Same discipline as the ScholarClone deck: no percentages, money, "free", guarantees, ROI, predictions, status words, outside AI or payment company names, customer names;
// word caps per line; presenter notes never reach the public file.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const checkOnly = process.argv.includes('--check-only')
const src = join(root, 'docs/client-presentation/content/g2g/g2g.story.json')
const story = JSON.parse(readFileSync(src, 'utf8'))

const BANNED = [
  [/\d\s*%|\bpercent/i, 'percentage'], [/₹|\bRs\.?\s*\d|\$\s*\d|\blakh\b|\bcrore\b/i, 'money'], [/\bfree\b/i, 'free'], [/guarantee/i, 'guarantee'], [/\bROI\b/, 'ROI'],
  [/\bpredict/i, 'predict'], [/at-risk/i, 'at-risk'], [/testimonial|\bproven\b/i, 'testimonial or proven'], [/\bresearch-backed\b|\bvalidated\b/i, 'research-backed or validated'],
  [/learning styles?/i, 'learning styles'], [/\bpending\b/i, 'pending'],
]
const STATUS = /\b(partial|partially|conceptual|in progress|in development|under development|planned|beta|coming soon|roadmap|prototype|not built|not yet built|design intent)\b/i
const VENDOR = /\b(openai|chatgpt|gpt-?\d|claude|anthropic|gemini|deepseek|llama|mistral|copilot|bard|perplexity|cohere|groq|grok|qwen|hugging ?face|azure openai|bedrock|vertex|gamma|twilio|razorpay|payu|ccavenue|paytm|stripe|msg91|gupshup|interakt)\b/i
const KINDS = ['approved-copy', 'concept', 'claim', 'question']
const fails = []
const fail = (m) => fails.push(m)
const words = (t) => String(t).trim().split(/\s+/).filter(Boolean).length
const MAX_WORDS = 24

function checkText(where, t, max = MAX_WORDS) {
  if (typeof t !== 'string' || !t.trim()) return fail(`${where}: empty`)
  if (words(t) > max) fail(`${where}: ${words(t)} words, limit ${max}: "${t}"`)
  for (const [re, name] of BANNED) if (re.test(t)) fail(`${where}: banned (${name}): "${t}"`)
  if (STATUS.test(t)) fail(`${where}: status word: "${t}"`)
  if (VENDOR.test(t)) fail(`${where}: outside vendor or model name: "${t}"`)
}

if (!Array.isArray(story.slides) || story.slides.length < 6) fail('slides: needs at least 6')
const seenN = new Set(); const seenId = new Set()
for (const s of story.slides ?? []) {
  const w = `slide ${s.n}`
  if (!Number.isInteger(s.n) || s.n < 1 || s.n > 99) fail(`${w}: n must be 1 to 99`)
  if (seenN.has(s.n)) fail(`${w}: duplicate number`); seenN.add(s.n)
  if (!s.id || seenId.has(s.id)) fail(`${w}: missing or duplicate id`); seenId.add(s.id)
  if (!s.section) fail(`${w}: no section`)
  if (!Array.isArray(s.lines) || !s.lines.length) { fail(`${w}: no lines`); continue }
  if (!s.lines.some((l) => l.role === 'headline' || l.role === 'brand')) fail(`${w}: needs a headline`)
  s.lines.forEach((l, i) => {
    if (!KINDS.includes(l.kind)) fail(`${w}.lines[${i}]: kind must be one of ${KINDS.join(', ')}`)
    checkText(`${w}.lines[${i}] (${l.role})`, l.text)
  })
  // presenter notes follow the same banned-word rules, with a roomier cap (they are spoken, not shown)
  for (const k of ['say', 'ask', 'transition']) if (s[k]) checkText(`${w}.${k}`, s[k], 80)
  for (const [i, t] of (s.limits ?? []).entries()) checkText(`${w}.limits[${i}]`, t, 40)
}
for (const [i, sh] of (story.short ?? []).entries()) {
  checkText(`short[${i}].title`, sh.title, 6)
  for (const u of sh.uses ?? []) if (!seenN.has(u)) fail(`short[${i}] uses slide ${u}, which does not exist`)
}
if ((story.short ?? []).length !== 5) fail('short: needs exactly 5 entries')
for (const [i, sc] of (story.scenarios ?? []).entries()) {
  for (const k of ['title', 'situation', 'challenge', 'capability', 'next_action', 'value']) checkText(`scenarios[${i}].${k}`, sc[k], 40)
  if (!/illustrative/i.test(sc.label ?? '')) fail(`scenarios[${i}].label: must say Illustrative`)
}

// The text of the 59-second film (film-studio/g2g.html): same word rules as the slides, 12 words per line, beats contiguous from 0 to 59 s,
// and every line marked 'quoted' must equal a line of the story slide it names, character for character.
const filmPath = join(root, 'docs/client-presentation/content/g2g/g2g-film.json')
if (existsSync(filmPath)) {
  const film = JSON.parse(readFileSync(filmPath, 'utf8')); let at = 0, nLines = 0
  checkText('film.meta.disclosure', film.meta?.disclosure, 12)
  for (const b of film.beats ?? []) {
    if (b.start !== at) fail(`film beat ${b.id}: starts at ${b.start}, expected ${at} (beats must be contiguous from 0)`)
    at = b.end
    for (const [i, l] of b.lines.entries()) {
      nLines++; checkText(`film ${b.id}.lines[${i}] (${l.role})`, l.text, 12)
      if (!['quoted', 'concept'].includes(l.kind)) fail(`film ${b.id}.lines[${i}]: kind must be quoted or concept`)
      if (l.kind === 'quoted' && !story.slides.find((s) => s.n === l.slide)?.lines.some((x) => x.text === l.text)) fail(`film ${b.id}.lines[${i}]: not a line of story slide ${l.slide}: "${l.text}"`)
    }
  }
  if (at !== 59 || film.meta?.length_seconds !== 59) fail(`film: beats end at ${at} s, expected 59`)
  const art = new Set(JSON.parse(readFileSync(join(root, 'docs/client-presentation/assets/tour-art.json'), 'utf8')).images.map((i) => i.id))
  for (const id of [...(film.meta.art?.photos ?? []), ...(film.meta.art?.cartoons ?? [])]) if (!art.has(id)) fail(`film art: ${id} is not in tour-art.json`)
  if (!fails.length) console.log(`ok   film: ${film.beats.length} beats, 0 to ${at} s, ${nLines} lines checked`)
}

for (const f of fails) console.log('FAIL ' + f)
if (fails.length) { console.log(`${fails.length} failure(s)`); process.exit(1) }
console.log(`ok   ${story.slides.length} story slides, ${(story.short ?? []).length} in the short version`)
if (checkOnly) process.exit(0)

const slideFull = (s) => ({ n: s.n, id: s.id, section: s.section, lines: s.lines, say: s.say ?? '', ask: s.ask ?? '', transition: s.transition ?? '', limits: s.limits ?? [], slots: [] })
const slidePublic = (s) => ({ n: s.n, id: s.id, section: s.section, lines: s.lines, say: '', ask: '', transition: '', limits: [], slots: [] })
const base = { product: story.product, title: story.title, short: story.short, scenarios: story.scenarios ?? [], assets: story.assets ?? {} }
const outDir = join(root, 'lib/client-presentation/generated')
mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'g2g.deck.json'), JSON.stringify({ ...base, slides: story.slides.map(slideFull), appendix: [] }, null, 1) + '\n', 'utf8')
writeFileSync(join(outDir, 'g2g.public.json'), JSON.stringify({ ...base, slides: story.slides.map(slidePublic) }, null, 1) + '\n', 'utf8')
console.log('wrote g2g.deck.json and g2g.public.json')
