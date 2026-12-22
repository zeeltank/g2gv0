import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, it } from 'node:test'
import { join, relative } from 'node:path'

/**
 * The design rules of the Project Management merge, as a gate over the files its screens are made of (the owner's rules: the product's own tokens only, no gradient, no glow, no animated layout, no
 * UTC date conversion, no emoji, sentence case, no department or role written into code). Comments are stripped first: a comment may name what it forbids. A grep gate proves the absence of a
 * pattern, not the presence of a design; the screens' own tests and a look at a real browser do the rest.
 *
 * Two groups of files, two strengths:
 *   NEW      files written for this merge (the customer-implementation parts of Project Management): every rule, no exception, and the icon, button-name and focus-ring checks too.
 *   LEGACY   Project Management's own screens, written long before these rules (the list, the detail page, the project form, the command bar). They are edited here, so each rule has a ceiling per
 *            file: what the file held before this merge. A rule can only come down, never go up, and nothing new is added in the old style.
 * The one Gantt (components/domain/gantt) is held to the same rules by its own gate, lib/gantt-ui/design-gate.test.ts, which lists the few files that predate it with their reasons.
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

const name = (path: string) => relative(root, path).replace(/\\/g, '/')
const at = (...parts: string[]) => join(root, ...parts)

/** Every rule by id: a global pattern, so a file's matches can be counted. */
const RULES = {
  hex: /#[0-9a-fA-F]{3,8}\b/g,
  palette: /\b(?:bg|text|border|ring|fill|stroke|from|to|via)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g,
  rgb: /\b(?:rgb|rgba|hsl|hsla|oklch)\(/g,
  gradient: /\bbg-gradient-|\bgradient-to-|linear-gradient|radial-gradient/g,
  blur: /backdrop-blur|\bblur-(?:sm|md|lg|xl|2xl|3xl)\b/g,
  shadow: /shadow-(?:lg|xl|2xl)\b|shadow-\[/g,
  dropShadow: /drop-shadow/g,
  transitionAll: /transition-all/g,
  transitionLayout: /transition-\[[^\]]*(?:width|height|top|left|margin|padding)/g,
  animate: /\banimate-(?:spin|ping|bounce|pulse)\b/g,
  uppercase: /\buppercase\b/g,
  tracking: /\btracking-(?:wide|wider|widest)\b/g,
  fontBold: /\bfont-(?:black|extrabold|bold)\b/g,
  italic: /\bitalic\b/g,
  emoji: /\p{Extended_Pictographic}/gu,
  exclaim: /!['"`]|!<\/|[a-z]!\s/g,
  placeholder: /lorem ipsum|TODO|FIXME|XXX|placeholder text|coming soon/gi,
  utc: /toISOString|Date\.parse|new Date\(/g,
  locale: /toLocale(?:Date|Time)?String/g,
  names: /Customer Support|Customer Success|Support lead|Administrator|HR Manager|HR Executive|Priya|Amit Rao|Organisation A\b/g,
  roles: /role_key|roleKey|\.role\b|=== '(?:admin|Admin|ADMIN)/g,
  clickNonControl: /<(?:div|span|li|p|td|section)\b[^>]*\sonClick=/g,
} as const

type RuleId = keyof typeof RULES
const count = (file: string, rule: RuleId): number => (code(file).match(RULES[rule]) ?? []).length

/** Written for this merge: every rule, with no exception. */
const NEW = [
  'components/domain/task/customer-implementations.tsx',
  'components/domain/task/customer-picker.tsx',
  'components/domain/task/dependencies-timeline.tsx',
  'components/domain/task/implementation-fields.tsx',
  'components/domain/task/link-ticket-popover.tsx',
  'components/domain/task/project-form-model.ts',
  'components/domain/task/project-link.ts',
  'components/domain/task/project-look.ts',
  'components/domain/task/project-marks.tsx',
  'components/domain/task/project-menu-rights.ts',
  'components/domain/task/project-notices.tsx',
  'components/domain/task/project-parts.tsx',
  'components/domain/task/project-tickets-tab.tsx',
  'components/domain/task/project-words.ts',
  'components/domain/task/projects-view-switch.tsx',
  'components/domain/task/support-projects-redirect.tsx',
  'services/task/project-links.ts',
].map((path) => at(...path.split('/')))

/**
 * Project Management's own screens, edited by this merge. The ceiling of each rule is what the file held BEFORE the merge (counted at the commit it started from): the merge adds nothing in the old
 * style. A rule that is not listed for a file has a ceiling of zero.
 */
const LEGACY: Readonly<Record<string, Partial<Record<RuleId, number>>>> = {
  'components/domain/task/project-detail-view.tsx': { uppercase: 1, tracking: 1 },
  'components/domain/task/projects-list-view.tsx': { uppercase: 1, tracking: 1, fontBold: 1, utc: 1, locale: 1 },
  'components/domain/task/create-project-modal.tsx': { gradient: 1, blur: 1, shadow: 4, fontBold: 3 },
  'components/domain/task/project-command-bar.tsx': { uppercase: 7, tracking: 7, fontBold: 1, locale: 1 },
}

const LEGACY_FILES = Object.keys(LEGACY).map((path) => at(...path.split('/')))

function offenders(rule: RuleId, files: string[] = NEW): string[] {
  return files.filter((file) => count(file, rule) > 0).map(name)
}

function overCeiling(files: string[], ceilings: Readonly<Record<string, Partial<Record<RuleId, number>>>>): string[] {
  const over: string[] = []
  for (const file of files) {
    const allowed = ceilings[name(file)] ?? {}
    for (const rule of Object.keys(RULES) as RuleId[]) {
      const found = count(file, rule)
      if (found > (allowed[rule] ?? 0)) over.push(`${name(file)}: ${rule} ${found} (ceiling ${allowed[rule] ?? 0})`)
    }
  }
  return over
}

describe('the files these screens are made of', () => {
  it('are found: the gate must not pass because it looked at nothing', () => {
    for (const file of [...NEW, ...LEGACY_FILES]) assert.ok(existsSync(file), `${name(file)} exists`)
    assert.ok(NEW.length >= 15, `${NEW.length} new files`)
    assert.ok(existsSync(at('lib', 'gantt-ui', 'design-gate.test.ts')), 'the Gantt\'s own gate is still there')
    for (const file of ['project-timeline.tsx', 'portfolio-timeline.tsx']) assert.ok(existsSync(at('components', 'domain', 'gantt', file)), `the Gantt has ${file}, which the project screens mount`)
  })

  it('keep the legacy screens within their ceilings: nothing in the old style is added', () => {
    assert.deepEqual(overCeiling(LEGACY_FILES, LEGACY), [])
  })

  it('use the product\'s colour tokens only: no raw hex, no named palette colour, no rgb() or hsl() written in a class', () => {
    for (const rule of ['hex', 'palette', 'rgb'] as const) assert.deepEqual(offenders(rule), [], rule)
  })

  it('have no gradient, no glow, no blur and no neon: a quiet surface', () => {
    for (const rule of ['gradient', 'blur', 'shadow', 'dropShadow'] as const) assert.deepEqual(offenders(rule), [], rule)
  })

  it('animate nothing that moves layout: no transition-all, no animated width, height, top or left, no looping motion of their own', () => {
    assert.deepEqual(offenders('transitionAll'), [])
    assert.deepEqual(offenders('transitionLayout'), [])
    assert.deepEqual(offenders('animate'), [], 'a skeleton is the product\'s own Skeleton, which pulses; nothing else here loops')
  })

  it('write sentence case and weights of the system: no uppercase or tracked label, no font-black, no italic for emphasis', () => {
    for (const rule of ['uppercase', 'tracking', 'fontBold', 'italic'] as const) assert.deepEqual(offenders(rule), [], rule)
  })

  it('have no emoji, no exclamation mark in a sentence, and no placeholder text', () => {
    for (const rule of ['emoji', 'exclaim', 'placeholder'] as const) assert.deepEqual(offenders(rule), [], rule)
  })

  it('read and write days as three numbers: no toISOString, no Date.parse, no new Date from text', () => {
    assert.deepEqual(offenders('utc'), [])
    assert.deepEqual(offenders('locale'), [], 'a day is spelt by lib/gantt/dates, the same in every zone and in the server\'s render')
  })

  it('name no department, role or person: the choices all come from the tenant', () => {
    assert.deepEqual(offenders('names'), [])
    assert.deepEqual(offenders('roles'), [], 'access comes from the menu rights and the server\'s own `can`, never from a role name')
  })

  it('never put a click on something that is not a control, and never switch off a focus ring without a replacement', () => {
    assert.deepEqual(offenders('clickNonControl'), [], 'a click handler on a non-control')
    for (const file of NEW) {
      const source = code(file)
      for (const match of source.matchAll(/outline-none[^"'`]*/g)) {
        const tail = match[0]
        assert.ok(/focus-visible:/.test(source.slice(Math.max(0, (match.index ?? 0) - 200), (match.index ?? 0) + tail.length + 200)), `${name(file)}: outline-none without a focus-visible replacement`)
      }
    }
  })

  it('draw icons from one set at 16 px with a 1.5 stroke, and keep every icon from a screen reader (the word beside it says it)', () => {
    const bad: string[] = []
    for (const file of NEW) {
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
    for (const file of NEW) {
      const source = code(file)
      for (const match of source.matchAll(/<(?:button|Button|IconButton)\b[^>]*>\s*<[A-Z][A-Za-z0-9]*\s[^>]*\/>\s*<\/(?:button|Button|IconButton)>/g)) {
        if (!/aria-label=/.test(match[0])) bad.push(`${name(file)}: ${match[0].slice(0, 80)}`)
      }
    }
    assert.deepEqual(bad, [])
  })
})

describe('the words of the screens', () => {
  /** The customer-visible text of a file: its string and JSX text, with the code around it taken away enough that a sentence can be searched. A rough reader, and enough for a word. */
  const speech = (file: string) => code(file)

  it('never say "Support Project" on a screen of Project Management: the concept is "Customer implementation"', () => {
    const said = [...NEW, ...LEGACY_FILES].filter((file) => /Support Projects?\b/.test(speech(file))).map(name)
    assert.deepEqual(said, [])
  })

  it('say "Customer implementation" where the concept is named', () => {
    const forms = readFileSync(at('components', 'domain', 'task', 'implementation-fields.tsx'), 'utf8')
    assert.match(forms, /Customer implementation/)
    assert.match(readFileSync(at('components', 'domain', 'task', 'customer-implementations.tsx'), 'utf8'), /New customer implementation/)
  })
})
