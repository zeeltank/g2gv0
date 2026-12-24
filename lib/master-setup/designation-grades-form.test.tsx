import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openArea, openList, textOf, typeInto, type Opened } from './kit'
import { TODAY, areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PolicyPreset, PreviewRequest, PreviewResult } from '@/types/master-setup'

/**
 * "Designations and grades", the thirteenth area, in a fake browser with a fake server shaped as the area writes it (key `org.grades`, payload `{grades: [{code?, grade, designation}]}`, a
 * list of up to 30 rows with two boxes each, a preview with the steps `{code, grade, designation}`, one example called G1 to G5, errors under `grades.<row>.grade` and
 * `grades.<row>.designation`). The screen is the one Leave policy and the other areas use; what is checked here is what is the area's own: the one list with its rows and two boxes, the
 * buttons that add, move and take a row out, the codes that go back as they came and are never drawn, the example button, what the server lists, the sentence under a box, the ladder in
 * "What this does", saving the starting form, and that nothing about leave leaks in. The fake server makes the codes of new rows and the sentences of refusals itself: the screen never
 * decides what a grade may be.
 */

const KEY = 'org.grades'

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'whole', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

type Step = { code: string; grade: string; designation: string | null }

const SETTINGS: AreaSetting[] = [setting('grades', { type: 'grade_list', label: 'Grades, in order', unit: 'characters', min: 1, max: 20, default: [] })]

interface Rule {
  grades: Step[]
}

const SAVED: Rule = {
  grades: [
    { code: 'g1', grade: 'G1', designation: 'Trainee' },
    { code: 'g2', grade: 'G2', designation: 'Executive' },
    { code: 'g3', grade: 'G3', designation: null },
  ],
}

const EXAMPLE = [
  { grade: 'G1', designation: 'Trainee' },
  { grade: 'G2', designation: 'Executive' },
  { grade: 'G3', designation: 'Senior Executive' },
  { grade: 'G4', designation: 'Manager' },
  { grade: 'G5', designation: 'Senior Manager' },
]

/** The one example the area offers, in its own words. */
const PRESETS: PolicyPreset[] = [
  {
    key: 'g1_to_g5',
    label: 'G1 to G5',
    hint: 'Example: G1 to G5. G1 Trainee, G2 Executive, G3 Senior Executive, G4 Manager and G5 Senior Manager.',
    rules: { grades: EXAMPLE },
  },
]

