import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose, openArea, textOf, typeInto, type Opened } from './kit'
import { COPY } from '../../components/domain/master-setup/copy'
import { GRADES, TODAY, detailFixture, levelFixture } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'
import type { AreaDetail, AreaSetting, PolicyLevel, PreviewRequest, PreviewResult, ResolveResult } from '@/types/master-setup'

/**
 * "Probation and notice" with its new kind of group, a GRADE (the owner's answers of 24 Dec 2026: a rule for a grade beats a rule for a category, a department beats a grade, and only
 * probation and notice differ by grade), in a fake browser with a fake server shaped as the back end writes it: the area lists the level `grade`, `pickers.grades` is the organisation's
 * own list in the order it wrote it (`{code, label}`), `pickers.grade_list` says whether the list exists, and a saved level says `applies_to: "grade G2"`.
 *
 * What is checked: the drawer offers a grade only when there is a list to pick from, the grades come in the list's order, a rule is saved under the grade's CODE (never its words), a
 * draft reads the way the saved rule reads, an organisation with no list sees the old drawer plus one plain sentence, and nothing but the grade as people read it is ever on screen.
 */

const KEY = 'people.probation_notice'

const SETTINGS: AreaSetting[] = [
  { key: 'probation_months', label: 'Months of probation', type: 'months', unit: 'months', min: 1, max: 24, default: null, options: [], help: null },
  { key: 'notice_days', label: 'Days of notice', type: 'days', unit: 'days', min: 0, max: 365, default: 30, options: [], help: null },
]

interface Rule {
  probation_months: number | null
  notice_days: number
}

const EVERYONE: Rule = { probation_months: 6, notice_days: 30 }
const NO_LIST_SENTENCE = /To make an exception for a grade, first write the list of grades under Designations and grades\./

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

function ruleSentences(rule: Rule) {
  return [
    {
      key: 'probation_months',
      label: 'Probation',
      sentence: rule.probation_months === null ? 'No probation length is set: HR types the dates.' : `New joiners are on probation for ${plural(rule.probation_months, 'month')}.`,
      short: rule.probation_months === null ? 'none' : plural(rule.probation_months, 'month'),
    },
    { key: 'notice_days', label: 'Notice period', sentence: `Notice period: ${plural(rule.notice_days, 'day')}.`, short: plural(rule.notice_days, 'day') },
  ]
}

function levelOf(over: Partial<PolicyLevel> & Pick<PolicyLevel, 'scope_type' | 'scope_id' | 'applies_to'>, rule: Rule): PolicyLevel {
  const base = levelFixture(over)

  return { ...base, in_force: base.in_force ? { ...base.in_force, payload: { ...rule }, sentences: ruleSentences(rule) } : null }
}

/** A rule for one grade, as the server lists it: the code is what it is saved under, `grade G2` is how the server says who it is for. */
const gradeLevel = (code: string, label: string, rule: Rule) => levelOf({ scope_type: 'grade', scope_id: code, applies_to: `grade ${label}` }, rule)

