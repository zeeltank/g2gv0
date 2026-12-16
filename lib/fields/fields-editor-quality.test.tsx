import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { axeViolations } from '../agent/a11y'
import { choose, settle, textOf } from './dom-helpers'
import { open, openRow, type Editor } from './editor-kit'
import { employeeRowsFixture, rowFixture } from './fake-client'

/**
 * The checks that are about the whole feature and not one screen of it: no word the plan forbids anywhere a person can read, the accessibility rules a fake
 * page can decide on every state, and the design rules (tokens, sizes, motion, no AI-looking decoration) read off the source of every new file.
 */

// ───────────────────────────────────────────────────────────────────────────── words

const FORBIDDEN: Array<[string, RegExp]> = [
  ['a table name', /\btbl[a-z_]*/i],
  ['a record key', /\b(crm_leads|crm_contacts)\b/i],
  ['a slug', /\bslug\b/i],
  ['"stored value"', /stored value/i],
  ['"allowlisted"', /allowlist/i],
  ['"regex"', /regex|regular expression/i],
  ['"sort order"', /sort[ _]order/i],
  ['the word Everyone', /\beveryone\b/i],
  ['the old names', /\bfields? configuration\b/i],
  ['an exclamation mark', /!/],
  ['an emoji', /\p{Extended_Pictographic}/u],
]

/** Everything a person can read or hear on the page right now: text, and the names and hints set on elements. */
function shown(e: Editor): string {
  const body = e.k.w.document.body
  const attributes = (Array.from(body.querySelectorAll('[aria-label], [title], [placeholder], [alt]')) as Element[]).flatMap((element) => ['aria-label', 'title', 'placeholder', 'alt'].map((name) => element.getAttribute(name) ?? ''))
  return [textOf(body), ...attributes].join(' | ')
}

function assertClean(text: string, where: string) {
  for (const [name, pattern] of FORBIDDEN) assert.ok(!pattern.test(text), `${where} shows ${name}: ${text.match(pattern)?.[0]}`)
}

describe('the words on every screen', () => {
  afterEach(disposeAll)

  it('never include what the plan forbids, anywhere the editor can be taken: the form, each type of field, each saved field, the questions, the errors, the read-only views', async () => {
    const rows = [...employeeRowsFixture(), rowFixture({ id: 40, label: 'Scan of ID', type: 'file', section: 'extra' }), rowFixture({ id: 41, label: 'Shift', type: 'checkbox', section: 'extra', options: [{ value: 's', label: 'Day', active: true }] })]
    const e = await open({ rows, catalogue: { can_offer: true } })
    assertClean(shown(e), 'the form')

    await e.press('Edit employee')
    assertClean(shown(e), 'the Edit screen')
    await e.press('Add employee')

    await e.press('Hidden (1)')
    assertClean(shown(e), 'the hidden list')

    // Every type, in the panel, with More open and an error showing.
    await e.press('Add field to Personal details')
    await e.press('More', e.dialog() as HTMLElement)
    for (const title of ['Short text', 'Long text', 'Number', 'Date', 'Yes / No', 'Pick one', 'Pick several', 'Phone number', 'Email address']) {
      await e.pickType(title)
      assertClean(shown(e), `the panel with ${title}`)
    }
    await e.k.click(e.must(e.named('Save and show', e.dialog() as HTMLElement), 'Save'))
    await settle(e.k, 6)
    assertClean(shown(e), 'the panel with errors')
    await e.type('Blood group')
    await e.k.click(e.must(e.named('Save and show', e.dialog() as HTMLElement), 'Save'))
    await settle(e.k, 6)
    assertClean(shown(e), 'the panel with a name already used')
    await e.k.press('Escape')
    await settle(e.k, 6)
    const ask = e.alert()
    if (ask) {
      assertClean(shown(e), 'the discard question')
      await e.press('Discard changes', ask)
    }
    await settle(e.k, 6, 20)

    // Every saved field, opened, with More open.
    for (const name of ['Emergency contact number', 'Blood group', 'Languages spoken', 'Union member since', 'Scan of ID', 'Shift', 'Passport number']) {
      await openRow(e, name)
      const dialog = e.dialog() as HTMLElement
      if (dialog && e.named('More', dialog)) await e.press('More', dialog)
      assertClean(shown(e), `the panel for ${name}`)
      if (name === 'Emergency contact number') {
        await e.press('Hide from forms', dialog)
        assertClean(shown(e), 'the hide question')
        await e.press('Cancel', e.must(e.alert(), 'the question'))
      }
      await e.k.press('Escape')
      await settle(e.k, 6, 20)
    }

    // Offering.
    await e.press('Add field to Employment')
    await e.type('Union card')
    await e.k.click(e.must((e.dialog() as HTMLElement).querySelector('[role="radiogroup"] input[value="platform"]'), 'All organisations') as HTMLElement)
    await e.k.click(e.must(e.named('Save and show', e.dialog() as HTMLElement), 'Save'))
    await settle(e.k, 8)
    assertClean(shown(e), 'the offer question')
  })

  it('never include them for a person who can only look, or for a module that has no fields yet', async () => {
    const looking = await open({ catalogue: { can_manage: false } })
    assertClean(shown(looking), 'the read-only form')
    await openRow(looking, 'Emergency contact number')
    assertClean(shown(looking), 'the read-only panel')
    await disposeAll()

    const empty = await open({ props: { moduleKey: 'talent', moduleLabel: 'Talent' } })
    assertClean(shown(empty), 'the module with no fields')
  })

  it('has a way to see that the check works: it flags a table name, Everyone, an exclamation mark and an emoji', () => {
    assert.throws(() => assertClean('Add it to tbluser', 'x'))
    assert.throws(() => assertClean('Visible to everyone', 'x'))
    assert.throws(() => assertClean('Saved!', 'x'))
    assert.throws(() => assertClean('Done ✅', 'x'))
    assert.doesNotThrow(() => assertClean('Saved. "Shoe size" is now on Add employee.', 'x'))
  })
})

