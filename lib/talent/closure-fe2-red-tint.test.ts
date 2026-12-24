/**
 * NO RED WORDS ON A RED TINT IN THE TALENT SCREENS (24 Dec 2026, closure track FE-2; WCAG 1.4.3, text at 4.5:1 or better).
 *
 * The same pair was written in about thirty places: `bg-destructive/5` (or `/10`, `/15`) behind `text-destructive`. A real browser measured it at 4.16:1 (the theme's red on a white
 * card with 5% of itself over it), and `lib/theme-contrast.ts` computes the same from app/globals.css: 4.16 for /5, 3.85 for /10, 3.54 for /15. Plain `text-destructive` on a card
 * is only 4.52 in the light theme and 4.26 in the dark one, so removing the tint alone (what the Employee's self-review sheet did) leaves the pair on the edge. The notices now
 * follow what the Organisation 360, Facts, Ask, Agent and Workflow screens already do (lib/org-accounts/tones.ts): the WORDS in the foreground colour on a solid card, and only the
 * border and the icon red. Pinned:
 *   - the real ratios, light and dark: the old pair fails, the new pair passes with room to spare;
 *   - a scan of every file under components/domain/talent: no destructive or red tint is left, except the places named below, whose words are already in the foreground colour
 *     (or which have no words at all), each checked to still be so;
 *   - no line writes a red word on a red tint, and the shared load-error strip is one of the fixed places.
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, it } from 'node:test'
import { color, dark, light, MIN, ratio } from '../theme-contrast'

const ROOT = join(__dirname, '..', '..')
const TALENT = join(ROOT, 'components/domain/talent')

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name)
    return statSync(path).isDirectory() ? filesUnder(path) : /\.(tsx?|ts)$/.test(name) ? [path] : []
  })
}

const TINT = /bg-destructive\/\d+|bg-red-\d+/g
const lines = (file: string) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n')

/** The places that still carry a tint, and why that is fine: the words are already `text-foreground`, or there are none. */
const KEPT: Array<{ file: string; snippet: string; why: 'foreground words' | 'no words' }> = [
  { file: 'my-talent-shared.tsx', snippet: "'border-destructive/30 bg-destructive/5 text-foreground'", why: 'foreground words' },
  { file: 'my-talent-shared.tsx', snippet: "'border-destructive/30 bg-destructive/5 text-foreground'", why: 'foreground words' },
  { file: 'recruitment/interview-tools-drawer.tsx', snippet: 'rounded-lg border border-destructive/30 bg-destructive/5 p-4', why: 'foreground words' },
  { file: 'recruitment/interview-tools-drawer.tsx', snippet: 'rounded-lg border border-destructive/30 bg-destructive/5 p-4', why: 'foreground words' },
  { file: 'performance/performance-center.tsx', snippet: 'border-b bg-destructive/5 p-2 last:border-b-0', why: 'foreground words' },
  { file: 'offboarding/offboarding-center.tsx', snippet: '<Progress', why: 'no words' },
]

describe('the contrast of the pairs, computed from the real theme', () => {
  const blend = (over: [number, number, number], under: [number, number, number], alpha: number): [number, number, number] =>
    [0, 1, 2].map((index) => Math.round(over[index] * alpha + under[index] * (1 - alpha))) as [number, number, number]

  it('the old pair, red words on a red tint over a card, fails: 4.16 for /5, 3.85 for /10, 3.54 for /15 in the light theme', () => {
    const red = color('var(--destructive)', light)
    const card = color('var(--card)', light)
    const measured = [0.05, 0.1, 0.15].map((alpha) => ratio(red, blend(red, card, alpha)))
    assert.ok(Math.abs(measured[0] - 4.16) < 0.02, `/5 is ${measured[0].toFixed(2)}`)
    assert.ok(Math.abs(measured[1] - 3.85) < 0.02, `/10 is ${measured[1].toFixed(2)}`)
    assert.ok(Math.abs(measured[2] - 3.54) < 0.02, `/15 is ${measured[2].toFixed(2)}`)
    for (const value of measured) assert.ok(value < MIN)
  })

  it('red words on a plain card are only on the edge: 4.52 in the light theme, below 4.5 in the dark one', () => {
    assert.ok(ratio(color('var(--destructive)', light), color('var(--card)', light)) < 4.6)
    assert.ok(ratio(color('var(--destructive)', dark), color('var(--card)', dark)) < MIN)
  })

  for (const [theme, vars] of [['light', light], ['dark', dark]] as const) {
    it(`the new pair, foreground words on a solid card, reads at ${MIN}:1 or better in the ${theme} theme, with room to spare`, () => {
      const value = ratio(color('var(--foreground)', vars), color('var(--card)', vars))
      assert.ok(value >= 15, `${value.toFixed(2)}:1`)
    })
  }
})

