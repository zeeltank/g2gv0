import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'

/**
 * The new place pieces keep to the screens' standing rules, read from SOURCE because jsdom draws no colour and no layout (the same method as the contrast, vocabulary and page-width scans of the other
 * areas, whose lists these files join by being scanned here): words on a solid surface with a status colour only as a border or an icon (no colour as text, no tinted badge), no fixed pixel width or
 * hand-written colour, no page frame centred in a fixed column, and none of the retired words (Catalogue, Offer, Item) in what a person can read. A scan that matches nothing proves nothing, so the last
 * describe runs each rule on text it must flag.
 */

const ROOT = path.resolve('.')
const DIRS = ['components/domain/geo', 'lib/geo']
const EXTRA = ['services/geo/geo.ts', 'components/domain/signals/connector-region-scope.tsx', 'components/domain/signals/location-picker.tsx', 'components/domain/signals/region-selector.tsx']

function sources(): string[] {
  const out: string[] = []
  for (const dir of DIRS) {
    for (const name of readdirSync(path.join(ROOT, dir))) {
      if (/\.test\.tsx?$/.test(name) || /^geo-(fixtures|test-kit)\.ts$/.test(name)) continue
      if (/\.tsx?$/.test(name)) out.push(`${dir}/${name}`)
    }
  }
  return [...out, ...EXTRA]
}
const FILES = sources()
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8')

/** Source with the comments taken out (block comments, whole-line comments and trailing ones after whitespace; a `//` inside a string, like a URL, is kept). */
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map((line) => (/^\s*\/\//.test(line) ? '' : line.replace(/(^|[\s;,{(])\/\/[^'"`]*$/, '$1')))
    .join('\n')
}

/** What a person could read in a piece of source: string literals and the text between tags. */
function readableText(source: string): string[] {
  const code = withoutComments(source)
  const out: string[] = []
  for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) out.push((m[1] ?? m[2] ?? m[3] ?? '').replace(/\$\{[^}]*\}/g, ' '))
  for (const m of code.matchAll(/>([^<>{}\n]*[A-Za-z][^<>{}\n]*)</g)) out.push(m[1])
  return out
}