/** The area as the server reads it for an organisation that has written its list of grades (G1, G2, G3) and saved a rule for everyone. */
function detailOf(extraLevels: PolicyLevel[] = [], over: Partial<AreaDetail> = {}): AreaDetail {
  const base = detailFixture({
    key: KEY,
    module: 'talent',
    title: 'Probation and notice',
    purpose: 'How long a new joiner’s probation lasts and how much notice someone gives when they leave.',
    scopes: ['organisation', 'department', 'grade', 'category', 'employee'],
    settings: SETTINGS,
    presets: [],
    live: null,
    levels: [levelOf({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' }, EVERYONE), ...extraLevels],
    has_organisation_policy: true,
  })

  return { ...base, pickers: { ...base.pickers, grades: GRADES, grade_list: true }, ...over }
}

/** The same area for an organisation that has not written a list: the level is given, there is nothing to pick, and `grade_list` says so. */
const withoutList = (): AreaDetail => {
  const base = detailOf()

  return { ...base, pickers: { ...base.pickers, grades: [], grade_list: false } }
}

function previewOf(request: PreviewRequest): PreviewResult {
  const rule = request.payload as unknown as Rule
  const named = request.user_id !== undefined

  return {
    payload: request.payload,
    sentences: ruleSentences(rule),
    person: {
      as_of: TODAY,
      typical: !named,
      person: named ? { id: request.user_id as number, name: 'Priya Shah', joined: '2024-06-03' } : null,
      probation: { months: rule.probation_months ?? null, joining: '2027-01-01', ends: rule.probation_months === null ? null : '2027-06-30' },
      notice: { days: rule.notice_days ?? 30, notice_date: TODAY, last_working_day: '2027-01-20' },
    },
  } as unknown as PreviewResult
}

const open = (detail: AreaDetail = detailOf(), more: Parameters<typeof openArea>[0] = {}) =>
  openArea({ ...more, detail, props: { areaKey: KEY, ...more.props }, handlers: { previewPolicy: async (_key, body) => previewOf(body), ...more.handlers } })

const months = (e: Opened) => e.field('probation_months') as HTMLInputElement
const notice = (e: Opened) => e.field('notice_days') as HTMLInputElement
const bar = (e: Opened) => e.k.one('[data-save-bar]') as HTMLElement
const dialog = (e: Opened) => e.k.one('[role="dialog"]')
const alertDialog = (e: Opened) => e.k.one('[role="alertdialog"]')
const saves = (e: Opened) => e.fake.callsTo('saveChange')
const chip = (e: Opened) => textOf(e.root().querySelector('[data-applies-chip]'))

async function openDrawer(e: Opened) {
  await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
  await e.quiet()
}

/** The words on the radio buttons of "Make an exception for", in the order they are drawn. */
const kindsOf = (e: Opened) => Array.from(dialog(e)!.querySelectorAll('label')).filter((label) => label.querySelector('input[type="radio"]')).map(textOf)

const optionsOf = (e: Opened, label: string) => Array.from((e.labelled(label, dialog(e)!) as HTMLSelectElement).options).map((option) => option.text)

describe('grades: what the drawer offers', () => {
  afterEach(disposeAll)

  it('offers a grade between a department and a category, and lists the grades in the order the list is written', async () => {
    const e = await open()
    await openDrawer(e)

    assert.deepEqual(kindsOf(e), ['A department', 'A grade', 'A category', 'One person'])

    await e.choosing('A grade')
    assert.deepEqual(optionsOf(e, 'Grade'), ['Choose', 'G1', 'G2', 'G3'], 'the organisation’s own order, not an alphabetical one')
    assert.equal(e.named('Add exception', dialog(e)!)!.hasAttribute('disabled'), true, 'nothing is picked yet')
    assert.doesNotMatch(textOf(dialog(e)), NO_LIST_SENTENCE, 'there is a list: nothing to explain')
  })

  it('follows the order of the list when the organisation reorders it', async () => {
    const base = detailOf()
    const e = await open({ ...base, pickers: { ...base.pickers, grades: [{ code: 'm2', label: 'M2' }, { code: 'g1', label: 'G1' }, { code: 'senior_executive', label: 'Senior Executive' }] } })
    await openDrawer(e)
    await e.choosing('A grade')

    assert.deepEqual(optionsOf(e, 'Grade'), ['Choose', 'M2', 'G1', 'Senior Executive'])
  })

  it('adds a grade as a draft that reads the way the saved rule will, starts from the rule for everyone, and saves under the grade’s code and not its words', async () => {
    const e = await open()
    await openDrawer(e)
    await e.choosing('A grade')
    await choose(e.k, e.labelled('Grade', dialog(e)!), 'g2')
    await e.quiet()
    await e.press('Add exception', dialog(e)!)

    assert.ok(dialog(e) === null, 'the drawer closes')
    assert.equal(chip(e), 'Applies to: Grade G2 (6)')
    assert.match(e.text(), /The form now shows a rule for grade G2\. It is not saved yet\./)
    assert.match(e.text(), /You are changing the rule for grade G2\./)
    assert.equal(months(e).value, '6', 'it starts as a copy of the rule for everyone')
    assert.equal(notice(e).value, '30')
    assert.deepEqual(Array.from(bar(e).querySelectorAll('label')).map(textOf), ['Only for grade G2', 'Change for all 124'])
    assert.equal(e.radio('Only for grade G2').checked, true, 'it starts on the group that was picked')

    await e.typeDays('probation_months', '3')
    await e.quiet(100)
    await e.press('Save')

    assert.equal(saves(e).length, 1)
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'grade', scope_id: 'g2', state: 'set', payload: { probation_months: 3, notice_days: 30 }, effective_from: TODAY })
  })

  it('can still change the rule for everyone from a grade’s draft, and then saves for everyone', async () => {
    const e = await open()
    await openDrawer(e)
    await e.choosing('A grade')
    await choose(e.k, e.labelled('Grade', dialog(e)!), 'g1')
    await e.quiet()
    await e.press('Add exception', dialog(e)!)

    await e.choosing('Change for all 124')
    await e.typeDays('notice_days', '45')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'organisation', scope_id: 0, state: 'set', payload: { probation_months: 6, notice_days: 45 }, effective_from: TODAY })
  })

  it('lists a grade that already has a rule, edits it from its own numbers, and no longer offers that grade', async () => {
    const e = await open(detailOf([gradeLevel('g2', 'G2', { probation_months: 3, notice_days: 15 })]))
    await openDrawer(e)

    const rows = Array.from(dialog(e)!.querySelectorAll('li[data-level]'))
    assert.deepEqual(rows.map((row) => textOf(row.querySelector('p'))), ['Everyone 124 people', 'Grade G2 6 people'])
    assert.match(textOf(rows[1]), /Applies now/)

    await e.choosing('A grade')
    assert.deepEqual(optionsOf(e, 'Grade'), ['Choose', 'G1', 'G3'], 'G2 has its rule already')

    await e.press('Edit the rule for grade G2')
    assert.ok(dialog(e) === null)
    assert.equal(chip(e), 'Applies to: Grade G2 (6)')
    assert.match(e.text(), /You are changing the rule for grade G2\./)
    assert.equal(months(e).value, '3')
    assert.equal(notice(e).value, '15')

    await e.typeDays('notice_days', '20')
    await e.quiet(100)
    await e.press('Save')
    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'grade', scope_id: 'g2', state: 'set', payload: { probation_months: 3, notice_days: 20 }, effective_from: TODAY })
  })

  it('ends a grade’s exception after asking, as a change that sends the grade back to the rule for everyone', async () => {
    const e = await open(detailOf([gradeLevel('g2', 'G2', { probation_months: 3, notice_days: 15 })]))
    await openDrawer(e)
    await e.press('End exception: grade G2')

    assert.match(textOf(alertDialog(e)), /End the exception for grade G2\?/)
    assert.equal(saves(e).length, 0, 'not before the answer')
    await e.press('End exception', alertDialog(e)!)

    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'grade', scope_id: 'g2', state: 'inherit', effective_from: TODAY })
    assert.match(e.text(), /The exception for grade G2 has ended\./)
  })

  it('says every grade has an exception when none is left to pick, and offers nothing to add', async () => {
    const e = await open(detailOf([gradeLevel('g1', 'G1', EVERYONE), gradeLevel('g2', 'G2', EVERYONE), gradeLevel('g3', 'G3', EVERYONE)]))
    await openDrawer(e)
    await e.choosing('A grade')

    assert.match(textOf(dialog(e)), /Every grade already has an exception\./)
    assert.equal(e.named('Add exception', dialog(e)!)!.hasAttribute('disabled'), true)
  })

  it('keeps the other kinds working beside it: a department is still picked from the departments and saved under its number', async () => {
    const e = await open()
    await openDrawer(e)
    await choose(e.k, e.labelled('Department', dialog(e)!), '6')
    await e.quiet()
    await e.press('Add exception', dialog(e)!)
    await e.typeDays('notice_days', '20')
    await e.quiet(100)
    await e.press('Save')

    assert.deepEqual(saves(e)[0].args[1], { scope_type: 'department', scope_id: 6, state: 'set', payload: { probation_months: 6, notice_days: 20 }, effective_from: TODAY })
  })
})

