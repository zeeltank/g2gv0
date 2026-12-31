import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'

/**
 * The Employee Directory and each person's weekly off, on the real screen: a "Weekly off" column after "Job Role" that takes the room of one custom column (so the table is no wider than it was),
 * "Sat, Sun" for a person with a schedule, "Sun" with a small muted "default" and a tooltip for a person whose Sunday is counted because no schedule is set, a dash for a person the server could not
 * say it for, and one muted line on a person's card in the grid view. The real screen, hooks and service; the network is a small server that answers as the real one does.
 */

const row = (id: number, first: string, last: string, over: Record<string, unknown> = {}) => ({
  id, first_name: first, middle_name: null, last_name: last, full_name: `${first} ${last}`, email: `${first.toLowerCase()}@example.test`, mobile: '9876543210', image: null, image_url: null,
  employee_no: `E-${id}`, employee_id: null, department_id: 1, allocated_standards: null, jobtitle_id: null, user_profile_id: 3, status: 1, joined_date: '2026-04-01', city: null, state: null,
  supervisor_opt: null, reporting_manager_id: null, shift_id: null, shift_name: null, location_id: null, location_name: 'Surat', profile_name: 'HR Manager', department_name: 'Science',
  jobrole: 'Teacher', jobrole_id: null, ...over,
})

const PEOPLE: Array<Record<string, unknown>> = [
  row(7, 'Anil', 'Shah', { weekly_off: ['Sat', 'Sun'], weekly_off_is_default: false }),
  row(8, 'Bina', 'Rao', { weekly_off: ['Sun'], weekly_off_is_default: true }),
  row(9, 'Chirag', 'Dave', { weekly_off: null, weekly_off_is_default: false }),
  row(10, 'Esha', 'Nair', { weekly_off: [], weekly_off_is_default: false }),
]

const DEFAULT_TITLE = 'No schedule is set for this person, so Sunday is counted, the way payroll counts it.'

const REFERENCE = { status: 1, data: { shifts: [], departments: [], job_roles: [], user_profiles: [], levels_of_responsibility: [], managers: [], next_employee_no: 'E-9', default_schedule: [], locations: [] } }

const field = (id: number, label: string): ResolvedField => ({
  id, key: `custom_${id}`, label, type: 'text', required: false, editable: true, masked: false,
  help_text: null, section: 'personal', options: [], number_min: null, number_max: null, preset: null, reason: 'Yours: made by this organisation.',
})

const THREE_FIELDS = [field(21, 'Field one'), field(22, 'Field two'), field(23, 'Field three')]

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

interface Open {
  width?: number
  fields?: ResolvedField[]
  /** An older server: its rows carry neither member. */
  olderServer?: boolean
}

async function openDirectory(opts: Open = {}) {
  const fields = opts.fields ?? []
  const people = opts.olderServer ? PEOPLE.map(({ weekly_off: _off, weekly_off_is_default: _default, ...rest }) => rest) : PEOPLE

  const screen = await screenKit({
    pathname: '/module/organizational-management/user-management/employee-directory',
    respond: async (call: Call) => {
      if (call.method === 'GET' && call.path.endsWith('/employees-management')) return { status: 1, message: 'ok', data: people, meta: { total: people.length, empty_is_expected: false, empty_reason: null } }
      if (call.path.endsWith('/employees-management/reference-data')) return REFERENCE
      if (call.path.endsWith('/field-settings/resolve/tbluser/list')) return { success: true, message: 'ok', data: { entity: 'tbluser', surface: 'list', can_manage: false, can_view_all: true, fields } }
      if (call.path.includes('/field-settings/values/tbluser')) {
        const asked = (call.query.get('ids') ?? '').split(',').filter(Boolean)
        const values: Record<string, Record<string, string | null>> = {}
        for (const id of asked) values[id] = {}

        return { success: true, message: 'ok', data: { fields: fields.map((f) => ({ id: f.id, key: f.key, label: f.label, type: f.type })), values } }
      }
      return undefined
    },
  })
  active = screen
  const { k } = screen
  Object.defineProperty(k.w, 'innerWidth', { value: opts.width ?? 1440, configurable: true, writable: true })
  // The chosen view is kept in the tab: every test starts on the list.
  k.w.localStorage.removeItem('employee-directory-view')

  const { EmployeeDirectory } = await import('../../components/domain/organization/employee-directory')
  await screen.mount(k.h(EmployeeDirectory, null), 120)

  const headers = () => k.all('th').map((th) => textOf(th)).filter((text) => text !== '')
  const rowOf = (name: string) => k.all('tr').find((candidate) => (candidate.textContent ?? '').includes(name))
  /** The cell of the Weekly off column in a person's row: the column's own place among the headers, the select column included. */
  const cellOf = (name: string) => rowOf(name)?.querySelectorAll('td')[k.all('th').findIndex((th) => textOf(th) === 'Weekly off')]
  const page = () => textOf(k.w.document.body)
  const showGrid = async () => {
    const button = k.one('button[aria-label="Grid view"]')
    assert.ok(button, 'the grid button is drawn')
    await k.click(button)
    await settle(k, 8)
  }
  const cardOf = (name: string) => k.all('div.cursor-pointer').find((card) => (card.textContent ?? '').includes(name) && card.querySelector('input[type="checkbox"]'))

  return { ...screen, headers, rowOf, cellOf, page, showGrid, cardOf }
}

