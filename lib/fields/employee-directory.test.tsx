import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf, typeInto } from './dom-helpers'
import type { ResolvedField } from './types'

/**
 * The Employee Directory, driven as a person meets it: the real screen, the real hooks and the real service clients, only the network replaced by a small server that
 * answers the way the real one does. What is proved is what the screen asks for, shows and writes; what the server itself checks is proved by the PHP tests.
 */

const EMERGENCY: ResolvedField = {
  id: 21, key: 'emergency_contact_number', label: 'Emergency contact number', type: 'text', required: false, editable: true, masked: false,
  help_text: null, section: 'personal', options: [], number_min: null, number_max: null, preset: null, reason: 'Yours: made by this organisation.',
}

const row = (id: number, first: string, last: string, over: Record<string, unknown> = {}) => ({
  id, first_name: first, middle_name: null, last_name: last, full_name: `${first} ${last}`, email: `${first.toLowerCase()}@example.test`, mobile: '9876543210', image: null, image_url: null,
  employee_no: `E-${id}`, employee_id: null, department_id: 1, allocated_standards: null, jobtitle_id: null, user_profile_id: 3, status: 1, joined_date: '2026-04-01', city: null, state: null,
  supervisor_opt: null, reporting_manager_id: null, shift_id: null, shift_name: null, location_id: null, location_name: 'Surat', profile_name: 'HR Manager', department_name: 'Science',
  jobrole: 'Teacher', jobrole_id: null, ...over,
})

const REFERENCE = { status: 1, data: { shifts: [], departments: [], job_roles: [], user_profiles: [], levels_of_responsibility: [], managers: [], next_employee_no: 'E-9', default_schedule: [], locations: [] } }

const resolvedList = (fields: ResolvedField[], canViewAll = true) => ({ success: true, message: 'ok', data: { entity: 'tbluser', surface: 'list', can_manage: false, can_view_all: canViewAll, fields } })

let active: { restore: () => void } | null = null
let restoreGlobals: (() => void) | null = null

afterEach(async () => {
  active?.restore()
  active = null
  restoreGlobals?.()
  restoreGlobals = null
  await disposeAll()
})

interface OpenOptions {
  people?: ReturnType<typeof row>[]
  fields?: ResolvedField[]
  /** What each answer says, by person then field id. */
  answers?: Record<string, Record<string, string | null>>
  /** Answers to a read of the custom answers wait for this before they come back. */
  holdAnswers?: Promise<void>
  width?: number
}

async function openDirectory(opts: OpenOptions = {}) {
  const people = opts.people ?? [row(7, 'Anil', 'Shah'), row(8, 'Bina', 'Rao')]
  const fields = opts.fields ?? []

  const screen = await screenKit({
    pathname: '/module/organizational-management/user-management/employee-directory',
    respond: async (call: Call) => {
      if (call.method === 'GET' && call.path.endsWith('/employees-management')) {
        const q = (call.query.get('q') ?? '').toLowerCase()
        const found = q ? people.filter((person) => String(person.full_name).toLowerCase().includes(q)) : people
        return { status: 1, message: 'ok', data: found, meta: { total: found.length, empty_is_expected: false, empty_reason: null } }
      }
      if (call.path.endsWith('/employees-management/reference-data')) return REFERENCE
      if (call.path.endsWith('/field-settings/resolve/tbluser/list')) return resolvedList(fields)
      if (call.path.includes('/field-settings/values/tbluser')) {
        if (opts.holdAnswers) await opts.holdAnswers
        const asked = (call.query.get('ids') ?? '').split(',').filter(Boolean)
        const values: Record<string, Record<string, string | null>> = {}
        for (const id of asked) values[id] = opts.answers?.[id] ?? {}
        return { success: true, message: 'ok', data: { fields: fields.map((f) => ({ id: f.id, key: f.key, label: f.label, type: f.type })), values } }
      }
      if (call.method === 'PATCH' && /\/employees-management\/\d+\/status/.test(call.path)) return { status: 1, message: 'Status updated.' }
      return undefined
    },
  })
  active = screen
  const { k } = screen

  // The download: the file the screen builds is captured, not saved. The page's own width is what decides how many custom columns fit.
  const downloads: Array<{ blob: Blob; name: string }> = []
  const realCreate = URL.createObjectURL
  const realRevoke = URL.revokeObjectURL
  const realWidth = Object.getOwnPropertyDescriptor(k.w, 'innerWidth')
  Object.defineProperty(k.w, 'innerWidth', { value: opts.width ?? 1440, configurable: true, writable: true })
  URL.createObjectURL = ((blob: Blob) => { downloads.push({ blob, name: '' }); return 'blob:test' }) as typeof URL.createObjectURL
  URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL
  restoreGlobals = () => {
    URL.createObjectURL = realCreate
    URL.revokeObjectURL = realRevoke
    if (realWidth) Object.defineProperty(k.w, 'innerWidth', realWidth)
  }

  const { EmployeeDirectory } = await import('../../components/domain/organization/employee-directory')
  await screen.mount(k.h(EmployeeDirectory, null), 120)

  const listCalls = () => screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/employees-management'))
  const button = (name: string) => k.all('button').find((candidate) => textOf(candidate) === name || candidate.getAttribute('aria-label') === name) as HTMLButtonElement | undefined
  const press = async (name: string) => {
    const found = button(name)
    assert.ok(found, `the button "${name}" is drawn`)
    await k.click(found)
    await settle(k, 10)
  }
  const fileText = async (index = 0) => {
    const found = downloads[index]
    assert.ok(found, 'a file was made')
    return found.blob.text()
  }

  return { ...screen, listCalls, button, press, downloads, fileText }
}