describe('grades: an organisation that has not written its list', () => {
  afterEach(disposeAll)

  it('offers no grade, says in one plain sentence where the list is written, and offers the other kinds as before', async () => {
    const e = await open(withoutList())
    await openDrawer(e)

    assert.deepEqual(kindsOf(e), ['A department', 'A category', 'One person'])
    assert.match(textOf(dialog(e)), NO_LIST_SENTENCE)
  })

  it('shows the screen as it always was when the server sends no grade list at all', async () => {
    const base = detailOf()
    const { grades: _grades, grade_list: _gradeList, ...pickers } = base.pickers
    const e = await open({ ...base, pickers })
    await openDrawer(e)

    assert.deepEqual(kindsOf(e), ['A department', 'A category', 'One person'])
    assert.doesNotMatch(textOf(dialog(e)), /grade/i, 'not a word about grades')
  })

  it('does not show the sentence before the rule for everyone is saved, because no exception can be made yet', async () => {
    const base = withoutList()
    const e = await open({ ...base, levels: [], has_organisation_policy: false })
    await openDrawer(e)

    assert.match(textOf(dialog(e)), /Save the rule for everyone first\. Then you can add exceptions\./)
    assert.doesNotMatch(textOf(dialog(e)), NO_LIST_SENTENCE)
  })

  it('does not offer the sentence to someone who may only look', async () => {
    const e = await open({ ...withoutList(), can_edit: false })
    await openDrawer(e)

    assert.doesNotMatch(textOf(dialog(e)), /Add an exception/)
    assert.doesNotMatch(textOf(dialog(e)), NO_LIST_SENTENCE)
  })
})