describe('the "Weekly off" column', () => {
  // With a grade ladder (HR and administrators) the Grade column keeps the place it has, right after Job Role, and this column follows it; here there is none.
  it('is drawn right after Job Role, and nothing else about the table has a new place', async () => {
    const s = await openDirectory()
    const headers = s.headers()

    assert.deepEqual(headers, ['Employee', 'Center', 'Department', 'Job Role', 'Weekly off', 'Status', 'Action'])
    assert.equal(headers.indexOf('Weekly off'), headers.indexOf('Job Role') + 1, 'right after Job Role')
  })

  it('says the days of a person with a schedule, muted, as the server named them', async () => {
    const s = await openDirectory()

    assert.match(textOf(s.rowOf('Anil Shah')), /Teacher\s*Sat, Sun/)
    const cell = s.cellOf('Anil Shah')
    assert.ok(cell, 'the cell is there')
    assert.equal(textOf(cell), 'Sat, Sun')
    assert.match(cell.querySelector('span')!.className, /text-muted-foreground/)
    assert.equal(cell.querySelector('span')!.getAttribute('title'), null, 'a person with a schedule has no tooltip')
    assert.equal(cell.querySelectorAll('span span').length, 0, 'and no "default"')
  })

  it('says "Sun" and a small muted "default" for a person whose Sunday is counted because no schedule is set, with the reason as a tooltip', async () => {
    const s = await openDirectory()
    const cell = s.cellOf('Bina Rao')

    assert.ok(cell)
    assert.equal(textOf(cell), 'Sun default')
    assert.match(textOf(s.rowOf('Bina Rao')), /Teacher\s*Sun default/)
    const small = cell.querySelector('span span')
    assert.ok(small, 'the small word')
    assert.equal(textOf(small), 'default')
    assert.match(small.className, /(^|\s)text-xs(\s|$)/, 'small')
    assert.match(small.className, /text-muted-foreground/, 'and muted')
    assert.equal(cell.querySelector('span')!.getAttribute('title'), DEFAULT_TITLE)
  })

  it('has the tooltip on the person who is counted by default and on nobody else', async () => {
    const s = await openDirectory()
    const titled = s.k.all('td [title]').map((element) => element.getAttribute('title')).filter((title) => title === DEFAULT_TITLE)

    assert.equal(titled.length, 1)
  })

  it('says a dash for a person the server could not say it for, and "None" for a person whose schedule has no day off', async () => {
    const s = await openDirectory()

    assert.match(textOf(s.rowOf('Chirag Dave')), /Teacher\s*—/)
    assert.match(textOf(s.rowOf('Esha Nair')), /Teacher\s*None/)
    assert.equal(textOf(s.cellOf('Chirag Dave')), '—')
    assert.equal(textOf(s.cellOf('Esha Nair')), 'None')
  })

  it('shows a dash for everybody, and never "default", when the server is older and sends neither member', async () => {
    const s = await openDirectory({ olderServer: true })

    for (const name of ['Anil Shah', 'Bina Rao', 'Chirag Dave', 'Esha Nair']) assert.match(textOf(s.rowOf(name)), /Teacher\s*—/, name)
    assert.doesNotMatch(s.page(), /\bdefault\b/)
    assert.equal(s.k.all('td [title]').filter((element) => element.getAttribute('title') === DEFAULT_TITLE).length, 0, 'and no tooltip about a default')
    assert.ok(s.page().includes('Anil Shah'), 'the list itself is drawn as it always was')
  })
})

