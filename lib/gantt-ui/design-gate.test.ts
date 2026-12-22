import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, it } from 'node:test'
import { join, relative } from 'node:path'

/**
 * The design rules of lib/support-projects-ui/design-rules.test.ts, held over the Gantt's own folder (components/domain/gantt): the product's tokens only, no gradient, glow or blur, nothing that
 * animates layout, sentence case, no emoji, days as three numbers, no department or role in code, icons at 1.5 and hidden from a screen reader, a name on every icon-only button.
 *
 * Five files of the Gantt predate the gate and keep their reasons, each a deliberate choice that the gate's pattern is too blunt to tell from a mistake: the controller and the view read the clock
 * for the year a date is written without (`new Date()`); the row puts a click on the row so that the whole row is selected (its controls are real buttons, and the keys have their own handler) and
 * draws its focus ring through a group variant (`group-focus-visible/row:`), which the pattern does not read as a replacement; the shapes do the same and draw a two-ring focus gap with an arbitrary shadow (a ring
 * that must not cover the bar); and the date popover's two stepper icons sit in buttons that carry their own name. They are listed so that a sixth file cannot join them quietly.
 */

const root = join(__dirname, '..', '..')
const dir = join(root, 'components', 'domain', 'gantt')

const PREDATE_THE_GATE: Readonly<Record<string, readonly string[]>> = {
  'gantt-controller.ts': ['dates'],
  'gantt-view.tsx': ['dates'],
  'gantt-row.tsx': ['click', 'focus'],
  'gantt-shapes.tsx': ['shadow', 'focus'],
  'gantt-date-popover.tsx': ['icons'],
}

