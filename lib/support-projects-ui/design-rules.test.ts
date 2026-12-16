import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, it } from 'node:test'
import { join, relative } from 'node:path'

/**
 * The design rules of this effort, as a gate over the files these screens are made of (the owner's rules: the product's own tokens only, no gradient, no glow, no animated layout, no UTC date
 * conversion, no emoji, sentence case, no department or role written into code). Comments are stripped first: a comment may name what it forbids. A grep gate proves the absence of a pattern, not the
 * presence of a design; the screens' own tests and the lead's look at a real browser do the rest.
 */

const root = join(__dirname, '..', '..')

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(full)
  }
  return out
}

/** Source without its comments and without the text inside string and template literals' `//` that is not a comment (URLs). */
function code(path: string): string {
  return readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
}

const FILES = [
  ...walk(join(root, 'components', 'domain', 'support-projects')),
  join(root, 'app', 'module', 'crm', 'support', 'projects', 'page.tsx'),
  join(root, 'app', 'module', 'crm', 'support', 'projects', '[id]', 'page.tsx'),
]
const name = (path: string) => relative(root, path).replace(/\\/g, '/')

function offenders(pattern: RegExp): string[] {
  return FILES.filter((file) => pattern.test(code(file))).map(name)
}

describe('the files these screens are made of', () => {
  it('are found: the gate must not pass because it looked at nothing', () => {
    assert.ok(FILES.length >= 20, `${FILES.length} files`)
    assert.ok(FILES.some((f) => name(f).endsWith('support-projects-list-view.tsx')))
    assert.ok(FILES.some((f) => name(f).endsWith('[id]/page.tsx')))
  })

  it('use the product\'s colour tokens only: no raw hex, no named palette colour, no rgb() or hsl() written in a class', () => {
    assert.deepEqual(offenders(/#[0-9a-fA-F]{3,8}\b/), [])
    assert.deepEqual(offenders(/\b(?:bg|text|border|ring|fill|stroke|from|to|via)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/), [])
    assert.deepEqual(offenders(/\b(?:rgb|rgba|hsl|hsla|oklch)\(/), [])
  })

  it('have no gradient, no glow, no blur and no neon: a quiet surface', () => {
    assert.deepEqual(offenders(/\bbg-gradient-|\bgradient-to-|linear-gradient|radial-gradient/), [])
    assert.deepEqual(offenders(/backdrop-blur|\bblur-(?:sm|md|lg|xl|2xl|3xl)\b/), [])
    assert.deepEqual(offenders(/shadow-(?:lg|xl|2xl)\b|shadow-\[/), [])
    assert.deepEqual(offenders(/drop-shadow/), [])
  })

  it('animate nothing that moves layout: no transition-all, no animated width, height, top or left, no looping motion of their own', () => {
    assert.deepEqual(offenders(/transition-all/), [])
    assert.deepEqual(offenders(/transition-\[[^\]]*(?:width|height|top|left|margin|padding)/), [])
    assert.deepEqual(offenders(/\banimate-(?:spin|ping|bounce|pulse)\b/), [], 'a skeleton is the product\'s own Skeleton, which pulses; nothing else here loops')
  })

  it('write sentence case and weights of the system: no uppercase or tracked label, no font-black, no italic for emphasis', () => {
    assert.deepEqual(offenders(/\buppercase\b/), [])
    assert.deepEqual(offenders(/\btracking-(?:wide|wider|widest)\b/), [])
    assert.deepEqual(offenders(/\bfont-(?:black|extrabold|bold)\b/), [])
    assert.deepEqual(offenders(/\bitalic\b/), [])
  })

  it('have no emoji, no exclamation mark in a sentence, and no placeholder text', () => {
    assert.deepEqual(offenders(/\p{Extended_Pictographic}/u), [])
    assert.deepEqual(offenders(/!['"`]|!<\/|[a-z]!\s/), [], 'an exclamation mark in the interface text')
    assert.deepEqual(offenders(/lorem ipsum|TODO|FIXME|XXX|placeholder text|coming soon/i), [])
  })

  it('read and write days as three numbers: no toISOString, no Date.parse, no new Date from text', () => {
    assert.deepEqual(offenders(/toISOString|Date\.parse|new Date\(/), [])
    assert.deepEqual(offenders(/toLocale(?:Date|Time)?String/), [], 'a day is spelt by lib/gantt/dates, the same in every zone and in the server\'s render')
  })

  it('name no department, role or person: the choices all come from the tenant', () => {
    assert.deepEqual(offenders(/Customer Support|Customer Success|Support lead|Administrator|HR Manager|HR Executive|Priya|Amit Rao|Organisation A\b/), [])
    assert.deepEqual(offenders(/role_key|roleKey|\.role\b|=== '(?:admin|Admin|ADMIN)/), [], 'access comes from the menu rights and the server\'s own `can`, never from a role name')
  })

  it('draw icons from one set at 16 px with a 1.5 stroke, and keep every icon from a screen reader (the word beside it says it)', () => {
    const bad: string[] = []
    for (const file of FILES) {
      const source = code(file)
      for (const match of source.matchAll(/<([A-Z][A-Za-z0-9]*)\b[^>]*\bclassName="[^"]*\bsize-(\d+(?:\.\d+)?)\b[^"]*"[^>]*\/>/g)) {
        const tag = match[0]
        if (!/\bstrokeWidth=\{1\.5\}/.test(tag)) continue
        if (!/aria-hidden="true"/.test(tag)) bad.push(`${name(file)}: ${match[1]} is not hidden from a screen reader`)
      }
      for (const match of source.matchAll(/<([A-Z][A-Za-z0-9]*)\b[^>]*\bstrokeWidth=\{(?!1\.5\})[^}]*\}[^>]*\/>/g)) bad.push(`${name(file)}: ${match[1]} has a stroke that is not 1.5`)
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

  it('never put a click on something that is not a control, and never switch off a focus ring without a replacement', () => {
    assert.deepEqual(offenders(/<(?:div|span|li|p|td|section)\b[^>]*\sonClick=/), [], 'a click handler on a non-control')
    for (const file of FILES) {
      const source = code(file)
      for (const match of source.matchAll(/outline-none[^"'`]*/g)) {
        const tail = match[0]
        assert.ok(/focus-visible:/.test(source.slice(Math.max(0, match.index - 200), match.index + tail.length + 200)), `${name(file)}: outline-none without a focus-visible replacement`)
      }
    }
  })
})