describe('the room the column takes', () => {
  const custom = (headers: string[]) => headers.filter((header) => header.startsWith('Field '))

  it('is the room of one custom column at every width where one is shown: the table is no wider than it was', async () => {
    for (const [width, fit] of [[1600, 3], [1440, 2], [1280, 2], [1100, 1]] as const) {
      const plain = await openDirectory({ width })
      const without = plain.headers().length
      await disposeAll()
      active?.restore()

      const s = await openDirectory({ width, fields: THREE_FIELDS })
      const headers = s.headers()

      assert.equal(custom(headers).length, fit - 1, `${width} px: one fewer custom column than fit before`)
      // Before this column existed the table had `without - 1` columns of its own plus `fit` custom ones.
      assert.equal(headers.length, without - 1 + fit, `${width} px: as many columns as before`)
      assert.equal(headers.indexOf('Weekly off'), headers.indexOf('Job Role') + 1, `${width} px: Weekly off is after Job Role`)
      assert.deepEqual(headers.slice(-2), ['Status', 'Action'], `${width} px: Status and Action are where they were`)
      await disposeAll()
      active?.restore()
    }
  })

  it('leaves the first custom columns in the order the organisation set, and drops the last ones', async () => {
    const s = await openDirectory({ width: 1600, fields: THREE_FIELDS })

    assert.deepEqual(custom(s.headers()).map((header) => header.replace(/\s*[↕↑↓]$/, '')), ['Field one', 'Field two'])
  })

  it('shows no custom column at all where none fit, and still has the column', async () => {
    const s = await openDirectory({ width: 1000, fields: THREE_FIELDS })

    assert.equal(custom(s.headers()).length, 0)
    assert.ok(s.headers().includes('Weekly off'))
  })

  it('asks for the answers of the custom columns that are shown, and of no other', async () => {
    const wide = await openDirectory({ width: 1600, fields: THREE_FIELDS })
    const askedWide = wide.calls.filter((call) => call.path.includes('/field-settings/values/tbluser'))
    assert.ok(askedWide.length > 0, 'the answers are read')
    for (const call of askedWide) assert.equal(call.query.get('fields'), '21,22', 'the first two, in the order set')
    await disposeAll()
    active?.restore()

    const s = await openDirectory({ width: 1440, fields: THREE_FIELDS })
    const asked = s.calls.filter((call) => call.path.includes('/field-settings/values/tbluser'))
    assert.ok(asked.length > 0, 'the answers are read')
    for (const call of asked) assert.equal(call.query.get('fields'), '21', 'the first one')
  })
})

describe('the grid view', () => {
  it('has one muted line on each card: "Weekly off: Sat, Sun"', async () => {
    const s = await openDirectory()
    await s.showGrid()
    const card = s.cardOf('Anil Shah')

    assert.ok(card, 'the card is drawn')
    const line = Array.from(card.querySelectorAll('p')).find((paragraph) => textOf(paragraph).startsWith('Weekly off'))
    assert.ok(line, 'the line')
    assert.equal(textOf(line), 'Weekly off: Sat, Sun')
    assert.match(line.className, /text-muted-foreground/)
    assert.match(line.className, /truncate/, 'one line, however long the days')
  })

  it('says "(default)" after the day of a person whose Sunday is counted because no schedule is set, with the reason as a tooltip', async () => {
    const s = await openDirectory()
    await s.showGrid()
    const line = Array.from(s.cardOf('Bina Rao')!.querySelectorAll('p')).find((paragraph) => textOf(paragraph).startsWith('Weekly off'))

    assert.equal(textOf(line), 'Weekly off: Sun (default)')
    assert.equal(line!.getAttribute('title'), DEFAULT_TITLE)
  })

  it('says a dash for a person the server could not say it for, and "None" for a person with no day off', async () => {
    const s = await openDirectory()
    await s.showGrid()
    const lineOf = (name: string) => textOf(Array.from(s.cardOf(name)!.querySelectorAll('p')).find((paragraph) => textOf(paragraph).startsWith('Weekly off')))

    assert.equal(lineOf('Chirag Dave'), 'Weekly off: —')
    assert.equal(lineOf('Esha Nair'), 'Weekly off: None')
  })

  it('has exactly one such line on each card', async () => {
    const s = await openDirectory()
    await s.showGrid()

    for (const name of ['Anil Shah', 'Bina Rao', 'Chirag Dave', 'Esha Nair']) {
      const lines = Array.from(s.cardOf(name)!.querySelectorAll('p')).filter((paragraph) => textOf(paragraph).startsWith('Weekly off'))
      assert.equal(lines.length, 1, name)
    }
  })
})

describe('the words', () => {
  it('say nothing of a person but "this person", use no system word, and write no machine date, in the list or in the grid', async () => {
    const s = await openDirectory()
    const inList = s.k.all('tbody').map((body) => textOf(body)).join(' ')
    await s.showGrid()
    const inGrid = s.k.all('div.cursor-pointer').map((card) => textOf(card)).join(' ')
    const weekly = `${s.k.all('td [title]').map((element) => element.getAttribute('title')).join(' ')} ${inList} ${inGrid}`

    assert.doesNotMatch(weekly.replace(/Anil Shah|Bina Rao|Chirag Dave|Esha Nair|\S+@example\.test|E-\d+|2026-04-01/g, ''), /\b(he|she|his|hers?|him)\b/i)
    assert.ok(inGrid.includes('Weekly off: Sat, Sun'))
  })
})
