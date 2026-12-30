import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf } from '../fields/dom-helpers'

/**
 * The Grade in the Employee Directory (S1, 30 Dec 2026), on the real screen: a Grade filter, a Grade column and a download column for HR and administrators when the organisation has a grade
 * ladder; nothing of the kind otherwise. The real screen, hooks and service; the network is a small server that answers as the real one does (it narrows the list by `grade` the way the
 * back end does, so what is proved is what the screen asks for and shows).
 */

const row = (id: number, first: string, last: string, over: Record<string, unknown> = {}) => ({
  id, first_name: first, middle_name: null, last_name: last, full_name: `${first} ${last}`, email: `${first.toLowerCase()}@example.test`, mobile: '9876543210', image: null, image_url: null,
  employee_no: `E-${id}`, employee_id: null, department_id: 1, allocated_standards: null, jobtitle_id: null, user_profile_id: 3, status: 1, joined_date: '2026-04-01', city: null, state: null,
  supervisor_opt: null, reporting_manager_id: null, shift_id: null, shift_name: null, location_id: null, location_name: 'Surat', profile_name: 'HR Manager', department_name: 'Science',
  jobrole: 'Teacher', jobrole_id: null, ...over,
})

const LADDER = [
  { code: 'g1', grade: 'G1', designation: 'Trainee' },
  { code: 'g2', grade: 'G2', designation: 'Executive' },
  { code: 'g3', grade: 'G3', designation: null },
]

const referenceWith = (grades?: typeof LADDER) => ({
  status: 1,
  data: { shifts: [], departments: [], job_roles: [], user_profiles: [], levels_of_responsibility: [], managers: [], next_employee_no: 'E-9', default_schedule: [], locations: [], ...(grades ? { grades } : {}) },
})

let active: { restore: () => void } | null = null
let restoreGlobals: (() => void) | null = null

afterEach(async () => {
  active?.restore()
  active = null
  restoreGlobals?.()
  restoreGlobals = null
  await disposeAll()
})