const joined = (words: string[]) => (words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`)

/** What the server writes for a payload: the steps with the codes it gives (an empty list is no list). */
function effective(payload: unknown): Rule {
  const given = payload as { grades?: Array<{ code?: string; grade?: string; designation?: string | null }> }
  const rows = (given.grades ?? []).map((row) => ({
    code: row.code ?? (row.grade ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''),
    grade: (row.grade ?? '').trim(),
    designation: (row.designation ?? '').trim() === '' ? null : (row.designation ?? '').trim(),
  }))

  return { grades: rows }
}

function ruleSentences(value: Rule) {
  if (value.grades.length === 0) {
    const none = 'Nothing is saved: grades are offered as they were typed.'

    return [{ key: 'grades', label: 'Grades', sentence: none, short: none }]
  }

  const names = value.grades.map((step) => step.grade)
  const grades = names.length === 1 ? `The only grade is ${names[0]}.` : `The grades are ${joined(names)}, in this order.`
  const named = value.grades.filter((step) => step.designation !== null).map((step) => `${step.grade} is ${step.designation}`)
  const designations = named.length === 0 ? 'No grade has a designation.' : `${joined(named)}.`

  return [
    { key: 'grades', label: 'Grades', sentence: grades, short: grades },
    { key: 'designations', label: 'Designations', sentence: designations, short: designations },
  ]
}

function policyLevel(over: Partial<PolicyLevel> & Pick<PolicyLevel, 'scope_type' | 'scope_id' | 'applies_to'>, value: Rule): PolicyLevel {
  const base = levelFixture(over)

  return { ...base, in_force: base.in_force ? { ...base.in_force, payload: JSON.parse(JSON.stringify(value)), sentences: ruleSentences(value) } : null }
}

/** The area as the server reads it: a rule for everyone, or (null) nothing saved yet. */
function detailOf(value: Rule | null = SAVED, over: Partial<AreaDetail> = {}): AreaDetail {
  return detailFixture({
    key: KEY,
    module: 'talent',
    title: 'Designations and grades',
    purpose: 'The grades of the organisation and the designation of each, in order.',
    scopes: ['organisation'],
    settings: SETTINGS,
    presets: PRESETS,
    live: null,
    levels: value ? [policyLevel({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, value)] : [],
    has_organisation_policy: value !== null,
    ...over,
  })
}

/** What the server sends for a payload: the sentences, and the steps with the codes it gives. */
function previewOf(request: PreviewRequest): PreviewResult {
  const value = effective(request.payload)

  return { payload: request.payload, sentences: ruleSentences(value), person: { as_of: TODAY, typical: true, person: null, steps: value.grades } } as unknown as PreviewResult
}

/** What the server refuses, in its own plain words and under the box it is about (the later one of two rows with the same grade is the wrong one). */
function problems(payload: unknown): Record<string, string> {
  const rows = ((payload as { grades?: Array<{ grade?: string; designation?: string | null }> }).grades ?? []) as Array<{ grade?: string; designation?: string | null }>
  const errors: Record<string, string> = {}
  const seen = new Set<string>()

  rows.forEach((row, index) => {
    const grade = (row.grade ?? '').trim()
    const designation = (row.designation ?? '').trim()

    if (grade === '') errors[`grades.${index}.grade`] = 'Write the grade, or remove this row.'
    else if (grade.length > 20) errors[`grades.${index}.grade`] = 'A grade can have at most 20 characters.'
    else if (/[<>]/.test(grade)) errors[`grades.${index}.grade`] = 'Do not use < or > in a grade.'
    else if (seen.has(grade.toLowerCase())) errors[`grades.${index}.grade`] = 'Two grades cannot be the same.'
    seen.add(grade.toLowerCase())

    if (designation.length > 60) errors[`grades.${index}.designation`] = 'A designation can have at most 60 characters.'
    else if (/[<>]/.test(designation)) errors[`grades.${index}.designation`] = 'Do not use < or > in a designation.'
  })
  if (rows.length > 30) errors.grades = 'The ladder can have at most 30 grades.'

  return errors
}

/** The screen of this area, with a server that answers the preview the way this area's server does; a test replaces any answer. */
const open = (detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  openArea({
    ...more,
    detail,
    props: { areaKey: KEY, ...more.props },
    handlers: {
      previewPolicy: async (_key, body) => {
        const errors = problems(body.payload)
        if (Object.keys(errors).length > 0) throw refusal(errors)

        return previewOf(body)
      },
      ...more.handlers,
    },
  })

const grade = (e: Opened, index: number) => e.field(`grades.${index}.grade`) as HTMLInputElement
const designation = (e: Opened, index: number) => e.field(`grades.${index}.designation`) as HTMLInputElement
const gradeBoxes = (e: Opened) => Array.from(e.root().querySelectorAll('input[data-part="grade"]')) as HTMLInputElement[]
const designationBoxes = (e: Opened) => Array.from(e.root().querySelectorAll('input[data-part="designation"]')) as HTMLInputElement[]
const values = (e: Opened) => gradeBoxes(e).map((input) => input.value)
const designations = (e: Opened) => designationBoxes(e).map((input) => input.value)
const rowOf = (input: HTMLElement) => input.closest('li') as HTMLElement
const addButton = (e: Opened) => e.named('Add a grade') as HTMLButtonElement | null
const exampleButton = (e: Opened) => e.named('Start from an example: G1 to G5') as HTMLButtonElement | null
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const alertDialog = (e: Opened) => e.k.one('[role="alertdialog"]')
const dialog = (e: Opened) => e.k.one('[role="dialog"]')
const sentChange = (e: Opened, index = 0) => saves(e)[index].args[1] as { payload: unknown; scope_type: string; scope_id: unknown; state: string; effective_from: string }
const lastPayload = (e: Opened) => (e.fake.callsTo('previewPolicy').at(-1)!.args[1] as PreviewRequest).payload

const typeGrade = async (e: Opened, index: number, text: string) => {
  await typeInto(e.k, grade(e, index), text)
  await e.quiet(150)
}

const typeDesignation = async (e: Opened, index: number, text: string) => {
  await typeInto(e.k, designation(e, index), text)
  await e.quiet(150)
}

/** The "What this does" panel: the section that has that heading (the form's own groups are sections too). */
function panel(e: Opened): HTMLElement {
  const heading = Array.from(e.root().querySelectorAll('h3')).find((h) => textOf(h) === 'What this does')
  assert.ok(heading, 'the panel has its heading')

  return heading.closest('section') as HTMLElement
}

const groups = (e: Opened) => Array.from(e.root().querySelectorAll('section h3')).map(textOf).filter((heading) => heading !== 'What this does')
const ladder = (e: Opened) => Array.from(panel(e).querySelectorAll('ol li')).map(textOf)

describe('designations and grades: the screen', () => {
  afterEach(disposeAll)

  it('opens with the area’s own header and one group, and nothing about leave', async () => {
    const e = await open()
    assert.equal(textOf(e.root().querySelector('h2')), 'Designations and grades')
    assert.match(e.text(), /The grades of the organisation and the designation of each, in order\./)
    assert.deepEqual(groups(e), ['Grades, in order'])
    assert.equal(e.k.all('[role="tab"]').length, 0, 'one group, no tabs')
    assert.doesNotMatch(e.text(), /leave year|Approved leave|carry over|Balance through the year/i)
    assert.equal(textOf(e.root().querySelector('[data-applies-chip]')), 'Applies to: Everyone (124)', 'who it applies to is the screen’s own, as it is')
  })

  it('draws one row for each saved grade, in order, with a grade box and a designation box named for its place', async () => {
    const e = await open()

    assert.deepEqual(values(e), ['G1', 'G2', 'G3'])
    assert.deepEqual(designations(e), ['Trainee', 'Executive', ''], 'a grade with no designation has an empty box')
    assert.deepEqual(gradeBoxes(e).map((input) => input.getAttribute('aria-label')), ['Grade 1', 'Grade 2', 'Grade 3'])
    assert.deepEqual(designationBoxes(e).map((input) => input.getAttribute('aria-label')), ['Designation of G1', 'Designation of G2', 'Designation of G3'])
    assert.deepEqual(gradeBoxes(e).map((input) => input.getAttribute('data-field')), ['grades.0.grade', 'grades.1.grade', 'grades.2.grade'])
    assert.deepEqual(designationBoxes(e).map((input) => input.getAttribute('data-field')), ['grades.0.designation', 'grades.1.designation', 'grades.2.designation'])
    assert.match(textOf(rowOf(grade(e, 0)).closest('.grid')), /^Grades/)
  })

  it('has a visible Grade and Designation over the boxes for a screen that has room, and a hint in each empty box for one that has not', async () => {
    const e = await open()
    const head = e.root().querySelector('div[aria-hidden="true"].hidden') as HTMLElement

    assert.ok(head, 'the column names are there')
    assert.deepEqual(Array.from(head.querySelectorAll('span')).map(textOf), ['Grade', 'Designation'])
    assert.equal(grade(e, 0).placeholder, 'Grade')
    assert.equal(designation(e, 0).placeholder, 'Designation (optional)')
  })

  it('draws no code anywhere: not in the words, not in a name, not in the page’s attributes', async () => {
    const e = await open()
    const html = e.root().innerHTML

    for (const code of ['>g1<', '"g1"', '"g2"', '"g3"', 'value="g']) assert.ok(!html.includes(code), `${code} is not on the page`)
    assert.doesNotMatch(textOf(e.root()), /\bg1\b|\bg2\b|\bg3\b/)
  })

  it('says how many rows there can be, how long a grade and a designation can be, and that an empty list is no list', async () => {
    const e = await open()
    assert.match(
      e.text(),
      /Up to 30 grades, in the order of your ladder\. A grade can have up to 20 characters, and no two can be the same\. A designation is optional and can have up to 60 characters\. Leave the list empty to offer grades as they were typed\./,
    )
    await disposeAll()

    const other = await open(detailOf(SAVED, { settings: [setting('grades', { type: 'grade_list', min: 1, max: 12, default: [] })] }))
    assert.match(other.text(), /up to 12 characters/, 'the longest grade is the server’s number')
    assert.equal(grade(other, 0).maxLength, 12)
    assert.equal(designation(other, 0).maxLength, 60)
  })

  it('has the screen’s forty-pixel box on every row, the buttons’ height, and a name on each', async () => {
    const e = await open()
    for (const input of [...gradeBoxes(e), ...designationBoxes(e)]) assert.match(input.className, /(^|\s)h-10(\s|$)/, 'a thumb can reach it')
    assert.equal(grade(e, 0).maxLength, 20, 'the box stops at the server’s length')
    for (const button of [addButton(e), e.named('Remove G1'), e.named('Move G1 down'), exampleButton(e)]) {
      assert.ok(button, 'the button is there')
      assert.match(button.className, /(^|\s)min-h-10(\s|$)/, 'a thumb can reach it')
    }
  })

  it('shows only what the server lists', async () => {
    const none = await open(detailOf(SAVED, { settings: [] }))
    assert.match(none.text(), /Nothing can be set here yet\./)
    assert.equal(none.k.all('input[data-field]').length, 0)
    assert.ok(exampleButton(none) === null, 'no example to start from when nothing can be set')
    await disposeAll()

    const listed = await open()
    await typeInto(listed.k, grade(listed, 0), 'Grade 1')
    await listed.quiet(150)
    await listed.press('Save')
    assert.deepEqual(sentChange(listed).payload, { grades: [{ code: 'g1', grade: 'Grade 1', designation: 'Trainee' }, { code: 'g2', grade: 'G2', designation: 'Executive' }, { code: 'g3', grade: 'G3', designation: null }] })
  })

  it('lets a person who may only look see the grades and change nothing', async () => {
    const e = await open(detailOf(SAVED, { can_edit: false }))

    for (const input of [...gradeBoxes(e), ...designationBoxes(e)]) assert.equal(input.disabled, true)
    assert.ok(addButton(e) === null, 'no button to add with')
    assert.ok(e.named('Remove G1') === null && e.named('Move G1 down') === null, 'no buttons to move or remove with')
    assert.ok(exampleButton(e) === null, 'no example to start from')
    assert.ok(bar(e) === null, 'no bar to save with')
    assert.match(e.text(), /You can look but not change\./)
  })
})

describe('designations and grades: the rows', () => {
  afterEach(disposeAll)

  it('keeps what is typed in a grade, and sends the row’s code back as it came when its words change', async () => {
    const e = await open()
    await typeGrade(e, 0, 'Grade 1')

    assert.equal(grade(e, 0).value, 'Grade 1')
    assert.deepEqual(lastPayload(e), { grades: [{ code: 'g1', grade: 'Grade 1', designation: 'Trainee' }, { code: 'g2', grade: 'G2', designation: 'Executive' }, { code: 'g3', grade: 'G3', designation: null }] })
    await e.press('Save')
    assert.deepEqual((sentChange(e).payload as { grades: unknown[] }).grades[0], { code: 'g1', grade: 'Grade 1', designation: 'Trainee' }, 'the same step, with its new words')
  })

  it('keeps what is typed in a designation, and sends an empty box as none', async () => {
    const e = await open()
    await typeDesignation(e, 2, 'Team lead')
    await typeDesignation(e, 0, '')

    assert.deepEqual(lastPayload(e), { grades: [{ code: 'g1', grade: 'G1', designation: null }, { code: 'g2', grade: 'G2', designation: 'Executive' }, { code: 'g3', grade: 'G3', designation: 'Team lead' }] })
  })

  it('adds a row at the end with no code, puts the cursor in its grade box, and sends only its words', async () => {
    const e = await open()
    await e.press('Add a grade')
    await e.quiet(150)

    assert.equal(gradeBoxes(e).length, 4)
    assert.equal(grade(e, 3).value, '')
    assert.ok(e.doc().activeElement === grade(e, 3), 'focus is on the new grade box')
    assert.equal(grade(e, 3).getAttribute('aria-label'), 'Grade 4')
    assert.equal(designation(e, 3).getAttribute('aria-label'), 'Designation of grade 4')

    await typeGrade(e, 3, 'G4')
    await typeDesignation(e, 3, 'Manager')
    assert.deepEqual((lastPayload(e) as { grades: unknown[] }).grades[3], { grade: 'G4', designation: 'Manager' }, 'no code is made here')
    await e.press('Save')
    assert.deepEqual((sentChange(e).payload as { grades: unknown[] }).grades[3], { grade: 'G4', designation: 'Manager' })
  })

  it('puts the server’s sentence under a new row that is still empty and keeps Save off until it has a grade', async () => {
    const e = await open()
    await e.press('Add a grade')
    await e.quiet(200)

    assert.match(textOf(rowOf(grade(e, 3))), /Write the grade, or remove this row\./)
    assert.equal(grade(e, 3).getAttribute('aria-invalid'), 'true')
    assert.equal(designation(e, 3).getAttribute('aria-invalid'), null, 'only the box it is about')
    const described = grade(e, 3).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Write the grade, or remove this row\./, 'read with the box')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await typeGrade(e, 3, 'G4')
    assert.doesNotMatch(e.text(), /Write the grade, or remove this row\./)
    assert.equal(e.save().disabled, false)
  })

  it('takes a row out by a button named for its grade, and puts the cursor on the grade box of the row next to it', async () => {
    const e = await open()
    await e.press('Remove G2')
    await e.quiet(150)

    assert.deepEqual(values(e), ['G1', 'G3'])
    assert.deepEqual(designations(e), ['Trainee', ''], 'the designation went with its grade')
    assert.ok(e.doc().activeElement === grade(e, 1), 'focus goes to the row that took its place')
    assert.deepEqual((lastPayload(e) as { grades: Step[] }).grades.map((step) => step.code), ['g1', 'g3'], 'the codes of the others are untouched')

    await e.press('Remove G3')
    await e.quiet(100)
    assert.ok(e.doc().activeElement === grade(e, 0), 'the last row went: focus goes to the one above')
  })

  it('puts the cursor on "Add a grade" when the last row is taken out, and says that grades are then offered as typed', async () => {
    const e = await open(detailOf({ grades: [{ code: 'only', grade: 'Only', designation: null }] }))
    await e.press('Remove Only')
    await e.quiet(150)

    assert.equal(gradeBoxes(e).length, 0)
    assert.ok(e.doc().activeElement === addButton(e), 'focus must not fall to the top of the page')
    assert.match(e.text(), /The list is empty, so grades are offered as they were typed\./)
    assert.deepEqual(lastPayload(e), { grades: [] }, 'an empty list is sent as an empty list: no list')
    assert.equal(e.save().disabled, false, 'it is a change from what was saved: the way back to no list')
  })

  it('names the buttons and the designation box of a row that has no grade yet "grade 4"', async () => {
    const e = await open()
    await e.press('Add a grade')

    for (const name of ['Move grade 4 up', 'Move grade 4 down', 'Remove grade 4']) assert.ok(e.named(name), name)
    assert.equal(designation(e, 3).getAttribute('aria-label'), 'Designation of grade 4')
    await typeGrade(e, 3, 'G4')
    assert.ok(e.named('Remove G4'), 'and by its grade once it has one')
    assert.equal(designation(e, 3).getAttribute('aria-label'), 'Designation of G4')
  })

  it('moves a row down and up by its two buttons, keeps each row’s code and designation, and keeps the cursor on the button it pressed', async () => {
    const e = await open()
    await e.press('Move G1 down')
    await e.quiet(150)

    assert.deepEqual(values(e), ['G2', 'G1', 'G3'])
    assert.deepEqual(designations(e), ['Executive', 'Trainee', ''], 'a designation moves with its grade')
    assert.deepEqual((lastPayload(e) as { grades: Step[] }).grades.map((step) => step.code), ['g2', 'g1', 'g3'])
    assert.ok(e.doc().activeElement === e.named('Move G1 down'), 'the cursor stays on the button, so pressing again keeps moving the same row')

    await e.press('Move G1 down')
    await e.quiet(100)
    assert.deepEqual(values(e), ['G2', 'G3', 'G1'])
    assert.ok(e.doc().activeElement === grade(e, 2), 'it reached the end: the button is off, so the cursor goes to its box')

    await e.press('Move G1 up')
    await e.quiet(100)
    assert.deepEqual(values(e), ['G2', 'G1', 'G3'])
  })

  it('turns the first row’s "up" and the last row’s "down" off', async () => {
    const e = await open()

    assert.equal((e.named('Move G1 up') as HTMLButtonElement).disabled, true)
    assert.equal((e.named('Move G1 down') as HTMLButtonElement).disabled, false)
    assert.equal((e.named('Move G3 up') as HTMLButtonElement).disabled, false)
    assert.equal((e.named('Move G3 down') as HTMLButtonElement).disabled, true)
  })

  it('counts moving a row as a change, and moving it back as none', async () => {
    const e = await open()
    assert.equal(e.save().disabled, true)
    await e.press('Move G3 up')
    await e.quiet(150)
    assert.equal(e.save().disabled, false, 'a different order is a change')
    await e.press('Move G3 down')
    await e.quiet(150)
    assert.equal(e.save().disabled, true, 'back where it was: nothing to save')
  })

  it('stops at thirty rows and says so', async () => {
    const thirty: Rule = { grades: Array.from({ length: 30 }, (_, n) => ({ code: `c${n + 1}`, grade: `Grade ${n + 1}`, designation: null })) }
    const e = await open(detailOf(thirty))

    assert.equal(gradeBoxes(e).length, 30)
    assert.equal(addButton(e)!.disabled, true)
    assert.match(e.text(), /The list is full\. 30 grades is the most\./)
    await disposeAll()

    const twentyNine = await open(detailOf({ grades: thirty.grades.slice(0, 29) }))
    assert.equal(addButton(twentyNine)!.disabled, false)
    await twentyNine.press('Add a grade')
    await twentyNine.quiet(100)
    assert.equal(addButton(twentyNine)!.disabled, true, 'the thirtieth row fills it')
  })

  it('keeps every row’s words as typed when another row is taken out', async () => {
    const e = await open()
    await typeInto(e.k, grade(e, 2), 'G9')
    await typeInto(e.k, designation(e, 2), 'Director')
    await e.press('Remove G1')
    await e.quiet(150)

    assert.deepEqual(values(e), ['G2', 'G9'])
    assert.deepEqual(designations(e), ['Executive', 'Director'])
  })

  it('has no switch: there is nothing to turn on', async () => {
    const e = await open()

    assert.equal(e.k.all('[role="switch"]').length, 0)
    assert.equal(e.fake.callsTo('getLivePreview').length, 0, 'this area has no on / off, so nothing asks what turning it on would do')
  })
})

describe('designations and grades: starting from an example', () => {
  afterEach(disposeAll)

  it('offers the server’s example as a button, with the server’s words under it', async () => {
    const e = await open(detailOf(null))
    const button = exampleButton(e)
    assert.ok(button, 'the button is there')
    assert.equal(textOf(button), 'Start from an example: G1 to G5')
    assert.match(e.text(), /Example: G1 to G5\. G1 Trainee, G2 Executive, G3 Senior Executive, G4 Manager and G5 Senior Manager\./)
    assert.match(e.text(), /This is an example\. You can change every grade in it before you save\./)
    const described = button.getAttribute('aria-describedby')!
    assert.match(textOf(e.k.one(`[id="${described}"]`)), /^Example: G1 to G5\./, 'the words are read with the button')
  })

  it('fills the rows with the example, saves nothing, and sends each grade with no code', async () => {
    const e = await open(detailOf(null))
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    await e.press('Start from an example: G1 to G5')
    await e.quiet(150)

    assert.deepEqual(values(e), ['G1', 'G2', 'G3', 'G4', 'G5'])
    assert.deepEqual(designations(e), ['Trainee', 'Executive', 'Senior Executive', 'Manager', 'Senior Manager'])
    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.equal(e.save().disabled, false, 'an example is a change')
    assert.equal(e.dirty.at(-1), true)
    assert.deepEqual(lastPayload(e), { grades: EXAMPLE }, 'the server is asked about the rows on screen')

    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { grades: EXAMPLE }, 'the server makes the codes')
  })

  it('replaces the rows that are there, also when something is saved, and the rows it brings have no code', async () => {
    const e = await open()
    await e.press('Start from an example: G1 to G5')
    await e.quiet(150)

    assert.deepEqual(values(e), ['G1', 'G2', 'G3', 'G4', 'G5'])
    assert.equal(e.save().disabled, false)
    assert.deepEqual(lastPayload(e), { grades: EXAMPLE })
  })

  it('does nothing the second time it is pressed', async () => {
    const e = await open(detailOf(null))
    await e.press('Start from an example: G1 to G5')
    await e.press('Start from an example: G1 to G5')
    await e.quiet(150)

    assert.equal(gradeBoxes(e).length, 5)
    assert.equal(saves(e).length, 0)
  })

  it('goes back to the empty form when the change is cancelled, with its note and its example', async () => {
    const e = await open(detailOf(null))
    await e.press('Start from an example: G1 to G5')
    await e.quiet(150)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/, 'the example is a choice')
    await e.press('Cancel')
    await e.quiet(150)

    assert.equal(gradeBoxes(e).length, 0)
    assert.match(e.text(), /Nothing is saved yet/)
    assert.ok(exampleButton(e), 'the example is there to start from again')
    assert.equal(e.save().disabled, true)
  })

  it('is not offered when the server lists no example, and not to someone who may only look', async () => {
    const none = await open(detailOf(null, { presets: [] }))
    assert.ok(exampleButton(none) === null, 'no example, no button')
    assert.doesNotMatch(none.text(), /This is an example/)
    await disposeAll()

    const looking = await open(detailOf(null, { can_edit: false }))
    assert.ok(exampleButton(looking) === null, 'nothing to choose with')
    assert.match(looking.text(), /Nothing is saved yet/)
  })
})

describe('designations and grades: nothing saved yet', () => {
  afterEach(disposeAll)

  it('starts with no rows, and says what that means', async () => {
    const e = await open(detailOf(null))

    assert.match(e.text(), /Nothing is saved yet\. Until you save, grades are offered as they were typed\./)
    assert.equal(gradeBoxes(e).length, 0, 'the example is an example, not rows put in for the person')
    assert.equal(e.save().disabled, true, 'nothing has been chosen')
    assert.equal(e.dirty.at(-1) ?? false, false)
    assert.equal(e.named('Use these values'), null, 'there is nothing to accept: no list is what everybody already has')
  })

  it('asks the server what the starting form does, so a first-time screen has its sentence', async () => {
    const e = await open(detailOf(null))

    assert.deepEqual(lastPayload(e), { grades: [] })
    assert.match(textOf(panel(e)), /Nothing is saved: grades are offered as they were typed\./)
    assert.equal(panel(e).querySelectorAll('ol').length, 0, 'no ladder to show')
  })

  it('takes the note away as soon as a person chooses something, and lets the first list be saved', async () => {
    const e = await open(detailOf(null))
    assert.equal((bar(e).querySelector('select') as HTMLSelectElement).value, 'today', 'a first rule starts today')
    await e.press('Add a grade')
    await typeGrade(e, 0, 'G1')

    assert.doesNotMatch(e.text(), /Nothing is saved yet/)
    assert.equal(e.save().disabled, false)
    await e.press('Save')
    assert.deepEqual(sentChange(e).payload, { grades: [{ grade: 'G1', designation: null }] })
  })

  it('shows an empty saved list as no list, in words, without making rows', async () => {
    const e = await open(detailOf({ grades: [] }))

    assert.equal(gradeBoxes(e).length, 0)
    assert.match(e.text(), /The list is empty, so grades are offered as they were typed\./)
    assert.doesNotMatch(e.text(), /Nothing is saved yet/, 'something is saved: no list, on purpose')
    assert.equal(e.save().disabled, true)
  })

  it('does not call a row that was added and taken out again a change', async () => {
    const e = await open(detailOf(null))
    await e.press('Add a grade')
    await e.quiet(100)
    await e.press('Remove grade 1')
    await e.quiet(150)

    assert.equal(e.save().disabled, true, 'saving no list when nothing is saved would change nothing')
  })
})

describe('designations and grades: what this does', () => {
  afterEach(disposeAll)

  it('shows the server’s two sentences and the ladder as Mobility will offer it, in order, each grade with its designation', async () => {
    const e = await open()
    const text = textOf(panel(e))

    assert.match(text, /The grades are G1, G2 and G3, in this order\./)
    assert.match(text, /G1 is Trainee and G2 is Executive\./)
    assert.match(text, /Grades people will choose from/)
    assert.deepEqual(ladder(e), ['G1 - Trainee', 'G2 - Executive', 'G3'])
    assert.doesNotMatch(text, /\bg1\b|\bg2\b|\bg3\b/, 'a code is never drawn')
    assert.doesNotMatch(text, /Balance through the year|people ×/, 'no year, no arithmetic of leave')
    assert.equal(e.k.all('svg[role="img"]').length, 0, 'no year strip')
    assert.equal(e.fake.callsTo('previewPolicy').length, 1)
    assert.deepEqual(lastPayload(e), SAVED)
    assert.equal((e.fake.callsTo('previewPolicy')[0].args[1] as PreviewRequest).user_id, undefined, 'the ladder is the organisation’s: no one is named')
  })

  it('follows a change a moment after it is typed, a row added, a row moved and a row taken out', async () => {
    const e = await open()
    await typeDesignation(e, 0, 'Intern')
    assert.deepEqual(ladder(e), ['G1 - Intern', 'G2 - Executive', 'G3'])

    await e.press('Move G3 up')
    await e.quiet(150)
    assert.deepEqual(ladder(e), ['G1 - Intern', 'G3', 'G2 - Executive'])

    await e.press('Remove G3')
    await e.quiet(150)
    assert.match(textOf(panel(e)), /The grades are G1 and G2, in this order\./)

    await e.press('Add a grade')
    await typeGrade(e, 2, 'G4')
    assert.match(textOf(panel(e)), /The grades are G1, G2 and G4, in this order\./)
    assert.deepEqual(ladder(e), ['G1 - Intern', 'G2 - Executive', 'G4'])
  })

  it('says one grade in the singular and a ladder with no designation in plain words, as the server wrote it', async () => {
    const one = await open(detailOf({ grades: [{ code: 'only', grade: 'Only', designation: null }] }))
    assert.match(textOf(panel(one)), /The only grade is Only\./)
    assert.match(textOf(panel(one)), /No grade has a designation\./)
  })

  it('never works the ladder out itself: what the server sent is shown as it was sent', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)

          return { ...full, person: { ...full.person, steps: [{ code: 'x', grade: 'Z1', designation: 'Only what the server says' }] } } as unknown as PreviewResult
        },
      },
    })

    assert.deepEqual(ladder(e), ['Z1 - Only what the server says'])
  })

  it('draws nothing it was not given: an answer without the steps shows the sentences alone', async () => {
    const e = await open(detailOf(), {
      handlers: {
        previewPolicy: async (_key, body) => {
          const full = previewOf(body)
          const person = { ...full.person } as Record<string, unknown>
          delete person.steps

          return { ...full, person } as unknown as PreviewResult
        },
      },
    })

    assert.match(textOf(panel(e)), /The grades are G1, G2 and G3, in this order\./)
    assert.equal(panel(e).querySelectorAll('ol').length, 0)
    assert.doesNotMatch(textOf(panel(e)), /Grades people will choose from/)
  })

  it('offers no "Show for": the ladder is the organisation’s, so naming a person would change nothing', async () => {
    const e = await open()

    assert.equal(e.doc()!.querySelector('input[aria-label="Show for"], [aria-label="Show for"]'), null, 'no person picker in the panel')
    assert.ok(!/Show for/.test(textOf(panel(e))), 'no "Show for" label either')
  })

  it('asks nothing of the leave year: no "see the year" in the history', async () => {
    const e = await open()
    await e.press('History')

    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
  })

  it('shows one line on a phone until the panel is opened, and then the ladder', async () => {
    const e = await open(detailOf(), { phone: true })
    const toggle = e.named('Show what this does')!

    assert.match(textOf(toggle.parentElement!.parentElement), /A typical person: The grades are G1, G2 and G3, in this order\./)
    await e.k.click(toggle)
    assert.deepEqual(ladder(e), ['G1 - Trainee', 'G2 - Executive', 'G3'])
  })
})

describe('designations and grades: errors next to the box', () => {
  afterEach(disposeAll)

  it('puts the server’s sentence under the row it is about, and no other, and keeps Save off', async () => {
    const e = await open()
    await typeGrade(e, 1, 'G1')

    assert.match(textOf(rowOf(grade(e, 1))), /Two grades cannot be the same\./, 'the later of two equal grades is the wrong one')
    assert.doesNotMatch(textOf(rowOf(grade(e, 0))), /Two grades cannot be the same/)
    assert.equal(grade(e, 1).getAttribute('aria-invalid'), 'true')
    assert.equal(grade(e, 0).getAttribute('aria-invalid'), null, 'only the box it is about')
    assert.equal(e.save().disabled, true)
    assert.match(textOf(panel(e)), /Fix the rules marked on the left/)

    await typeGrade(e, 1, 'G2')
    assert.doesNotMatch(e.text(), /Two grades cannot be the same/)
    assert.equal(e.save().disabled, true, 'back where it was: nothing to save')

    await typeGrade(e, 1, 'G2A')
    assert.equal(e.save().disabled, false)
  })

  it('shows each kind of refusal under its own box: a grade too long, a bracket in a grade, an empty grade, a bracket in a designation', async () => {
    const e = await open()
    await typeGrade(e, 0, 'a<b')
    assert.match(textOf(rowOf(grade(e, 0))), /Do not use < or > in a grade\./)

    await typeGrade(e, 0, 'x'.repeat(20))
    assert.doesNotMatch(e.text(), /A grade can have at most 20 characters/, '20 is allowed')
    await typeGrade(e, 0, 'x'.repeat(21))
    assert.match(textOf(rowOf(grade(e, 0))), /A grade can have at most 20 characters\./)
    await typeGrade(e, 0, 'G1')

    await typeGrade(e, 2, '')
    assert.match(textOf(rowOf(grade(e, 2))), /Write the grade, or remove this row\./)
    await typeGrade(e, 2, 'G3')

    await typeDesignation(e, 1, 'Head <b>')
    assert.match(textOf(rowOf(designation(e, 1))), /Do not use < or > in a designation\./)
    assert.equal(designation(e, 1).getAttribute('aria-invalid'), 'true')
    assert.equal(grade(e, 1).getAttribute('aria-invalid'), null, 'the grade box of the same row is not the one in error')
    const described = designation(e, 1).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.one(`[id="${id}"]`))).join(' ')
    assert.match(described, /Do not use < or > in a designation\./, 'read with the box')
  })

  it('puts a sentence about the list as a whole under the list', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ grades: 'The ladder can have at most 30 grades.' }) } } })
    await typeGrade(e, 0, 'Grade 1')
    await e.press('Save')

    const list = grade(e, 0).closest('.grid') as HTMLElement
    assert.match(textOf(list), /The ladder can have at most 30 grades\./)
    assert.ok(e.doc().activeElement === grade(e, 0), 'with no row to name, the cursor goes to the first box')
  })

  it('puts a refused save under the row, lists it above the form, and puts the cursor in the first box it names', async () => {
    const e = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'grades.2.designation': 'A designation can have at most 60 characters.', 'grades.1.grade': 'This grade is no longer available. Remove it and add it again.' }) } } })
    await typeGrade(e, 0, 'Grade 1')
    await e.press('Save')

    assert.deepEqual((sentChange(e).payload as { grades: unknown[] }).grades[0], { code: 'g1', grade: 'Grade 1', designation: 'Trainee' }, 'it was sent, not stopped on the screen')
    assert.match(textOf(rowOf(grade(e, 1))), /This grade is no longer available\. Remove it and add it again\./)
    assert.match(textOf(rowOf(designation(e, 2))), /A designation can have at most 60 characters\./)
    assert.ok(e.doc().activeElement === designation(e, 2), 'focus is on the first box the server named')
    assert.match(textOf(e.k.one('[role="alert"]')), /This could not be saved/)
    assert.equal(grade(e, 0).value, 'Grade 1', 'what was typed is kept')
  })
})

describe('designations and grades: saving', () => {
  afterEach(disposeAll)

  it('saves the ladder as the area’s own rule, from today when asked, and says so', async () => {
    const e = await open()
    await typeGrade(e, 0, 'Grade 1')
    await e.press('Add a grade')
    await typeGrade(e, 3, 'G4')
    await typeDesignation(e, 3, 'Manager')
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.equal(saves(e)[0].args[0], KEY)
    assert.deepEqual(saves(e)[0].args[1], {
      scope_type: 'organisation',
      scope_id: 0,
      state: 'set',
      payload: { grades: [{ code: 'g1', grade: 'Grade 1', designation: 'Trainee' }, { code: 'g2', grade: 'G2', designation: 'Executive' }, { code: 'g3', grade: 'G3', designation: null }, { grade: 'G4', designation: 'Manager' }] },
      effective_from: TODAY,
    })
    assert.deepEqual(Object.keys(sentChange(e).payload as object), ['grades'], 'one key')
    assert.match(e.text(), /Saved\. The new rules apply to everyone from 21 Dec\./)
    assert.deepEqual(values(e), ['Grade 1', 'G2', 'G3', 'G4'], 'the form does not flip back to the old rows')
  })

  it('does not offer "Next leave year": a change starts today or on a day the person picks', async () => {
    const e = await open()
    await typeGrade(e, 0, 'Grade 1')
    const choice = bar(e).querySelector('select') as HTMLSelectElement

    assert.deepEqual(Array.from(choice.options).map((option) => option.text), ['Today', 'Pick a date'])
  })

  it('says what a change leaves alone, in the area’s own words: nobody’s grade changes', async () => {
    const e = await open()

    assert.match(textOf(bar(e)), /Nobody's grade changes\. Grades are offered where internal jobs and promotions are set up\./)
    assert.doesNotMatch(textOf(bar(e)), /Approved leave|Probation|Tasks already made|Ratings already given|Messages already sent|Documents already made|Deals moved/)
  })

  it('asks first on a phone, in the same words', async () => {
    const e = await open(detailOf(), { phone: true })
    await typeGrade(e, 0, 'Grade 1')
    await e.press('Save')

    assert.equal(saves(e).length, 0, 'asked first')
    assert.match(textOf(alertDialog(e)), /Save these rules\? 124 people, from 21 Dec\. Nobody's grade changes\. Grades are offered where internal jobs and promotions are set up\./)
    await e.press('Save', alertDialog(e)!)
    assert.equal(saves(e).length, 1)
  })

  it('does not call a rule changed because it was typed in again as it was, or because a space was added at the end', async () => {
    const e = await open()
    await typeGrade(e, 0, 'G1!')
    await typeGrade(e, 0, 'G1')
    assert.equal(e.save().disabled, true, 'back where it was: nothing to save')

    await typeGrade(e, 0, 'G1   ')
    assert.equal(e.save().disabled, true)
    await typeDesignation(e, 2, '   ')
    assert.equal(e.save().disabled, true, 'an empty designation is none, as it was')
  })

  it('brings an earlier change back into the form, rows and all, and does not save it by itself', async () => {
    const entry = (version: number, value: Rule, day: string, by: string) => ({
      version,
      effective_from: day,
      state: 'set' as const,
      payload: JSON.parse(JSON.stringify(value)) as Record<string, unknown>,
      note: null,
      by,
      created_at: `${day} 09:30:00`,
      sentences: ruleSentences(value),
    })
    const older: Rule = { grades: [{ code: 'g1', grade: 'G1', designation: 'Intern' }, { code: 'g9', grade: 'G9', designation: null }] }
    const e = await open(detailOf(), { handlers: { getHistory: async () => [entry(2, SAVED, '2026-12-12', 'Anita'), entry(1, older, '2026-03-20', 'Ravi')] } })
    await e.press('History')
    assert.ok(e.named('See the year', dialog(e)!) === null, 'no year to see')
    await e.press('Use the rules from 20 Mar again', dialog(e)!)
    await e.quiet()

    assert.equal(saves(e).length, 0, 'nothing is written until Save')
    assert.deepEqual(values(e), ['G1', 'G9'], 'the rows show the earlier rule')
    assert.deepEqual(designations(e), ['Intern', ''])
    assert.equal(e.save().disabled, false, 'and it can be saved as a new change')
    await e.press('Save')
    assert.deepEqual((sentChange(e).payload as { grades: Array<{ code?: string }> }).grades.map((step) => step.code), ['g1', 'g9'], 'with the codes the organisation already holds')
  })
})

describe('designations and grades: the console and the list', () => {
  afterEach(disposeAll)

  it('opens from the list as a Talent area', async () => {
    const areas = [
      areaFixture(),
      areaFixture({ key: KEY, module: 'talent', title: 'Designations and grades', purpose: 'The grades of the organisation and the designation of each, in order.', live: null, status: 'not_set_up', headline: null, sentences: [], more: 0, overrides: 0, changed: null }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')).map(textOf)
    assert.ok(chips.includes('Talent'), `chips: ${chips.join(', ')}`)

    await e.press('Talent')
    assert.match(e.text(), /Designations and grades/)
    assert.doesNotMatch(e.text(), /Leave policy/)

    await e.press('Designations and grades')
    assert.deepEqual(e.opened, [KEY])
  })

  it('does not say the area cannot be opened here', async () => {
    const e = await open()

    assert.doesNotMatch(e.text(), /cannot be opened on this screen yet/)
  })
})

describe('designations and grades: words and names', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|org_grades|org_designation|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

  function check(e: Opened, where: string) {
    const parts = readableParts(e.doc().body)
    assert.ok(parts.join(' ').length > 40, `${where}: there is something to read`)

    for (const part of parts) {
      assert.deepEqual(bannedIn(part), [], `${where}: "${part.slice(0, 120)}"`)
      assert.doesNotMatch(part, DATABASE_WORDS, `${where}: "${part.slice(0, 120)}" has a database word`)
    }
  }

  it('holds none of the maker’s vocabulary in any state a person can reach', async () => {
    check(await open(), 'a saved rule')
    await disposeAll()
    check(await open(detailOf(null)), 'nothing saved yet')
    await disposeAll()
    check(await open(detailOf({ grades: [] })), 'an empty list')
    await disposeAll()
    check(await open(detailOf({ grades: [{ code: 'only', grade: 'Only', designation: null }] })), 'one grade')
    await disposeAll()
    check(await open(detailOf(SAVED, { can_edit: false })), 'only looking')
    await disposeAll()
    check(await open(detailOf(), { phone: true }), 'a phone')
    await disposeAll()

    const started = await open(detailOf(null))
    await started.press('Start from an example: G1 to G5')
    await started.quiet(200)
    check(started, 'after the example')
    await disposeAll()

    const added = await open()
    await added.press('Add a grade')
    await added.quiet(250)
    check(added, 'a new row with the server’s sentence under it')
    await disposeAll()

    const refused = await open(detailOf(), { handlers: { saveChange: () => { throw refusal({ 'grades.1.grade': 'Two grades cannot be the same.', 'grades.0.designation': 'A designation can have at most 60 characters.' }) } } })
    await typeGrade(refused, 0, 'Grade 1')
    await refused.press('Save')
    check(refused, 'a refused save')
    await disposeAll()

    const history = await open()
    await history.press('History')
    check(history, 'the history')
  })

  it('names every control: the boxes, the buttons of each row, the choice of day, the two buttons of the bar', async () => {
    const e = await open()
    const controls = Array.from(e.doc().body.querySelectorAll('button, input, select, a')) as HTMLElement[]

    for (const control of controls) {
      if ((control as HTMLInputElement).type === 'hidden') continue
      const label = control.getAttribute('aria-label') ?? textOf(control)
      assert.ok(label.trim() !== '', `a ${control.tagName.toLowerCase()} has no name: ${control.outerHTML.slice(0, 90)}`)
    }
    assert.ok(e.named('Move G2 up') && e.named('Move G2 down') && e.named('Remove G2'), 'each row’s buttons are named for its grade')
    assert.ok(e.labelled('Designation of G2'), 'and so is its designation box')
  })

  it('has no control that sends a message or deletes anything: it only sets the list', async () => {
    const e = await open()

    for (const control of Array.from(e.doc().body.querySelectorAll('button, a, [role="switch"]')) as HTMLElement[]) {
      const name = control.getAttribute('aria-label') ?? textOf(control)
      assert.doesNotMatch(name, /\bsend\b|\bturn on\b|\benable\b|\bdelete\b/i, `"${name}" would do more than set the list`)
    }
    assert.equal(e.fake.callsTo('turnOn').length, 0)
  })

  it('draws no uppercase or tracked text of its own and no colour of its own', async () => {
    const e = await open()
    const classes = Array.from(e.root().querySelectorAll('[class]')).map((element) => element.getAttribute('class') ?? '').join(' ')

    assert.doesNotMatch(classes, /uppercase|tracking-|gradient|blur-|shadow-\[/)
  })
})