function walk(path: string, out: string[] = []): string[] {
  for (const name of readdirSync(path)) {
    const full = join(path, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(full)
  }
  return out
}

/** Source without its comments and without the `//` that is not a comment (a URL in a string). */
function code(path: string): string {
  return readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
}

const FILES = walk(dir)
const name = (path: string) => relative(dir, path).replace(/\\/g, '/')
const gated = (rule: string) => FILES.filter((file) => !(PREDATE_THE_GATE[name(file)] ?? []).includes(rule))

function offenders(pattern: RegExp, rule?: string): string[] {
  return (rule === undefined ? FILES : gated(rule)).filter((file) => pattern.test(code(file))).map(name)
}

describe('the Gantt\'s own files', () => {
  it('are found, and the five that predate the gate are still there (the list is not allowed to rot)', () => {
    assert.ok(FILES.length >= 30, `${FILES.length} files`)
    for (const file of Object.keys(PREDATE_THE_GATE)) assert.ok(FILES.some((found) => name(found) === file), file)
    for (const file of ['gantt-filters-popover.tsx', 'filter-chips.ts', 'timeline-url.ts', 'timeline-body.tsx', 'project-timeline.tsx', 'portfolio-timeline.tsx']) assert.ok(FILES.some((found) => name(found) === file), file)
  })

  it('hold exactly the exceptions listed: each of the five still needs its own', () => {
    assert.match(code(join(dir, 'gantt-controller.ts')), /new Date\(/)
    assert.match(code(join(dir, 'gantt-view.tsx')), /new Date\(/)
    assert.match(code(join(dir, 'gantt-row.tsx')), /<(?:div|span|li|p|td|section)\b[^>]*\sonClick=/)
    assert.match(code(join(dir, 'gantt-row.tsx')), /group-focus-visible\/row:/)
    assert.match(code(join(dir, 'gantt-shapes.tsx')), /shadow-\[/)
    assert.match(code(join(dir, 'gantt-date-popover.tsx')), /<Minus\b[^>]*strokeWidth=\{1\.5\}(?![^>]*aria-hidden)[^>]*\/>/)
  })

  it('use the product\'s colour tokens only: no raw hex, no named palette colour, no rgb() or hsl() written in a class', () => {
    assert.deepEqual(offenders(/#[0-9a-fA-F]{3,8}\b/), [])
    assert.deepEqual(offenders(/\b(?:bg|text|border|ring|fill|stroke|from|to|via)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/), [])
    assert.deepEqual(offenders(/\b(?:rgb|rgba|hsl|hsla|oklch)\(/), [])
  })

  it('have no gradient, no glow, no blur and no neon: a quiet surface', () => {
    assert.deepEqual(offenders(/\bbg-gradient-|\bgradient-to-|linear-gradient|radial-gradient/), [])
    assert.deepEqual(offenders(/backdrop-blur|\bblur-(?:sm|md|lg|xl|2xl|3xl)\b/), [])
    assert.deepEqual(offenders(/shadow-(?:lg|xl|2xl)\b|shadow-\[/, 'shadow'), [])
    assert.deepEqual(offenders(/drop-shadow/), [])
  })

  it('animate nothing that moves layout: no transition-all, no animated width, height, top or left, no looping motion of their own', () => {
    assert.deepEqual(offenders(/transition-all/), [])
    assert.deepEqual(offenders(/transition-\[[^\]]*(?:width|height|top|left|margin|padding)/), [])
    assert.deepEqual(offenders(/\banimate-(?:spin|ping|bounce|pulse)\b/), [])
  })

  it('write sentence case and weights of the system: no uppercase or tracked label, no font-black, no italic for emphasis', () => {
    assert.deepEqual(offenders(/\buppercase\b/), [])
    assert.deepEqual(offenders(/\btracking-(?:wide|wider|widest)\b/), [])
    assert.deepEqual(offenders(/\bfont-(?:black|extrabold|bold)\b/), [])
    assert.deepEqual(offenders(/\bitalic\b/), [])
  })

  it('have no emoji, no exclamation mark in a sentence, and no placeholder text', () => {
    assert.deepEqual(offenders(/\p{Extended_Pictographic}/u), [])
    assert.deepEqual(offenders(/!['"`]|!<\/|[a-z]!\s/), [])
    assert.deepEqual(offenders(/lorem ipsum|TODO|FIXME|XXX|placeholder text|coming soon/i), [])
  })

  it('read and write days as three numbers: no toISOString, no Date.parse, no new Date from text', () => {
    assert.deepEqual(offenders(/toISOString|Date\.parse/), [])
    assert.deepEqual(offenders(/new Date\(/, 'dates'), [])
    assert.deepEqual(offenders(/toLocale(?:Date|Time)?String/), [])
  })

  it('name no department, role or person: the choices all come from the tenant', () => {
    assert.deepEqual(offenders(/Customer Support|Customer Success|Support lead|Administrator|HR Manager|HR Executive|Priya|Amit Rao|Organisation A\b/), [])
    assert.deepEqual(offenders(/role_key|roleKey|\.role\b|=== '(?:admin|Admin|ADMIN)/), [])
  })

  it('draw icons from one set at a 1.5 stroke, and keep every icon from a screen reader (the word beside it says it)', () => {
    const bad: string[] = []
    for (const file of gated('icons')) {
      // The legend draws its marks inside an entry whose wrapper is `aria-hidden`; every other icon is hidden itself.
      if (name(file) === 'gantt-legend.tsx') continue
      const source = code(file)
      for (const match of source.matchAll(/<([A-Z][A-Za-z0-9]*)\b[^>]*\bclassName="[^"]*\bsize-(\d+(?:\.\d+)?)\b[^"]*"[^>]*\/>/g)) {
        const tag = match[0]
        if (/\bstrokeWidth=\{1\.5\}/.test(tag) && !/aria-hidden="true"/.test(tag)) bad.push(`${name(file)}: ${match[1]} is not hidden from a screen reader`)
      }
    }
    assert.deepEqual(bad, [])
  })

  it('give every icon-only button a name', () => {
    const bad: string[] = []
    for (const file of FILES) {
      const source = code(file)
      for (const match of source.matchAll(/<(?:button|Button|IconButton)\b[^>]*>\s*<[A-Z][A-Za-z0-9]*\s[^>]*\/>\s*<\/(?:button|Button|IconButton)>/g)) {
        if (!/aria-label=/.test(match[0])) bad.push(`${name(file)}: ${match[0].slice(0, 80)}`)
      }
    }
    assert.deepEqual(bad, [])
  })

  it('never put a click on something that is not a control', () => {
    assert.deepEqual(offenders(/<(?:div|span|li|p|td|section)\b[^>]*\sonClick=/, 'click'), [])
  })

  it('never switch off a focus ring without a replacement', () => {
    for (const file of gated('focus')) {
      const source = code(file)
      for (const match of source.matchAll(/outline-none[^"'`]*/g)) {
        const tail = match[0]
        assert.ok(/focus-visible:/.test(source.slice(Math.max(0, match.index - 200), match.index + tail.length + 200)), `${name(file)}: outline-none without a focus-visible replacement`)
      }
    }
  })
})