describe('the Employee Directory: Deactivate on a list that is being searched', () => {
  it('keeps the search when a person is deactivated: the list is read again with what is typed in the box, not with the first render’s empty filters', async () => {
    const s = await openDirectory()
    const { k } = s

    assert.equal(s.listCalls().length >= 1, true, 'the list was read')
    assert.ok(textOf(k.one('table, [role="table"]') ?? k.w.document.body).includes('Anil Shah'))
    assert.ok(textOf(k.w.document.body).includes('Bina Rao'))

    const box = k.one('input[placeholder="Search..."]') as HTMLInputElement
    assert.ok(box, 'the search box is drawn')
    await typeInto(k, box, 'Anil')
    await k.tick(500)
    await settle(k, 6)
    assert.equal(s.listCalls().at(-1)?.query.get('q'), 'Anil', 'the list was narrowed by what was typed')
    assert.equal(textOf(k.w.document.body).includes('Bina Rao'), false, 'only Anil is listed')

    const before = s.listCalls().length

    const trigger = k.all('tbody button, [role="row"] button').find((candidate) => candidate.querySelector('svg') && !textOf(candidate)) as HTMLElement | undefined
    assert.ok(trigger, 'the row’s action menu is drawn')
    await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
    await settle(k, 6)
    const item = k.all('[role="menuitem"]').find((candidate) => textOf(candidate) === 'Deactivate')
    assert.ok(item, 'Deactivate is offered')
    await k.click(item)
    await settle(k, 8)
    const confirm = k.all('[role="alertdialog"] button').find((candidate) => textOf(candidate) === 'Deactivate')
    assert.ok(confirm, 'the question is asked first')
    assert.equal(s.calls.filter((call) => call.method === 'PATCH').length, 0, 'nothing is written before the answer')
    await k.click(confirm)
    await k.tick(100)
    await settle(k, 10)

    const patch = s.calls.filter((call) => call.method === 'PATCH')
    assert.equal(patch.length, 1, 'the person was deactivated')
    assert.ok(s.listCalls().length > before, 'and the list was read again')
    assert.equal(s.listCalls().at(-1)?.query.get('q'), 'Anil', 'with the search still in it')
    assert.equal(textOf(k.w.document.body).includes('Bina Rao'), false, 'so the list is still only Anil')
  })
})

describe('the Employee Directory: the file Export makes', () => {
  it('holds the answers of every custom field, and makes text that starts like a formula safe to open in Excel', async () => {
    const s = await openDirectory({
      people: [row(7, 'Anil', 'Shah'), row(8, '=cmd|\' /C calc\'!A0', 'Evil')],
      fields: [EMERGENCY],
      answers: { '7': { '21': '+91 98200 11111' }, '8': { '21': '=HYPERLINK("http://example.test/steal","click")' } },
    })

    await s.press('Export')
    assert.equal(s.downloads.length, 1, 'one file was made')

    const lines = (await s.fileText()).split('\r\n')
    assert.equal(lines[0], '"Employee No","Name","Email","Mobile","Center","Department","Job Role","Status","Joined","Emergency contact number"')
    assert.ok(lines[1].endsWith(',"\'+91 98200 11111"'), lines[1])
    assert.ok(lines[2].includes('"\'=cmd|\' /C calc\'!A0 Evil"'), lines[2])
    assert.ok(lines[2].endsWith(',"\'=HYPERLINK(""http://example.test/steal"",""click"")"'), lines[2])
    assert.equal(lines.length, 3)
  })
})

describe('the Employee Directory: custom-field sorting', () => {
  it('asks the server to sort by a custom number when its column header is clicked, then reverses it', async () => {
    const s = await openDirectory({
      fields: [{ ...EMERGENCY, id: 31, key: 'years_abroad', label: 'Years abroad', type: 'number' }],
    })

    const header = s.k.all('th button').find((candidate) => textOf(candidate).includes('Years abroad')) as HTMLButtonElement | undefined
    assert.ok(header, 'a custom field header is a sortable button')

    await s.k.click(header)
    await settle(s.k, 10)
    assert.equal(s.listCalls().at(-1)?.query.get('cf_sort'), '31:asc', 'the first click asks for ascending order')

    const currentHeader = s.k.all('th button').find((candidate) => textOf(candidate).includes('Years abroad')) as HTMLButtonElement | undefined
    assert.ok(currentHeader)
    await s.k.click(currentHeader)
    await settle(s.k, 10)
    assert.equal(s.listCalls().at(-1)?.query.get('cf_sort'), '31:desc', 'the second click asks for descending order')
  })
})
