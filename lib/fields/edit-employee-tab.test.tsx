import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { textOf, typeInto } from './dom-helpers'
import type { ResolvedField } from './types'
import { answering, byLabel, DIRECTORY_PATH, field, openPart, partsOf, PERSON, press, profileHarness, savesOf, sentenceBeside } from '../organization/employee-drawer-kit'

/**
 * Edit Employee, Profile: where the organisation's own questions appear, and how an edit of them is saved. The administrator chooses where a question shows ("Where it shows" in
 * Field settings), and the Add wizard honours it; this screen has to as well, or the same question is in one place on Add and somewhere else on Edit.
 *
 * The drawer's Profile has six parts down the left (Personal, Work, Address, Emergency contacts, Reporting, More details), so the six places of the registry map onto them:
 * Employment and Attendance are about work and sit in Work, Reporting & bank sits with Reporting, and anything placed nowhere in particular is More details. (The old sheet
 * kept job role, number and joining date under "Personal Details" and had its own Attendance and Additional Details parts; this test was keyed to those labels and is rewritten
 * on purpose.) The real tab and hook, only the network replaced.
 */

const PERSONAL = field(41, 'Blood group', 'personal')
const EMPLOYMENT = field(42, 'Union member number', 'employment')
const ADDRESS = field(43, 'Landmark', 'address')
const REPORTING = field(44, 'Cost centre', 'reporting_bank')
const ATTENDANCE = field(45, 'Badge colour', 'attendance')
const ADDITIONAL = field(46, 'T-shirt size', 'additional')
const ALL = [PERSONAL, EMPLOYMENT, ADDRESS, REPORTING, ATTENDANCE, ADDITIONAL]

const REPORTING_OVERVIEW = { manager: null, method: null, chain: [], direct_reports: [], direct_report_count: 0, manager_receives: [] }
const OPTIONS = {
  relationships: [], dial_codes: [{ country_code: 'IN', dial_code: '+91', name: 'India' }], reporting_methods: [{ value: 'direct', label: 'Direct' }],
  limits: { emergency_contacts: 5, responsibilities: 10 },
}

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

interface OpenOptions {
  fields?: ResolvedField[]
  canManage?: boolean
  /** Who is looking: HR may change the record, anybody else may only read it. */
  canEdit?: boolean
  /** What the server answers to a save (it may refuse). */
  save?: (call: Call) => unknown
}

async function openTab(opts: OpenOptions = {}) {
  const screen = await screenKit({
    pathname: DIRECTORY_PATH,
    respond: answering(opts.fields ?? ALL, opts.canManage, (call) => {
      if (call.path.endsWith('/employee-record/options')) return { status: 1, message: 'ok', data: OPTIONS }
      if (call.path.endsWith('/employee-record/7/reporting')) return { status: 1, message: 'ok', data: REPORTING_OVERVIEW }
      if (call.method === 'PUT') return opts.save?.(call)
      return undefined
    }),
  })
  active = screen

  const Harness = await profileHarness()
  await screen.mount(screen.k.h(Harness, { employee: PERSON, canEdit: opts.canEdit ?? true }), 80)

  const { k } = screen
  /** The labels of the organisation's own questions on the part that is open. */
  const questions = () => ALL.map((entry) => entry.label).filter((label) => byLabel(k, label) !== null)

  return { ...screen, questions, saves: () => savesOf(screen.calls) }
}

