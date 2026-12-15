import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import path from 'node:path'
import { COPY, FORMAT_CHOICES, LEGACY_TYPE_TITLE, ROLE_TITLE, TYPE_COPY } from '../../components/domain/fields/editor/copy'

/**
 * Every word a person reads is in `copy.ts`, so this is where the rules about words are kept. The plan's list of words that are never shown: table names,
 * slugs, "stored value", "allowlisted", "regex", "sort order", and the word "Everyone" (it reads as "all staff"). Plus the style rules: no exclamation marks,
 * no emoji, no trailing period on a short label.
 */

const FORBIDDEN = [/\btbl[a-z_]*/i, /\bslug\b/i, /stored value/i, /allowlist/i, /regex/i, /regular expression/i, /sort[ _]order/i, /\beveryone\b/i, /\bfields? configuration\b/i, /table name/i]

/** Every sentence the file can produce: strings as they are, and functions called with plain stand-ins. */
function sentences(): string[] {
  const out: string[] = []
  const visit = (value: unknown) => {
    if (typeof value === 'string') out.push(value)
    else if (typeof value === 'function') {
      for (const args of [[], ['Name'], ['Name', 'Other'], [1], [2, 3], [0], ['Name', 3], ['Name', 'up', 2, 5], ['Name', 312], [1, 2]]) {
        try {
          const made = (value as (...a: unknown[]) => unknown)(...args)
          if (typeof made === 'string') out.push(made)
        } catch {
          /* a stand-in that does not fit this function: ignore */
        }
      }
    } else if (value && typeof value === 'object') Object.values(value).forEach(visit)
  }
  visit(COPY)
  visit(TYPE_COPY)
  visit(LEGACY_TYPE_TITLE)
  visit(ROLE_TITLE)
  visit(FORMAT_CHOICES)
  return out
}

describe('the words of the editor', () => {
  const all = sentences()

  it('has a lot of them, so that the checks below mean something', () => {
    assert.ok(all.length > 120, `only ${all.length} sentences were found`)
  })

  it('never uses the maker’s vocabulary or the word Everyone', () => {
    for (const sentence of all) {
      for (const pattern of FORBIDDEN) assert.ok(!pattern.test(sentence), `"${sentence}" matches ${pattern}`)
    }
  })

  it('has no exclamation marks, no emoji and no raw ampersand entities', () => {
    for (const sentence of all) {
      assert.ok(!sentence.includes('!'), `"${sentence}" has an exclamation mark`)
      assert.ok(!/\p{Extended_Pictographic}/u.test(sentence), `"${sentence}" has an emoji`)
      assert.ok(!/&[a-z]+;/.test(sentence), `"${sentence}" has an entity`)
    }
  })

  it('does not end a short label with a period', () => {
    const labels = [COPY.addField, COPY.save, COPY.done, COPY.cancel, COPY.builtInRow, COPY.hideFromForms, COPY.showAgain, COPY.retry, COPY.nameLabel, COPY.typeLegend, COPY.requiredLabel, COPY.whoLegend, COPY.moreToggle, COPY.choiceAdd, COPY.whoAll, COPY.offeredTitle, COPY.helpLabel]
    for (const label of labels) assert.ok(!label.endsWith('.'), label)
    for (const { title } of Object.values(TYPE_COPY)) assert.ok(!title.endsWith('.'), title)
  })

  it('names the nine types as the plan does, in plain words', () => {
    assert.deepEqual(
      Object.values(TYPE_COPY).map((type) => type.title),
      ['Short text', 'Long text', 'Number', 'Date', 'Yes / No', 'Pick one', 'Pick several', 'Phone number', 'Email address'],
    )
    assert.deepEqual(
      Object.values(TYPE_COPY).map((type) => type.hint),
      ['a word or one line', 'several lines', 'an amount you add up', 'pick a day', 'one tick box', 'choose from your list', 'tick any that apply', 'digits, may start with + or 0', 'like name@company.com'],
    )
  })

  it('says the hide question the way the plan words it, with the count and the promise that the answers come back', () => {
    assert.equal(COPY.hideTitle('Emergency contact number'), 'Hide "Emergency contact number"?')
    assert.equal(
      COPY.hideBody('Add employee and Edit employee', 312),
      'It stops showing on Add employee and Edit employee. The 312 answers already saved are kept and come back if you show it again.',
    )
    assert.match(COPY.hideBody('Add employee', 1), /The 1 answer already saved is kept and comes back if you show it again\./)
    assert.match(COPY.hideBody('Add employee', 0), /No answers are saved in it yet\./)
  })

  it('says the same-name sentence the way the plan words it', () => {
    assert.equal(COPY.nameTaken('Emergency contact number', 'Employee'), 'You already have a field called "Emergency contact number" on Employee. Open it, or pick another name.')
  })

  it('says the saved line the way the plan words it', () => {
    assert.equal(COPY.saved('Emergency contact number', 'Add employee and Edit employee'), 'Saved. "Emergency contact number" is now on Add employee and Edit employee.')
    assert.equal(COPY.openScreen('Add employee'), 'Open Add employee')
  })

  it('says who gets it with the organisation’s name, the branch count only when it counts, and never Everyone', () => {
    assert.equal(COPY.whoOnly('ABC School'), 'Only ABC School')
    assert.equal(COPY.whoBranches('ABC School', 3), 'ABC School and its 3 branches')
    assert.equal(COPY.whoBranches('ABC School', 1), 'ABC School and its 1 branch')
    assert.equal(COPY.whoAll, 'All organisations')
    assert.equal(COPY.whoAllNote, 'Each decides whether to use it. Their answers stay theirs.')
  })

  it('says the empty and no-rights lines the way the plan words them', () => {
    assert.equal(COPY.emptyForm, 'Nothing added to this form yet.')
    assert.equal(COPY.moduleEmpty('Talent'), 'Forms in Talent cannot have custom fields yet.')
    assert.equal(COPY.noRights, 'You can look but not change. Ask your administrator.')
    assert.equal(COPY.purpose, 'Add your own questions to a form, such as Add employee')
  })

  it('keeps the words in copy.ts and not in the screens: no screen file has a sentence of its own in its JSX text', () => {
    // JSX text between a closing `>` and an opening `<` that holds two words in a row and no braces.
    const stray = (source: string) => [...source.matchAll(/>\s*([A-Z][a-z]+(?: [a-z]+)+[.?]?)\s*</g)].map((match) => match[1])

    // The check has to be able to fail, or an empty answer below would mean nothing.
    assert.deepEqual(stray('<p className="x">Add your own questions</p>'), ['Add your own questions'])
    assert.deepEqual(stray('<p className="x">{COPY.purpose}</p>'), [])

    const dir = path.join(process.cwd(), 'components', 'domain', 'fields', 'editor')
    for (const file of ['fields-editor.tsx', 'field-panel.tsx', 'section-preview.tsx', 'field-row.tsx', 'offered-strip.tsx', 'record-picker.tsx', 'type-tiles.tsx', 'choices-editor.tsx', 'role-picker.tsx']) {
      assert.deepEqual(stray(readFileSync(path.join(dir, file), 'utf8')), [], `${file} has sentences outside copy.ts`)
    }
  })
})