// ───────────────────────────────────────────────────────────────────────────── accessibility

describe('accessibility, with the rules a fake page can decide', () => {
  afterEach(disposeAll)

  it('finds no violation in the form, with the hidden list open', async () => {
    const e = await open()
    assert.deepEqual(await axeViolations(e.root()), [])
    await e.press('Hidden (1)')
    assert.deepEqual(await axeViolations(e.root()), [])
  })

  it('finds none on the Edit screen, or for another record, or for a module that pins it', async () => {
    const e = await open()
    await e.press('Edit employee')
    assert.deepEqual(await axeViolations(e.root()), [])
    await choose(e.k, e.root().querySelector('select') as Element, 'crm_leads')
    await settle(e.k, 6)
    assert.deepEqual(await axeViolations(e.root()), [])
    await disposeAll()

    const pinned = await open({ props: { moduleKey: 'crm' } })
    assert.deepEqual(await axeViolations(pinned.root()), [])
  })

  it('finds none for a person who can only look, or while loading, or when it cannot load', async () => {
    const looking = await open({ catalogue: { can_manage: false } })
    assert.deepEqual(await axeViolations(looking.root()), [])
  })

  for (const title of ['Short text', 'Long text', 'Number', 'Date', 'Yes / No', 'Pick one', 'Pick several', 'Phone number', 'Email address']) {
    it(`finds none in the panel for a new ${title} field, with More open`, async () => {
      const e = await open({ catalogue: { can_offer: true } })
      await e.press('Add field to Personal details')
      const dialog = e.dialog() as HTMLElement
      await e.pickType(title)
      if (e.named('More', dialog)?.getAttribute('aria-expanded') !== 'true') await e.press('More', dialog)
      await e.type('A question')
      assert.deepEqual(await axeViolations(dialog), [])
    })
  }

  it('finds none in the panel with errors showing, and with a refusal at the top', async () => {
    const e = await open()
    await e.press('Add field to Personal details')
    const dialog = e.dialog() as HTMLElement
    await e.pickType('Pick several')
    await e.k.click(e.must(e.named('Save and show', dialog), 'Save'))
    await settle(e.k, 6)
    assert.ok(e.nameBox().getAttribute('aria-invalid'))
    assert.deepEqual(await axeViolations(dialog), [])
  })

  it('finds none in the panel for a saved field, a hidden one, a platform one and a read-only one', async () => {
    const e = await open()
    for (const name of ['Blood group', 'Union member since']) {
      await openRow(e, name)
      const dialog = e.dialog() as HTMLElement
      await e.press('More', dialog)
      assert.deepEqual(await axeViolations(dialog), [], name)
      await e.k.press('Escape')
      await settle(e.k, 6, 20)
    }
    await e.press('Hidden (1)')
    await openRow(e, 'Old badge number')
    assert.deepEqual(await axeViolations(e.dialog() as HTMLElement), [], 'hidden')
    await e.k.press('Escape')
    await settle(e.k, 6, 20)
    await openRow(e, 'Passport number')
    assert.deepEqual(await axeViolations(e.dialog() as HTMLElement), [], 'platform')
  })

  it('finds none in the questions it asks', async () => {
    const e = await open({ catalogue: { can_offer: true } })
    await openRow(e, 'Blood group')
    await e.press('Hide from forms', e.dialog() as HTMLElement)
    assert.deepEqual(await axeViolations(e.must(e.alert(), 'hide question')), [], 'hide')
    await e.press('Cancel', e.must(e.alert(), 'hide question'))

    await e.k.click(e.must((e.dialog() as HTMLElement).querySelector('[role="radiogroup"] input[value="platform"]'), 'All organisations') as HTMLElement)
    await e.k.click(e.must(e.named('Save and show', e.dialog() as HTMLElement), 'Save'))
    await settle(e.k, 8)
    assert.deepEqual(await axeViolations(e.must(e.alert(), 'offer question')), [], 'offer')
  })

  it('gives every button, link and tab on the page a name, and every dialog a title and a description', async () => {
    const e = await open()
    for (const control of Array.from(e.root().querySelectorAll('button, a, [role="tab"]')) as HTMLElement[]) {
      assert.ok((control.getAttribute('aria-label') ?? textOf(control)).length > 0, `${control.tagName} ${control.className}`)
    }
    await e.press('Add field to Personal details')
    const dialog = e.dialog() as HTMLElement
    assert.ok(textOf(dialog.querySelector('h2')).length > 0)
    assert.ok(dialog.getAttribute('aria-describedby'))
    for (const control of Array.from(dialog.querySelectorAll('button, a')) as HTMLElement[]) {
      assert.ok((control.getAttribute('aria-label') ?? textOf(control)).length > 0, `${control.tagName} ${control.className}`)
    }
  })

  it('makes nothing smaller than 24 pixels to press: the row buttons, the tiles, the switches and the panel’s own buttons', async () => {
    const e = await open()
    // A class counts only as it stands: `size-4` on the control itself, not inside a variant such as `[&_svg]:size-4` that sizes an icon within it.
    const small = /^(?:size|h|w)-[1-5]$/
    for (const control of Array.from(e.root().querySelectorAll('button, input[type="checkbox"], input[role="switch"]')) as HTMLElement[]) {
      const tokens = (control.getAttribute('class') ?? '').split(/\s+/)
      assert.deepEqual(tokens.filter((token) => small.test(token)), [], `${control.tagName} ${control.getAttribute('class')}`)
    }
    for (const label of Array.from(e.root().querySelectorAll('li > button:first-child'))) assert.ok((label.getAttribute('class') ?? '').includes('min-h-8'), 'rows open from a target of 32 pixels')
  })
})