describe('grades: an area that does not give the level', () => {
  afterEach(disposeAll)

  it('shows nothing about grades even when the server sends a list, because the area does not write rules for a grade', async () => {
    const base = detailFixture()
    const e = await openArea({ detail: detailFixture({ pickers: { ...base.pickers, grades: GRADES, grade_list: true } }) })
    await openDrawer(e)

    assert.deepEqual(kindsOf(e), ['A department', 'A category', 'One person'], 'Leave policy keeps the groups it had')
    assert.doesNotMatch(textOf(dialog(e)), /grade/i)
  })

  it('says nothing about a missing list either', async () => {
    const base = detailFixture()
    const e = await openArea({ detail: detailFixture({ pickers: { ...base.pickers, grades: [], grade_list: false } }) })
    await openDrawer(e)

    assert.doesNotMatch(textOf(dialog(e)), NO_LIST_SENTENCE)
  })
})

describe('grades: the words in copy.ts', () => {
  it('says a draft for a grade the way the server says a saved one, so the two read alike', () => {
    assert.equal(COPY.gradeWho('G2'), 'grade G2')
    assert.equal(COPY.onlyFor(COPY.gradeWho('G2')), 'Only for grade G2')
    assert.equal(COPY.draftAdded(COPY.gradeWho('G2')), 'The form now shows a rule for grade G2. It is not saved yet.')
    assert.equal(COPY.endTitle(COPY.gradeWho('G2')), 'End the exception for grade G2?')
  })

  it('keeps the short labels without a period and the sentences with one, all in plain words', () => {
    for (const label of [COPY.kindGrade, COPY.pickGrade]) {
      assert.ok(!label.endsWith('.'), label)
      assert.doesNotMatch(label, /^[A-Z ]+$/, `${label} shouts`)
    }

    for (const sentence of [COPY.noMoreGrades, COPY.noGradeList]) assert.ok(sentence.endsWith('.'), sentence)
    for (const words of [COPY.kindGrade, COPY.pickGrade, COPY.noMoreGrades, COPY.noGradeList, COPY.gradeWho('G2')]) assert.deepEqual(bannedIn(words), [], words)
  })

  it('names the place the list is written by the name that place has in the list of areas', () => {
    assert.match(COPY.noGradeList, /under Designations and grades\.$/)
  })
})

describe('grades: the words', () => {
  afterEach(disposeAll)

  const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

  function check(e: Opened, where: string) {
    const parts = readableParts(e.doc().body)
    assert.ok(parts.join(' ').length > 40, `${where}: there is something to read`)

    for (const part of parts) {
      assert.deepEqual(bannedIn(part), [], `${where}: "${part.slice(0, 120)}"`)
      assert.doesNotMatch(part, DATABASE_WORDS, `${where}: "${part.slice(0, 120)}" has a database word`)
      assert.doesNotMatch(part, /\bg[123]\b/, `${where}: "${part.slice(0, 120)}" shows the code of a grade`)
    }
  }

  it('never shows the code of a grade or a maker’s word, in the drawer, the draft, the bar or the end question', async () => {
    const e = await open(detailOf([gradeLevel('g2', 'G2', { probation_months: 3, notice_days: 15 })]))
    await openDrawer(e)
    check(e, 'the drawer')
    await e.choosing('A grade')
    check(e, 'the grade picker')
    await choose(e.k, e.labelled('Grade', dialog(e)!), 'g3')
    await e.quiet()
    await e.press('Add exception', dialog(e)!)
    check(e, 'a draft for a grade')
    await disposeAll()

    const ending = await open(detailOf([gradeLevel('g2', 'G2', { probation_months: 3, notice_days: 15 })]))
    await openDrawer(ending)
    await ending.press('End exception: grade G2')
    check(ending, 'the question before ending a grade’s exception')
    await disposeAll()

    const noList = await open(withoutList())
    await openDrawer(noList)
    check(noList, 'no list of grades')
  })

  it('says which rule a named person follows when it is a grade’s', async () => {
    const why: ResolveResult = { source: 'grade', has_policy: true, version: 4, considered: [{ scope_type: 'grade', scope_id: 'g2', outcome: 'set' }], applies_to: 'grade G2', sentences: [] }
    const e = await open(detailOf([gradeLevel('g2', 'G2', { probation_months: 3, notice_days: 15 })]), { handlers: { getWhy: async () => why } })

    const box = e.labelled('Show for') as HTMLInputElement
    await e.k.click(box)
    await typeInto(e.k, box, 'Priya')
    await e.quiet(500)
    const options = e.k.all('[role="option"]')
    await e.k.click(options[1])
    await e.quiet(200)

    assert.match(e.text(), /Priya Shah follows the rule for grade G2\./)
    assert.deepEqual(e.fake.callsTo('getWhy').at(-1)!.args[1], { user_id: 41 }, 'the server is asked about her, by her number')
  })
})