async function openDirectory(opts: { grades?: typeof LADDER; handedGrades?: boolean; olderServer?: boolean } = {}) {
  const handed = opts.handedGrades ?? true
  // the list's own answer says it can do grades (`meta.grade_filter`) only when the server is new enough, the viewer is HR and there is a ladder
  const saysGrade = handed && !opts.olderServer && (opts.grades?.length ?? 0) > 0
  // HR sees the grade of everybody on the rows; anybody else's rows carry no grade key at all
  const people = [
    row(7, 'Anil', 'Shah', handed ? { grade_code: 'g2', grade: 'G2' } : {}),
    row(8, 'Bina', 'Rao', handed ? { grade_code: null, grade: null } : {}),
    row(9, 'Chirag', 'Dave', handed ? { grade_code: 'g1', grade: 'G1' } : {}),
  ]

  const screen = await screenKit({
    pathname: '/module/organizational-management/user-management/employee-directory',
    respond: async (call: Call) => {
      if (call.method === 'GET' && call.path.endsWith('/employees-management')) {
        const asked = call.query.get('grade')
        const found = asked === null ? people : asked === '_none' ? people.filter((p) => !('grade_code' in p) || p.grade_code === null) : people.filter((p) => 'grade_code' in p && p.grade_code === asked)
        return { status: 1, message: 'ok', data: found, meta: { total: found.length, empty_is_expected: false, empty_reason: null, ...(saysGrade ? { grade_filter: true } : {}) } }
      }
      if (call.path.endsWith('/employees-management/reference-data')) return referenceWith(handed ? opts.grades : undefined)
      if (call.path.endsWith('/field-settings/resolve/tbluser/list')) return { success: true, message: 'ok', data: { entity: 'tbluser', surface: 'list', can_manage: false, can_view_all: true, fields: [] } }
      return undefined
    },
  })
  active = screen
  const { k } = screen

  const downloads: Blob[] = []
  const realCreate = URL.createObjectURL
  const realRevoke = URL.revokeObjectURL
  Object.defineProperty(k.w, 'innerWidth', { value: 1440, configurable: true, writable: true })
  URL.createObjectURL = ((blob: Blob) => { downloads.push(blob); return 'blob:test' }) as typeof URL.createObjectURL
  URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL
  restoreGlobals = () => {
    URL.createObjectURL = realCreate
    URL.revokeObjectURL = realRevoke
  }

  const { EmployeeDirectory } = await import('../../components/domain/organization/employee-directory')
  await screen.mount(k.h(EmployeeDirectory, null), 120)

  const listCalls = () => screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/employees-management'))
  const page = () => textOf(k.w.document.body)
  const gradeTrigger = () => k.all('label').find((label) => textOf(label) === 'Grade')?.parentElement?.querySelector('button[role="combobox"]') as HTMLButtonElement | null | undefined
  const headers = () => k.all('th').map((th) => textOf(th))
  const choose = async (label: string) => {
    const trigger = gradeTrigger()
    assert.ok(trigger, 'the Grade filter is drawn')
    await k.click(trigger)
    await settle(k, 6)
    const option = k.all('[role="option"]').find((candidate) => textOf(candidate) === label)
    assert.ok(option, `"${label}" is offered`)
    await k.act(async () => { option.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 12)
  }
  const rowOf = (name: string) => k.all('tr').find((candidate) => (candidate.textContent ?? '').includes(name))

  return { ...screen, listCalls, page, gradeTrigger, headers, choose, rowOf, downloads }
}

describe('the Grade filter', () => {
  it('is drawn for HR when the organisation has a ladder, and offers "No grade" and every step the way the grade box says it', async () => {
    const s = await openDirectory({ grades: LADDER })
    const trigger = s.gradeTrigger()
    assert.ok(trigger, 'the Grade filter is drawn')
    assert.equal(textOf(trigger), 'All')

    await s.k.click(trigger)
    await settle(s.k, 6)
    assert.deepEqual(s.k.all('[role="option"]').map((option) => textOf(option)), ['All', 'No grade', 'G1 · Trainee', 'G2 · Executive', 'G3'])
  })

  it('asks the list for exactly what it always asked when no grade is chosen', async () => {
    const s = await openDirectory({ grades: LADDER })

    assert.equal(s.listCalls().at(-1)?.query.has('grade'), false)
    assert.ok(s.page().includes('Anil Shah') && s.page().includes('Bina Rao') && s.page().includes('Chirag Dave'))
  })

  it('narrows the list by the code of the step that is chosen, and by `_none` for "No grade"', async () => {
    const s = await openDirectory({ grades: LADDER })

    await s.choose('G2 · Executive')
    assert.equal(s.listCalls().at(-1)?.query.get('grade'), 'g2')
    assert.ok(s.page().includes('Anil Shah'))
    assert.equal(s.page().includes('Bina Rao') || s.page().includes('Chirag Dave'), false, 'only the people who hold G2')

    await s.choose('No grade')
    assert.equal(s.listCalls().at(-1)?.query.get('grade'), '_none')
    assert.ok(s.page().includes('Bina Rao'))
    assert.equal(s.page().includes('Anil Shah'), false)
  })

  it('counts as a filter: the count says "matching", and Reset clears it', async () => {
    const s = await openDirectory({ grades: LADDER })
    await s.choose('G1 · Trainee')

    assert.match(s.page(), /1 matching member/)

    const reset = s.k.all('button').find((candidate) => textOf(candidate) === 'Reset')
    assert.ok(reset, 'Reset is offered once a grade is chosen')
    await s.k.click(reset)
    await settle(s.k, 12)

    assert.equal(s.listCalls().at(-1)?.query.has('grade'), false)
    assert.equal(textOf(s.gradeTrigger()), 'All')
    assert.match(s.page(), /3 total members/)
  })

  it('is not drawn on a server that does not say its list can do grades, even when the reference data holds a ladder: a filter that does nothing and a column of dashes would be worse than none', async () => {
    const s = await openDirectory({ grades: LADDER, olderServer: true })

    assert.equal(s.gradeTrigger() ?? null, null)
    assert.equal(s.headers().includes('Grade'), false)
    assert.ok(s.page().includes('Anil Shah'), 'the list itself is drawn as it always was')
  })

  it('is not drawn at all when the organisation has no ladder, or the viewer is not handed it', async () => {
    const none = await openDirectory({ grades: [] })
    assert.equal(none.gradeTrigger() ?? null, null)
    assert.equal(none.headers().includes('Grade'), false)
    await disposeAll()

    const absent = await openDirectory({ handedGrades: false })
    assert.equal(absent.gradeTrigger() ?? null, null, 'a plain employee, or an older server, gets no Grade filter')
    assert.equal(absent.headers().includes('Grade'), false)
  })
})

describe('the Grade column', () => {
  it('is drawn after Job Role with the words of each person\'s step, and a dash for a person with none', async () => {
    const s = await openDirectory({ grades: LADDER })
    const headers = s.headers()

    assert.ok(headers.includes('Grade'))
    assert.equal(headers.indexOf('Grade'), headers.indexOf('Job Role') + 1, 'right after Job Role')
    assert.match(textOf(s.rowOf('Anil Shah')), /Teacher\s*G2/)
    assert.match(textOf(s.rowOf('Chirag Dave')), /Teacher\s*G1/)
    assert.match(textOf(s.rowOf('Bina Rao')), /Teacher\s*—/)
  })

  it('is in the download, in the same place, and only then', async () => {
    const s = await openDirectory({ grades: LADDER })
    const exportButton = s.k.all('button').find((candidate) => textOf(candidate) === 'Export')
    assert.ok(exportButton, 'the Export button is drawn')
    await s.k.click(exportButton)
    await settle(s.k, 10)

    assert.equal(s.downloads.length, 1)
    const lines = (await s.downloads[0].text()).split('\r\n')
    assert.equal(lines[0], '"Employee No","Name","Email","Mobile","Center","Department","Job Role","Grade","Status","Joined"')
    assert.ok(lines.some((line) => line.includes('"Anil Shah"') && line.includes('"Teacher","G2","Active"')))
    assert.ok(lines.some((line) => line.includes('"Bina Rao"') && line.includes('"Teacher","","Active"')))
  })

  it('is not in the download when the screen has no Grade column', async () => {
    const s = await openDirectory({ handedGrades: false })
    const exportButton = s.k.all('button').find((candidate) => textOf(candidate) === 'Export')
    assert.ok(exportButton)
    await s.k.click(exportButton)
    await settle(s.k, 10)

    const lines = (await s.downloads[0].text()).split('\r\n')
    assert.equal(lines[0], '"Employee No","Name","Email","Mobile","Center","Department","Job Role","Status","Joined"')
  })
})