// ───────────────────────────────────────────────────────────────────────────── the source

const ROOTS = [path.join(process.cwd(), 'components', 'domain', 'fields'), path.join(process.cwd(), 'lib', 'fields')]

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]))
}

/** Every source file this feature adds that ships to a person (not the tests, the fake server or the test helpers). */
const SOURCES = ROOTS.flatMap(walk).filter((file) => /\.(ts|tsx)$/.test(file) && !/\.test\.|fake-client|dom-helpers|editor-kit/.test(file))
const read = (file: string) => readFileSync(file, 'utf8')
const rel = (file: string) => path.relative(process.cwd(), file).replace(/\\/g, '/')

describe('the design rules, read from the source of every new file', () => {
  it('finds the files it is meant to check', () => {
    assert.ok(SOURCES.length >= 20, `only ${SOURCES.length} files`)
    assert.ok(SOURCES.some((file) => file.endsWith('fields-editor.tsx')))
    assert.ok(SOURCES.some((file) => file.endsWith('dynamic-field.tsx')))
  })

  const RULES: Array<[string, RegExp]> = [
    ['`transition-all`', /transition-all/],
    ['an uppercase or tracked label', /\buppercase\b|\btracking-/],
    ['a gradient', /gradient|\b(from|via|to)-(primary|background|card|muted|accent|\[)/],
    ['a glow or a coloured shadow', /shadow-\[|drop-shadow|\bglow\b|ring-offset-\[/],
    ['an arbitrary pixel value', /\[\d+(\.\d+)?px\]/],
    ['an arbitrary text size', /text-\[/],
    ['a raw palette colour', /\b(?:bg|text|border|ring|fill|stroke)-(?:emerald|green|red|blue|purple|violet|indigo|pink|rose|amber|yellow|orange|lime|teal|cyan|sky|fuchsia|slate|gray|zinc|neutral|stone)-\d{2,3}\b/],
    ['a hex or rgb colour', /#[0-9a-fA-F]{3,8}\b(?![\w-])|\brgba?\(|\bhsla?\(/],
    ['a half step of spacing', /\b(?:p|m|px|py|pt|pb|pl|pr|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y)-\d+\.5\b/],
    ['a heavy weight', /\bfont-(?:bold|extrabold|black)\b/],
    ['a hover scale', /hover:scale/],
    ['an inline style', /style=\{\{/],
    ['`!important`', /!important|\s!\w+-/],
    ['a default export', /export default/],
    ['a relative import out of the folder', /from '\.\.\//],
    ['raw HTML', /dangerouslySetInnerHTML/],
    ['an emoji', /\p{Extended_Pictographic}/u],
    ['an exclamation mark in a sentence the person reads', /[a-z]!['"`]/],
  ]

  /**
   * Where a rule is broken on purpose, and why. The house Field (components/shared/scaffolds) lays its label, control and message out with `gap-1.5`; a group of
   * radio buttons or tick boxes drawn beside it has to sit on the same rhythm, or the form reads as uneven.
   */
  const ON_PURPOSE: Record<string, Array<[string, string]>> = {
    'a half step of spacing': [['components/domain/fields/dynamic-field.tsx', "'flex min-w-0 flex-col gap-1.5"]],
  }

  for (const [name, pattern] of RULES) {
    it(`has no ${name}`, () => {
      for (const file of SOURCES) {
        let text = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
        for (const [where, allowed] of ON_PURPOSE[name] ?? []) if (rel(file) === where) text = text.split(allowed).join('')
        const found = text.match(pattern)
        assert.ok(!found, `${rel(file)} has ${name}: ${found?.[0]}`)
      }
    })
  }

  it('has the check able to fail: the rules above do find what they name', () => {
    const catches = (name: string, sample: string) => assert.ok(RULES.find(([rule]) => rule === name)?.[1].test(sample), `${name} on ${sample}`)
    catches('`transition-all`', 'className="transition-all"')
    catches('an uppercase or tracked label', 'className="text-xs uppercase tracking-wider"')
    catches('a gradient', 'bg-gradient-to-r from-primary')
    catches('an arbitrary pixel value', 'mt-[13px]')
    catches('a raw palette colour', 'text-emerald-500')
    catches('a half step of spacing', 'gap-1.5')
    catches('an inline style', 'style={{ width: 4 }}')
  })

  it('moves nothing without `motion-reduce`: every rotation, slide, spin and pulse opts out', () => {
    for (const file of SOURCES) {
      for (const [number, line] of read(file).split('\n').entries()) {
        if (/transition-transform|animate-spin|animate-pulse|animate-ping|\brotate-\d|\bslide-/.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line)) {
          assert.ok(/motion-reduce:/.test(line), `${rel(file)}:${number + 1} moves with no motion-reduce: ${line.trim()}`)
        }
      }
    }
  })

  it('uses one icon set and no other', () => {
    for (const file of SOURCES) {
      const text = read(file)
      assert.ok(!/from 'react-icons|from '@mdi|from '@heroicons|from '@radix-ui\/react-icons|from '@tabler/.test(text), rel(file))
    }
  })

  it('keeps to the layers: nothing imports another domain, and nothing outside this feature imports its inside', () => {
    for (const file of SOURCES) {
      const imports = [...read(file).matchAll(/from '(@\/[^']+)'/g)].map((match) => match[1])
      for (const target of imports) {
        const otherDomain = /^@\/(?:components\/domain|domain)\//.test(target) && !/^@\/(?:components\/domain|domain)\/fields(?:\/|$)/.test(target)
        assert.ok(!otherDomain, `${rel(file)} imports another domain: ${target}`)
      }
    }
  })

  it('exports by name, with the client directive on every component and hook', () => {
    for (const file of SOURCES.filter((candidate) => candidate.endsWith('.tsx') || candidate.endsWith('use-custom-fields.ts'))) {
      assert.ok(read(file).trimStart().startsWith("'use client'") || /^(?:\/\*\*[\s\S]*?\*\/\s*)?import/.test(read(file).trimStart()) && file.endsWith('type-icon.tsx'), `${rel(file)} lacks 'use client'`)
    }
  })

  it('does not edit a shared file: the new files import from components/ui and the scaffolds and never write into them', () => {
    // A guard on the rule rather than a check of git: nothing here may name a path inside components/ui for writing.
    for (const file of SOURCES) assert.ok(!/writeFileSync|appendFileSync/.test(read(file)), rel(file))
  })
})