describe('Edit Employee: the organisation’s own questions where they were placed', () => {
  it('draws each question on the part of the profile its place maps to, and the rest under More details', async () => {
    const s = await openTab()

    assert.deepEqual(s.questions(), ['Blood group'], 'Personal: its own place only')

    await openPart(s.k, 'Work')
    assert.deepEqual(s.questions(), ['Union member number', 'Badge colour'], 'Employment and Attendance are about work')

    await openPart(s.k, 'Address')
    assert.deepEqual(s.questions(), ['Landmark'])

    await openPart(s.k, 'Reporting')
    assert.deepEqual(s.questions(), ['Cost centre'], 'Reporting & bank sits with Reporting')

    await openPart(s.k, 'More details')
    assert.deepEqual(s.questions(), ['T-shirt size'])
  })

  it('has no More details part for somebody who can only look, when nothing was placed there', async () => {
    const s = await openTab({ fields: [PERSONAL], canEdit: false })
    assert.deepEqual(partsOf(s.k), ['Personal', 'Work', 'Address', 'Emergency contacts', 'Reporting'])
    // A person who may not change the record is shown each answer as text, not as a box.
    assert.match(s.k.bodyText(), /Blood group/)
    assert.equal(byLabel(s.k, 'Blood group'), null, 'and there is nothing to type in')
  })

  it('keeps More details for somebody who can only look when a question was placed there', async () => {
    const s = await openTab({ fields: [PERSONAL, ADDITIONAL], canEdit: false })
    assert.ok(partsOf(s.k).includes('More details'))
    await openPart(s.k, 'More details')
    assert.match(s.k.bodyText(), /T-shirt size/)
  })

  it('keeps More details for HR, with one plain sentence, when the organisation has no questions', async () => {
    const s = await openTab({ fields: [] })
    assert.deepEqual(s.questions(), [])
    await openPart(s.k, 'More details')
    assert.match(s.k.bodyText(), /No other questions have been added yet\./)
    assert.equal(s.k.all('button').some((button) => textOf(button) === 'Save'), false, 'there is nothing in this part to save')

    await openPart(s.k, 'Personal')
    await press(s.k, 'Save')
    assert.equal(s.saves().length, 0, 'nothing was changed, so nothing is sent')
  })

  it('sends only the answers that were changed, in the same save as the profile', async () => {
    const s = await openTab({ fields: [field(41, 'Blood group', 'personal', { value: 'O+' }), field(43, 'Landmark', 'address', { value: 'Near the temple' })] })
    assert.equal((byLabel(s.k, 'Blood group') as HTMLInputElement).value, 'O+', 'what is stored is shown')

    await press(s.k, 'Save')
    assert.equal(s.saves().length, 0, 'an untouched answer is never rewritten')

    await typeInto(s.k, byLabel(s.k, 'Blood group') as Element, 'AB+')
    await press(s.k, 'Save')

    assert.equal(s.saves().length, 1)
    assert.deepEqual(s.saves()[0].body, { custom_fields: { '41': 'AB+' } }, 'only the one that changed, and no profile field with it')
  })

  it('stops a save that clears a required answer, on the part that holds it, with the sentence beside it', async () => {
    const s = await openTab({ fields: [field(41, 'Blood group', 'personal', { value: 'O+' }), field(43, 'Landmark', 'address', { value: 'Near the temple', required: true })] })

    await openPart(s.k, 'Address')
    await typeInto(s.k, byLabel(s.k, 'Landmark') as Element, '')
    await openPart(s.k, 'Personal')
    await press(s.k, 'Save')

    assert.equal(s.saves().length, 0, 'nothing was sent')
    const box = byLabel(s.k, 'Landmark')
    assert.ok(box, 'the profile went to the part with the problem')
    assert.equal(sentenceBeside(s.k, box), 'This field is required.')
  })

  it('puts the server’s sentence beside the question, on the part that holds it, when the server refuses an answer', async () => {
    const s = await openTab({
      fields: [PERSONAL, ADDRESS],
      save: () => ({ status: 0, message: 'The given data was invalid.', errors: { 'custom_fields.43': ['Pick a landmark from the list.'] }, __status: 422 }),
    })
    await typeInto(s.k, byLabel(s.k, 'Blood group') as Element, 'AB+')
    await openPart(s.k, 'Address')
    await typeInto(s.k, byLabel(s.k, 'Landmark') as Element, 'Somewhere')
    await openPart(s.k, 'Personal')

    await press(s.k, 'Save')

    assert.equal(s.saves().length, 1)
    const box = byLabel(s.k, 'Landmark')
    assert.ok(box, 'the profile went to the part with the refused question')
    assert.equal(sentenceBeside(s.k, box), 'Pick a landmark from the list.')
    assert.equal(box.value, 'Somewhere', 'what was typed is still there')
  })

  it('offers “Add or change custom fields” only to a person who may change them', async () => {
    const who = await openTab({ fields: [], canManage: true })
    await openPart(who.k, 'More details')
    const link = who.k.all('a').find((candidate) => textOf(candidate) === 'Add or change custom fields')
    assert.ok(link, 'the link is there even when there are no questions yet')
    assert.ok((link.getAttribute('href') ?? '').includes('/platform-services/fields-configuration?entity=tbluser&surface=edit'))
    await disposeAll()
    active?.restore()

    const other = await openTab({ fields: [], canManage: false })
    await openPart(other.k, 'More details')
    assert.equal(other.k.all('a').some((candidate) => textOf(candidate) === 'Add or change custom fields'), false)
  })
})
