import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DESIGNATION_GRADES_KEY,
  DESIGNATION_MAX,
  GRADES_MAX,
  GRADES_PATH,
  GRADE_MAX,
  addRow,
  applyPreset,
  canAdd,
  cleanDraft,
  designationMessage,
  designationPath,
  gradeMax,
  gradeMessage,
  gradePath,
  gradeText,
  isListed,
  moveRow,
  nameOf,
  readDraft,
  readPreview,
  removeRow,
  rowMessages,
  rowPath,
  sameDraft,
  wholeRowMessage,
  withDesignation,
  withGrade,
  type DesignationGradesDraft,
} from './designation-grades'
import type { AreaSetting, PolicyPreset, PreviewResult } from '@/types/master-setup'

/**
 * "Designations and grades" as its form edits it, without a browser: what a rule is read as, what is sent (a code goes back as it came, a new row has none, an empty designation is none),
 * what counts as a change, how rows are added, moved and taken out, what the server's example does, which sentence belongs under which box, how a grade is said with its designation, and
 * how the server's preview is read. The setting is shaped as the contract lists it (`grades`, a `grade_list` of one to 20 characters with no list as its starting value).
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'text', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [setting('grades', { type: 'grade_list', unit: 'characters', min: 1, max: 20, default: [] })]

const SAVED = {
  grades: [
    { code: 'g1', grade: 'G1', designation: 'Trainee' },
    { code: 'g2', grade: 'G2', designation: 'Executive' },
    { code: 'g3', grade: 'G3', designation: null },
  ],
}

const PRESET: PolicyPreset = {
  key: 'g1_to_g5',
  label: 'G1 to G5',
  hint: 'Example',
  rules: { grades: [{ grade: 'G1', designation: 'Trainee' }, { grade: 'G2', designation: 'Executive' }, { grade: 'G3', designation: 'Senior Executive' }] },
}

const draftOf = (raw: unknown = SAVED, settings: readonly AreaSetting[] = SETTINGS): DesignationGradesDraft => readDraft(raw as Record<string, unknown> | null, settings)
const grades = (draft: DesignationGradesDraft): string[] => draft.rows.map((row) => row.grade)
const sent = (draft: DesignationGradesDraft): Array<Record<string, unknown>> => cleanDraft(draft).grades as Array<Record<string, unknown>>

describe('the area', () => {
  it('is the one the server names, with the paths it uses for its sentences', () => {
    assert.equal(DESIGNATION_GRADES_KEY, 'org.grades')
    assert.equal(GRADES_PATH, 'grades')
    assert.equal(rowPath(3), 'grades.3')
    assert.equal(gradePath(3), 'grades.3.grade')
    assert.equal(designationPath(3), 'grades.3.designation')
  })

  it('has at most 30 grades of at most 20 characters, with designations of at most 60', () => {
    assert.equal(GRADES_MAX, 30)
    assert.equal(GRADE_MAX, 20)
    assert.equal(DESIGNATION_MAX, 60)
  })
})

describe('reading a rule', () => {
  it('starts a new rule from no rows, marked as nothing saved yet', () => {
    const draft = draftOf(null)

    assert.deepEqual(draft.rows, [])
    assert.equal(draft.fromDefaults, true)
    assert.equal(draft.listed, true)
    assert.equal(draft.gradeMax, 20)
  })

  it('reads a saved rule: each row with its code, in order, and a missing designation as an empty box', () => {
    const draft = draftOf()

    assert.deepEqual(draft.rows.map(({ code, grade, designation }) => ({ code, grade, designation })), [
      { code: 'g1', grade: 'G1', designation: 'Trainee' },
      { code: 'g2', grade: 'G2', designation: 'Executive' },
      { code: 'g3', grade: 'G3', designation: '' },
    ])
    assert.equal(draft.fromDefaults, false)
  })

  it('reads a saved rule with an empty list as no rows, and that is something saved', () => {
    const draft = draftOf({ grades: [] })

    assert.deepEqual(draft.rows, [])
    assert.equal(draft.fromDefaults, false, 'saved with no rows: that is a rule, no list')
  })

  it('reads a rule with nothing in it as no rows', () => {
    assert.deepEqual(draftOf({}).rows, [])
    assert.deepEqual(draftOf({ grades: 'G1' }).rows, [])
    assert.deepEqual(draftOf({ grades: { a: 1 } }).rows, [])
  })

  it('leaves out a member that is not a grade, and reads the rest', () => {
    const draft = draftOf({ grades: [{ code: 'a', grade: 'Fine', designation: null }, 'text', null, { code: 'b' }, { code: 'c', grade: '   ' }, { code: 'd', grade: 7 }, { code: 'e', grade: 'Also fine', designation: 'x' }] })

    assert.deepEqual(grades(draft), ['Fine', 'Also fine'])
  })

  it('reads a designation that is not words as none', () => {
    assert.deepEqual(draftOf({ grades: [{ code: 'a', grade: 'G1', designation: 7 }, { code: 'b', grade: 'G2', designation: '   ' }] }).rows.map((row) => row.designation), ['', ''])
  })

  it('gives a row a name for this screen alone, the same each time the same rule is read, and never the same to two rows', () => {
    const a = draftOf()
    const b = draftOf()

    assert.deepEqual(a.rows.map((row) => row.key), b.rows.map((row) => row.key))
    assert.equal(new Set(a.rows.map((row) => row.key)).size, 3)

    const twice = draftOf({ grades: [{ code: 'a', grade: 'One', designation: null }, { code: 'a', grade: 'Two', designation: null }] })
    assert.equal(new Set(twice.rows.map((row) => row.key)).size, 2, 'even a code that came twice')
  })

  it('knows whether the server lists the setting', () => {
    assert.equal(isListed(SETTINGS), true)
    assert.equal(isListed([]), false)
    assert.equal(isListed([setting('other')]), false)
  })

  it('takes the longest grade from what the server lists, else 20', () => {
    assert.equal(gradeMax(SETTINGS), 20)
    assert.equal(gradeMax([setting('grades', { max: 12 })]), 12)
    assert.equal(gradeMax([setting('grades', { max: '15' as unknown as number })]), 15)
    assert.equal(gradeMax([setting('grades', { max: 0 })]), 20)
    assert.equal(gradeMax([setting('grades', { max: null })]), 20)
    assert.equal(gradeMax([]), 20)
  })
})

describe('what is sent', () => {
  it('sends each row as it stands: the code back as it came, then the grade, then the designation (none as null)', () => {
    assert.deepEqual(cleanDraft(draftOf()), SAVED)
    assert.deepEqual(Object.keys(sent(draftOf())[0]), ['code', 'grade', 'designation'])
  })

  it('sends a row that was just added with its words only, so the server makes the code', () => {
    const next = withDesignation(withGrade(addRow(draftOf()), 3, 'G4'), 3, 'Manager')

    assert.deepEqual(sent(next)[3], { grade: 'G4', designation: 'Manager' })
    assert.deepEqual(Object.keys(sent(next)[3]), ['grade', 'designation'])
  })

  it('sends a row with an empty box as it is, so the server\'s sentence is the one a person reads', () => {
    assert.deepEqual(cleanDraft(addRow(draftOf({ grades: [] }))), { grades: [{ grade: '', designation: null }] })
  })

  it('trims the words, keeps the code of a renamed row, and sends an empty designation as none', () => {
    const renamed = withDesignation(withGrade(draftOf(), 0, '   Grade 1  '), 0, '    ')

    assert.deepEqual(sent(renamed)[0], { code: 'g1', grade: 'Grade 1', designation: null })
    assert.deepEqual(sent(withDesignation(draftOf(), 2, '  Head of unit '))[2], { code: 'g3', grade: 'G3', designation: 'Head of unit' })
  })

  it('sends nothing at all when the server does not list the setting', () => {
    assert.deepEqual(cleanDraft(draftOf(SAVED, [])), {})
  })

  it('sends an empty list as an empty list, which is no list', () => {
    assert.deepEqual(cleanDraft(draftOf(null)), { grades: [] })
  })
})

describe('what counts as a change', () => {
  it('is nothing when nothing was touched, and a form that was put back is the same as nothing saved', () => {
    assert.equal(sameDraft(draftOf(), draftOf()), true)
    assert.equal(sameDraft(draftOf(null), draftOf(null)), true)
    assert.equal(sameDraft(draftOf(null), draftOf({ grades: [] })), true, 'no rows saved is the same as no rows: saving it would change nothing')
    assert.equal(sameDraft(draftOf(null), removeRow(addRow(draftOf(null)), 0)), true, 'a row added and taken out again')
  })

  it('is a grade, a designation, a row, or an order', () => {
    const base = draftOf()

    assert.equal(sameDraft(base, withGrade(base, 0, 'Grade 1')), false)
    assert.equal(sameDraft(base, withDesignation(base, 0, 'Intern')), false)
    assert.equal(sameDraft(base, removeRow(base, 1)), false)
    assert.equal(sameDraft(base, moveRow(base, 0, 1)), false)
    assert.equal(sameDraft(base, withGrade(base, 0, 'G1   ')), true, 'a space at the end is not a word')
    assert.equal(sameDraft(base, withDesignation(base, 2, '   ')), true, 'an empty designation is none, as it was')
  })

  it('does not see the names a row has on screen', () => {
    const a = draftOf()
    const b = { ...a, rows: a.rows.map((row, index) => ({ ...row, key: `other:${index}` })) }

    assert.equal(sameDraft(a, b), true)
  })

  it('is a change to add a row nobody typed in, because it is sent and the server says what is wrong', () => {
    const base = draftOf()
    const added = addRow(base)

    assert.equal(sameDraft(base, added), false)
    assert.equal(sent(added).length, 4)
  })
})

describe('changing the rows', () => {
  it('adds a row with no code at the end, and every added row has a name of its own', () => {
    const one = addRow(draftOf())
    const two = addRow(one)

    assert.equal(one.rows.length, 4)
    assert.deepEqual(one.rows[3], { key: one.rows[3].key, code: null, grade: '', designation: '' })
    assert.equal(new Set(two.rows.map((row) => row.key)).size, 5)
    assert.equal(one.fromDefaults, false)
  })

  it('does not add a thirty-first row', () => {
    let draft = draftOf({ grades: [] })
    for (let n = 0; n < GRADES_MAX; n += 1) draft = addRow(draft)

    assert.equal(draft.rows.length, 30)
    assert.equal(canAdd(draft), false)
    assert.ok(addRow(draft) === draft, 'the same draft comes back')
    assert.equal(canAdd(draftOf()), true)
  })

  it('changes the grade of one row and keeps its code and its designation', () => {
    const next = withGrade(draftOf(), 1, 'Grade 2')

    assert.deepEqual(grades(next), ['G1', 'Grade 2', 'G3'])
    assert.equal(next.rows[1].code, 'g2', 'renaming is not making a new grade')
    assert.equal(next.rows[1].designation, 'Executive')
    assert.equal(next.rows[1].key, draftOf().rows[1].key, 'and the row keeps its name on screen, so its box keeps focus')
  })

  it('changes the designation of one row and keeps its grade and its code', () => {
    const next = withDesignation(draftOf(), 0, 'Graduate trainee')

    assert.deepEqual(next.rows[0], { ...draftOf().rows[0], designation: 'Graduate trainee' })
  })

  it('does not change a row that is not there', () => {
    const base = draftOf()

    assert.ok(withGrade(base, 7, 'x') === base)
    assert.ok(withGrade(base, -1, 'x') === base)
    assert.ok(withDesignation(base, 7, 'x') === base)
    assert.ok(removeRow(base, 7) === base)
    assert.ok(removeRow(base, -1) === base)
  })

  it('takes a row out and leaves the others in their order', () => {
    const base = draftOf({ grades: [{ code: 'a', grade: 'A', designation: null }, { code: 'b', grade: 'B', designation: null }, { code: 'c', grade: 'C', designation: null }] })

    assert.deepEqual(grades(removeRow(base, 0)), ['B', 'C'])
    assert.deepEqual(grades(removeRow(base, 1)), ['A', 'C'])
    assert.deepEqual(grades(removeRow(base, 2)), ['A', 'B'])
    assert.deepEqual(grades(removeRow(removeRow(removeRow(base, 0), 0), 0)), [], 'the last one too')
  })

  it('moves a row one place and keeps every row\'s code, designation and name', () => {
    const base = draftOf({ grades: [{ code: 'a', grade: 'A', designation: 'x' }, { code: 'b', grade: 'B', designation: 'y' }, { code: 'c', grade: 'C', designation: 'z' }] })

    assert.deepEqual(grades(moveRow(base, 2, -1)), ['A', 'C', 'B'])
    assert.deepEqual(grades(moveRow(base, 0, 1)), ['B', 'A', 'C'])
    assert.deepEqual(moveRow(base, 1, 1).rows.map((row) => row.code), ['a', 'c', 'b'])
    assert.deepEqual(moveRow(base, 1, 1).rows.map((row) => row.designation), ['x', 'z', 'y'], 'a designation moves with its grade')
    assert.deepEqual(moveRow(base, 1, 1).rows.map((row) => row.key), [base.rows[0].key, base.rows[2].key, base.rows[1].key])
  })

  it('does not move the first row up, the last row down, or a row that is not there', () => {
    const base = draftOf()

    assert.ok(moveRow(base, 0, -1) === base)
    assert.ok(moveRow(base, 2, 1) === base)
    assert.ok(moveRow(base, 5, -1) === base)
    assert.ok(moveRow(base, -1, 1) === base)
  })

  it('leaves the starting form behind with every change', () => {
    const start = draftOf(null)

    for (const next of [withGrade(addRow(start), 0, 'x'), withDesignation(addRow(start), 0, 'x'), removeRow(addRow(start), 0), moveRow(addRow(addRow(start)), 0, 1), addRow(start)]) {
      assert.equal(next.fromDefaults, false)
    }
  })
})

describe('naming a row', () => {
  it('is its grade, or "grade N" while the box is empty', () => {
    const fallback = (position: number) => `grade ${position}`
    const draft = addRow(draftOf())

    assert.equal(nameOf(draft.rows[0], 0, fallback), 'G1')
    assert.equal(nameOf(draft.rows[3], 3, fallback), 'grade 4')
    assert.equal(nameOf({ key: 'k', code: null, grade: '   ', designation: 'Lead' }, 4, fallback), 'grade 5', 'the designation does not name the row')
    assert.equal(nameOf({ key: 'k', code: 'x', grade: '  Spaced  ', designation: '' }, 0, fallback), 'Spaced')
  })
})

describe('saying a grade with its designation', () => {
  it('is the grade, a dash and the designation, in the one way the preview and the grade drop-downs of Mobility say it', () => {
    assert.equal(gradeText('G2', 'Executive'), 'G2 - Executive')
    assert.equal(gradeText('G2', '  Executive  '), 'G2 - Executive')
  })

  it('is the grade alone when there is no designation', () => {
    assert.equal(gradeText('G3', null), 'G3')
    assert.equal(gradeText('G3', undefined), 'G3')
    assert.equal(gradeText('G3', ''), 'G3')
    assert.equal(gradeText('G3', '   '), 'G3')
  })
})

describe('the example', () => {
  it('fills the rows with the example\'s grades, each with no code, and saves nothing', () => {
    const next = applyPreset(draftOf(null), PRESET)

    assert.deepEqual(next.rows.map(({ code, grade, designation }) => ({ code, grade, designation })), [
      { code: null, grade: 'G1', designation: 'Trainee' },
      { code: null, grade: 'G2', designation: 'Executive' },
      { code: null, grade: 'G3', designation: 'Senior Executive' },
    ])
    assert.equal(next.fromDefaults, false)
    assert.deepEqual(cleanDraft(next), { grades: [{ grade: 'G1', designation: 'Trainee' }, { grade: 'G2', designation: 'Executive' }, { grade: 'G3', designation: 'Senior Executive' }] })
  })

  it('replaces the rows that are there, because it is the whole list', () => {
    assert.deepEqual(grades(applyPreset(draftOf(), PRESET)), ['G1', 'G2', 'G3'])
    assert.deepEqual(applyPreset(draftOf(), PRESET).rows.map((row) => row.code), [null, null, null], 'the old codes are not carried over to words that merely look the same')
  })

  it('changes nothing when the rows are already the example\'s', () => {
    const once = applyPreset(draftOf({ grades: [] }), PRESET)

    assert.ok(applyPreset(once, PRESET) === once)
  })

  it('does nothing when the server does not list the setting, and reads a bad example as no rows', () => {
    const none = draftOf(SAVED, [])
    assert.ok(applyPreset(none, PRESET) === none)

    const bad = applyPreset(draftOf(), { ...PRESET, rules: { grades: 'G1' } })
    assert.deepEqual(bad.rows, [])
  })
})

describe('what the server said about a row', () => {
  it('is the sentence for its grade, then the one for its designation, then the one for the row as a whole', () => {
    const errors = { 'grades.1.grade': 'A grade can have at most 20 characters.', 'grades.1.designation': 'A designation can have at most 60 characters.', 'grades.1': 'This row is wrong.' }

    assert.deepEqual(rowMessages(errors, 1), ['A grade can have at most 20 characters.', 'A designation can have at most 60 characters.', 'This row is wrong.'])
    assert.equal(gradeMessage(errors, 1), 'A grade can have at most 20 characters.')
    assert.equal(designationMessage(errors, 1), 'A designation can have at most 60 characters.')
    assert.equal(wholeRowMessage(errors, 1), 'This row is wrong.')
  })

  it('is nothing for a row the server had nothing to say about, and never another row\'s', () => {
    const errors = { 'grades.0.grade': 'Write the grade, or remove this row.', 'grades.10.grade': 'Two grades cannot be the same.' }

    assert.deepEqual(rowMessages(errors, 1), [])
    assert.deepEqual(rowMessages(errors, 0), ['Write the grade, or remove this row.'])
    assert.deepEqual(rowMessages(errors, 10), ['Two grades cannot be the same.'])
    assert.deepEqual(rowMessages({}, 0), [])
    assert.equal(gradeMessage({}, 0), null)
    assert.equal(gradeMessage({ 'grades.0.grade': '' }, 0), null, 'an empty sentence is not a sentence')
  })
})

describe('what the server\'s preview says', () => {
  const result = (person: Record<string, unknown>) => ({ payload: {}, sentences: [], person: { as_of: '2026-12-23', typical: true, person: null, leave_types: [], ...person } }) as unknown as PreviewResult

  it('is the grades Mobility will offer, in order, each with its designation (none as null), and no code', () => {
    const read = readPreview(result({ steps: [{ code: 'g1', grade: 'G1', designation: 'Trainee' }, { code: 'g2', grade: 'G2', designation: null }] }))

    assert.deepEqual(read, { steps: [{ grade: 'G1', designation: 'Trainee' }, { grade: 'G2', designation: null }] })
    assert.doesNotMatch(JSON.stringify(read), /"g1"|"g2"/, 'a code is never drawn')
  })

  it('is an empty list for what the server did not send', () => {
    assert.deepEqual(readPreview(result({})), { steps: [] })
    assert.deepEqual(readPreview(result({ steps: 'G1' })), { steps: [] })
  })

  it('leaves out a member that is not a grade', () => {
    assert.deepEqual(readPreview(result({ steps: [{ code: 'a', grade: 'Fine', designation: null }, null, 'text', { code: 'b' }, { code: 'c', grade: '' }] })).steps.map((step) => step.grade), ['Fine'])
  })
})