describe('the Talent screens carry no red tint behind red words', () => {
  const files = filesUnder(TALENT)

  it('reads every file of the folder (a scan of nothing proves nothing)', () => {
    assert.ok(files.length > 60, `${files.length} files`)
    const names = files.map((file) => relative(TALENT, file).replace(/\\/g, '/'))
    assert.ok(names.includes('onboarding/screen-access.tsx') && names.includes('performance/performance-center.tsx') && names.includes('recruitment/bulk-email-dialog.tsx'))
  })

  it('has no destructive or red tint anywhere except the named places, whose words are already in the foreground colour (or that have no words)', () => {
    const found: Array<{ file: string; text: string; around: string }> = []
    for (const file of files) {
      const all = lines(file)
      all.forEach((text, index) => {
        // The line, and the four after it: the words of a notice are on the lines inside it.
        // One hit for each tint written, not for each line: a second tint on a line that already had one is a new tint.
        for (const _tint of text.match(TINT) ?? []) found.push({ file: relative(TALENT, file).replace(/\\/g, '/'), text: text.trim(), around: all.slice(index, index + 5).join('\n') })
      })
    }
    const left = [...KEPT]
    const stray: string[] = []
    for (const hit of found) {
      const index = left.findIndex((kept) => kept.file === hit.file && hit.text.includes(kept.snippet))
      if (index === -1) { stray.push(`${hit.file}: ${hit.text.slice(0, 150)}`); continue }
      const [kept] = left.splice(index, 1)
      if (kept.why === 'foreground words') assert.ok(!/(?<![-\w:])text-destructive\b|text-red-\d+/.test(hit.around), `${hit.file}: the kept tint has red words inside it`)
    }
    assert.deepEqual(stray, [], 'a tint that is not one of the kept places')
    assert.deepEqual(left.map((kept) => `${kept.file}: ${kept.snippet}`), [], 'a kept place that is no longer there: take it off the list')
  })

  it('keeps no red word on the same line as a tint, wherever the tint is', () => {
    const offences: string[] = []
    for (const file of files) {
      lines(file).forEach((text, index) => {
        if (new RegExp(TINT.source).test(text) && /(?<![-\w:])text-destructive\b(?!-foreground)|text-destructive-foreground|(?<![-\w:])text-red-\d+/.test(text)) offences.push(`${relative(TALENT, file)}:${index + 1}`)
      })
    }
    assert.deepEqual(offences, [])
  })

  it('has no hover tint on red words either: a red word turns pink under the pointer at 4.16:1', () => {
    const offences: string[] = []
    for (const file of files) {
      lines(file).forEach((text, index) => {
        if (/hover:bg-destructive\/\d+/.test(text) && /(?<![-\w:])text-destructive\b/.test(text)) offences.push(`${relative(TALENT, file)}:${index + 1}`)
      })
    }
    assert.deepEqual(offences, [])
  })

  it('has fixed the shared load-error strip, in both of its shapes', () => {
    const source = readFileSync(join(TALENT, 'onboarding/screen-access.tsx'), 'utf8')
    assert.ok(source.includes("'border-destructive/30 bg-card text-foreground'"), 'the compact strip')
    assert.ok(source.includes("'border-destructive/30 bg-card'"), 'the full notice')
    assert.ok(!/bg-destructive\//.test(source), 'no tint is left in it')
    assert.equal((source.match(/text-destructive/g) ?? []).length, 1, 'the only red left is the icon (not words)')
    assert.ok(/AlertCircle className="size-6 text-destructive"/.test(source))
  })

  it('names the failing pair\'s replacement in the places the brief listed: the offboarding banner no longer writes white words on pink', () => {
    const source = readFileSync(join(TALENT, 'offboarding/offboarding-center.tsx'), 'utf8')
    assert.ok(!/text-destructive-foreground/.test(source), 'white words on a 15% red tint (about 1.2:1) are gone')
    assert.ok(source.includes('"bg-card text-foreground border-destructive/30"'))
  })
})