const STATUS_TEXT = /\btext-(success|warning|destructive|primary)\b(?!-)/
const STATUS_TINT = /\b(?:bg|border)-(?:success|warning|destructive|primary)\/\d+/
const HAND_COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/
const FIXED_WIDTH = /\b(?:min-|max-)?w-\[[^\]]*px\]|\bstyle=\{\{/
const CENTRED_COLUMN = /(["'`])(?=[^"'`]*\bmx-auto\b)(?=[^"'`]*\bmax-w-(?:xl|[2-7]xl|screen-\w+|\[[^\]]+\]|prose)(?![\w-]))[^"'`]*\1/
const RETIRED_WORD = /(?<![\w-])(catalogues?|catalogs?|offers?|items?|product[ -]lines?)(?![\w-])/i

describe('the place pieces keep to the standing rules of the screens', () => {
  it('finds the files it means to scan', () => {
    assert.ok(FILES.length >= 12, `${FILES.length} files are scanned`)
    for (const must of ['components/domain/geo/geo-filter-bar.tsx', 'components/domain/geo/geo-place-picker.tsx', 'components/domain/geo/geo-combobox.tsx', 'lib/geo/geo-model.ts', 'services/geo/geo.ts']) {
      assert.ok(FILES.includes(must), `${must} is scanned`)
      assert.ok(existsSync(path.join(ROOT, must)), `${must} exists`)
    }
  })

  it('uses no status colour as TEXT (an icon, which is aria-hidden, may be coloured)', () => {
    const offences: string[] = []
    for (const file of FILES) {
      read(file).split(/\r?\n/).forEach((line, index) => {
        if (file.endsWith('location-picker.tsx') || file.endsWith('region-selector.tsx')) return   // two older files, scanned below for what they gained only
        if (STATUS_TEXT.test(line) && !line.includes('aria-hidden')) offences.push(`${file}:${index + 1}: ${line.trim().slice(0, 140)}`)
      })
    }
    assert.deepEqual(offences, [], 'the words are text-foreground (or muted) on a solid surface; the status colour is a border or an icon')
  })

  it('draws no tinted badge or surface in a status colour', () => {
    const offences: string[] = []
    for (const file of FILES) {
      if (file.endsWith('location-picker.tsx') || file.endsWith('region-selector.tsx')) continue
      read(file).split(/\r?\n/).forEach((line, index) => { if (STATUS_TINT.test(line)) offences.push(`${file}:${index + 1}: ${line.trim().slice(0, 140)}`) })
    }
    assert.deepEqual(offences, [])
  })

  it('what the two older files GAINED adds no colour as text and no tint: their zone and place lines are plain words', () => {
    const offences: string[] = []
    for (const file of EXTRA.filter((f) => f.endsWith('location-picker.tsx') || f.endsWith('region-selector.tsx'))) {
      read(file).split(/\r?\n/).forEach((line, index) => {
        const gained = /GeoCombobox|PlaceLists|placeDisplay|regionDisplayShort|region-zone|data-geo/.test(line)
        if (gained && (STATUS_TEXT.test(line) || STATUS_TINT.test(line)) && !line.includes('aria-hidden')) offences.push(`${file}:${index + 1}: ${line.trim().slice(0, 140)}`)
      })
    }
    assert.deepEqual(offences, [])
  })

  it('writes no colour by hand and no fixed pixel width or inline style', () => {
    const offences: string[] = []
    for (const file of FILES) {
      const code = withoutComments(read(file))
      if (HAND_COLOUR.test(code)) offences.push(`${file}: a colour that is not a design token`)
      if (FIXED_WIDTH.test(code)) offences.push(`${file}: a fixed pixel width or inline style`)
    }
    assert.deepEqual(offences, [])
  })

  it('has no page frame centred in a fixed-width column (mx-auto with max-w-*)', () => {
    const offences: string[] = []
    for (const file of FILES) read(file).split(/\r?\n/).forEach((line, index) => { if (CENTRED_COLUMN.test(line)) offences.push(`${file}:${index + 1}: ${line.trim().slice(0, 140)}`) })
    assert.deepEqual(offences, [])
  })

  it('says Product and Sub-product, never Catalogue, Offer or Item, in anything a person can read', () => {
    const offences: string[] = []
    for (const file of FILES) {
      for (const text of readableText(read(file))) if (RETIRED_WORD.test(text) && !/^[a-z]+$/.test(text)) offences.push(`${file}: ${text.slice(0, 120)}`)
    }
    assert.deepEqual(offences, [])
  })

  it('names every select of the bar and the pickers: a label tied to the box, and a name on the group', () => {
    const bar = read('components/domain/geo/geo-filter-bar.tsx')
    assert.match(bar, /aria-label=\{off \? `\$\{GEO_LABEL\[level\]\}, \$\{CITY_DISABLED_WORDS\}` : GEO_LABEL\[level\]\}/)
    assert.match(bar, /role="group"/)
    assert.match(bar, /disabled=\{off\}/, 'City is off until a state is chosen')
    const combo = read('components/domain/geo/geo-combobox.tsx')
    assert.match(combo, /htmlFor=\{id\}/)
    assert.match(combo, /role="combobox"/)
    assert.match(combo, /aria-describedby=\{describedBy\}/, 'a switched-off list is described by its reason')
    assert.match(read('components/domain/geo/geo-place-picker.tsx'), /Choose a state first\./)
  })

  it('reads and writes nothing in the browser\'s storage without a guard: the place pieces keep no storage of their own, and the saved regions go through the one guarded pair', () => {
    for (const file of FILES) {
      if (file.endsWith('location-repository.ts')) continue
      assert.equal(/localStorage|sessionStorage/.test(withoutComments(read(file))), false, `${file} touches no storage`)
    }
    const repo = withoutComments(read('lib/location-repository.ts'))
    assert.ok((repo.match(/localStorage\.(getItem|setItem)/g) ?? []).length >= 2)
    for (const call of repo.matchAll(/localStorage\.(?:getItem|setItem)\(REGIONS_STORAGE_KEY/g)) {
      const before = repo.slice(0, call.index)
      assert.ok(before.lastIndexOf('try {') > before.lastIndexOf('\nexport function'), 'every read and write of the saved regions is inside a try')
    }
  })
})

describe('the scans catch what they are meant to catch', () => {
  it('flags each thing the place pieces must not contain', () => {
    assert.equal(STATUS_TEXT.test('className="text-destructive text-xs"'), true)
    assert.equal(STATUS_TEXT.test('className="text-primary"'), true)
    assert.equal(STATUS_TINT.test('className="bg-primary/10 border-success/30"'), true)
    assert.equal(HAND_COLOUR.test('className="text-[#336699]"'), true)
    assert.equal(FIXED_WIDTH.test('className="w-[180px]"'), true)
    assert.equal(FIXED_WIDTH.test('style={{ width: 4 }}'), true)
    assert.equal(CENTRED_COLUMN.test('"mx-auto max-w-6xl space-y-5"'), true)
    assert.equal(RETIRED_WORD.test('Add an item'), true)
    assert.equal(readableText("const a = 'Choose an offer'").some((t) => RETIRED_WORD.test(t)), true)
  })

  it('does not flag the classes and words the pieces legitimately use', () => {
    const fine = 'className="grid grid-cols-1 gap-3 @lg/geo:grid-cols-3 min-w-0 space-y-1 text-xs font-medium text-muted-foreground text-foreground bg-muted/40" Not recorded (3) items-center'
    assert.equal(STATUS_TEXT.test(fine) || STATUS_TINT.test(fine) || HAND_COLOUR.test(fine) || FIXED_WIDTH.test(fine) || CENTRED_COLUMN.test(fine), false)
    assert.equal(readableText("<span className=\"flex items-center\">State</span>").some((t) => RETIRED_WORD.test(t)), false)
  })
})
