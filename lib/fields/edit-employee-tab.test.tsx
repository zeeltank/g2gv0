import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf, typeInto, type Kit } from './dom-helpers'
import type { ResolvedField } from './types'

/**
 * Edit Employee, Personal Information: where the organisation's own questions appear, and how an edit of them is saved. The administrator chooses where a question shows ("Where it
 * shows" in Field settings), and the Add wizard honours it; this screen has to as well, or the same question is in one place on Add and somewhere else on Edit. The Edit sheet has no
 * "Employment" or "Reporting & bank" step (job role, employee number and joined date sit under Personal Details; bank is its own part), so the six places of the registry map onto the
 * parts this sheet has. The real tab and hook, only the network replaced.
 */

const field = (id: number, label: string, section: string, over: Partial<ResolvedField> = {}): ResolvedField => ({
  id, key: `q${id}`, label, type: 'text', required: false, editable: true, masked: false, help_text: null, section, options: [], number_min: null, number_max: null, preset: null,
  reason: 'Yours: made by this organisation.', value: null, ...over,
})

const PERSONAL = field(41, 'Blood group', 'personal')
const EMPLOYMENT = field(42, 'Union member number', 'employment')
const ADDRESS = field(43, 'Landmark', 'address')
const REPORTING = field(44, 'Cost centre', 'reporting_bank')
const ATTENDANCE = field(45, 'Badge colour', 'attendance')
const ADDITIONAL = field(46, 'T-shirt size', 'additional')
const ALL = [PERSONAL, EMPLOYMENT, ADDRESS, REPORTING, ATTENDANCE, ADDITIONAL]

const EMPLOYEE = { id: 7, full_name: 'Meera Shah', first_name: 'Meera', last_name: 'Shah', email: 'meera@example.test', mobile: '9876543210', status: 'Active', user_profile_id: 3, department_id: 1 }

const resolved = (fields: ResolvedField[], canManage = false) => ({ success: true, message: 'ok', data: { entity: 'tbluser', surface: 'edit', can_manage: canManage, fields } })

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

interface OpenOptions {
  fields?: ResolvedField[]
  canManage?: boolean
  /** What the page's save does with what the tab hands it (it may throw what the server said). */
  save?: (data: Record<string, unknown>) => Promise<void> | void
}

async function openTab(opts: OpenOptions = {}) {
  const screen = await screenKit({
    pathname: '/module/organizational-management/user-management/employee-directory',
    respond: (call: Call) => {
      if (call.path.endsWith('/field-settings/resolve/tbluser/edit')) return resolved(opts.fields ?? ALL, opts.canManage)
      return undefined
    },
  })
  active = screen

  const { PersonalInfoTab } = await import('../../components/domain/organization/edit-employee/personal-info-tab')
  const saved: Array<Record<string, unknown>> = []
  await screen.mount(
    screen.k.h(PersonalInfoTab, {
      employee: EMPLOYEE,
      departments: [],
      jobRoles: [],
      userProfiles: [{ id: 3, name: 'HR Manager' }],
      employeesList: [],
      shifts: [],
      locations: [],
      onSave: async (data: Record<string, unknown>) => {
        saved.push(data)
        await opts.save?.(data)
      },
    }),
    80,
  )

  const { k } = screen
  const part = (name: string) => k.all('button').find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined
  const open = async (name: string) => {
    const found = part(name)
    assert.ok(found, `the part "${name}" is in the list on the left`)
    await k.click(found)
    await settle(k, 6)
  }
  const press = async (name: string) => {
    const found = k.all('button').find((candidate) => textOf(candidate) === name)
    assert.ok(found, `the button "${name}" is drawn`)
    await k.click(found)
    await settle(k, 8)
  }
  /** The labels of the organisation's own questions on the part that is open. */
  const questions = () => ALL.map((entry) => entry.label).filter((label) => question(k, label) !== null)

  return { ...screen, part, open, press, questions, saved }
}

function question(k: Kit, label: string) {
  const tag = k.all('label').find((candidate) => textOf(candidate).replace(/\*$/, '').trim() === label)
  const id = tag?.getAttribute('for')
  return id ? (k.one(`[id="${id}"]`) as HTMLInputElement | null) : null
}

function sentenceBeside(k: Kit, element: HTMLElement | null) {
  return (element?.getAttribute('aria-describedby') ?? '').split(' ').map((id) => textOf(k.one(`[id="${id}"]`))).join(' ').trim()
}

describe('Edit Employee: the organisation’s own questions where they were placed', () => {
  it('draws each question on the part of the sheet its place maps to, and the rest under Additional Details', async () => {
    const s = await openTab()

    assert.deepEqual(s.questions(), ['Blood group', 'Union member number'], 'Personal Details: its own place and Employment (job role and joined date live here on Edit)')

    await s.open('Address')
    assert.deepEqual(s.questions(), ['Landmark'])

    await s.open('Reporting')
    assert.deepEqual(s.questions(), ['Cost centre'], 'Reporting & bank sits with Reporting')

    await s.open('Attendance')
    assert.deepEqual(s.questions(), ['Badge colour'])

    await s.open('Additional Details')
    assert.deepEqual(s.questions(), ['T-shirt size'])
  })

  it('has no Additional Details part when nothing was placed there, and shows nothing extra when the organisation has no questions', async () => {
    const s = await openTab({ fields: [PERSONAL] })
    assert.ok(s.part('Additional Details') === undefined, 'no empty part in the list')
    assert.deepEqual(s.questions(), ['Blood group'])
    await disposeAll()
    active?.restore()

    const none = await openTab({ fields: [] })
    assert.ok(none.part('Additional Details') === undefined)
    assert.deepEqual(none.questions(), [])
    await none.press('Save Changes')
    assert.equal(none.saved.length, 1)
    assert.equal('custom_fields' in none.saved[0], false, 'no custom_fields key')
  })

  it('sends only the answers that were changed, in the same save as the profile', async () => {
    const s = await openTab({ fields: [field(41, 'Blood group', 'personal', { value: 'O+' }), field(43, 'Landmark', 'address', { value: 'Near the temple' })] })
    assert.equal((question(s.k, 'Blood group') as HTMLInputElement).value, 'O+', 'what is stored is shown')

    await s.press('Save Changes')
    assert.equal('custom_fields' in s.saved[0], false, 'an untouched answer is never rewritten')

    await typeInto(s.k, question(s.k, 'Blood group') as Element, 'AB+')
    await s.press('Save Changes')
    assert.deepEqual(s.saved[1].custom_fields, { '41': 'AB+' }, 'only the one that changed')
  })

  it('stops a save that clears a required answer, on the part that holds it, with the sentence beside it', async () => {
    const s = await openTab({ fields: [field(41, 'Blood group', 'personal', { value: 'O+' }), field(43, 'Landmark', 'address', { value: 'Near the temple', required: true })] })

    await s.open('Address')
    await typeInto(s.k, question(s.k, 'Landmark') as Element, '')
    await s.open('Personal Details')
    await s.press('Save Changes')

    assert.equal(s.saved.length, 0, 'nothing was sent')
    const box = question(s.k, 'Landmark')
    assert.ok(box, 'the sheet went to the part with the problem')
    assert.equal(sentenceBeside(s.k, box), 'This field is required.')
  })

  it('puts the server’s sentence beside the question, on the part that holds it, when the server refuses an answer', async () => {
    const s = await openTab({
      fields: [PERSONAL, ADDRESS],
      save: async () => {
        const { PlatformApiError } = await import('./client')
        throw new PlatformApiError('The given data was invalid.', 422, { 'custom_fields.43': ['Pick a landmark from the list.'] })
      },
    })
    await typeInto(s.k, question(s.k, 'Blood group') as Element, 'AB+')
    await s.open('Address')
    await typeInto(s.k, question(s.k, 'Landmark') as Element, 'Somewhere')
    await s.open('Personal Details')

    await s.press('Save Changes')

    assert.equal(s.saved.length, 1)
    const box = question(s.k, 'Landmark')
    assert.ok(box, 'the sheet went to the part with the refused question')
    assert.equal(sentenceBeside(s.k, box), 'Pick a landmark from the list.')
    assert.equal(box.value, 'Somewhere', 'what was typed is still there')
  })

  it('offers “Add or change custom fields” only to a person who may change them', async () => {
    const who = await openTab({ fields: [], canManage: true })
    const link = who.k.all('a').find((candidate) => textOf(candidate) === 'Add or change custom fields')
    assert.ok(link, 'the link is there even when there are no questions yet')
    assert.ok((link.getAttribute('href') ?? '').includes('/platform-services/fields-configuration?entity=tbluser&surface=edit'))
    await disposeAll()
    active?.restore()

    const other = await openTab({ fields: [], canManage: false })
    assert.equal(other.k.all('a').some((candidate) => textOf(candidate) === 'Add or change custom fields'), false)
  })
})
