import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'

/**
 * The Employee Directory's two tabs, on the real screen: "Employees" and "Ex-employees" with their numbers, the tab kept in the address, Deactivate and Restore access asked first and written
 * through the status endpoint, the Ex-employees list and its record banner, the four states, and an older server that sends none of the new members. The real screen, hooks and service; the
 * network is a small server that answers as the real one does (it moves a person between the two lists when the status is written, and refuses when asked to).
 */

const PATH = '/module/organizational-management/user-management/employee-directory'

interface Person {
  id: number
  first: string
  last: string
  status: 0 | 1
  is_former: boolean
  last_working_day: string | null
  former_reason?: 'left' | 'inactive'
  access?: 'login_off' | 'payslips_only'
  access_until?: string | null
  exit_type?: string | null
  exit_case_id?: number | null
}

const person = (id: number, first: string, last: string, over: Partial<Person> = {}): Person => ({ id, first, last, status: 1, is_former: false, last_working_day: null, ...over })

const template = (): Person[] => [
  person(7, 'Anil', 'Shah'),
  person(9, 'Chirag', 'Dave'),
  person(10, 'Esha', 'Nair'),
  person(8, 'Bina', 'Rao', { status: 0, is_former: true, last_working_day: '2026-08-30', former_reason: 'left', access: 'login_off', exit_type: 'voluntary', exit_case_id: 31 }),
  person(11, 'Farid', 'Khan', { status: 0, is_former: true, last_working_day: null, former_reason: 'inactive', access: 'login_off', exit_type: null, exit_case_id: null }),
  person(12, 'Gita', 'Iyer', { status: 1, is_former: true, last_working_day: '2026-12-18', former_reason: 'left', access: 'payslips_only', access_until: '2027-01-30', exit_type: 'involuntary', exit_case_id: 44 }),
]

const rowOf = (p: Person, older: boolean) => ({
  id: p.id, first_name: p.first, middle_name: null, last_name: p.last, full_name: `${p.first} ${p.last}`, email: `${p.first.toLowerCase()}@example.test`, mobile: '9876543210', image: null, image_url: null,
  employee_no: `E-${p.id}`, employee_id: null, department_id: 1, allocated_standards: null, jobtitle_id: null, user_profile_id: 3, status: p.status, joined_date: '2026-04-01', city: null, state: null,
  supervisor_opt: null, reporting_manager_id: null, shift_id: null, shift_name: null, location_id: null, location_name: 'Surat', profile_name: 'HR Manager', department_name: 'Science',
  jobrole: 'Teacher', jobrole_id: 5, weekly_off: ['Sun'], weekly_off_is_default: false,
  ...(older ? {} : { is_former: p.is_former, last_working_day: p.last_working_day, ...(p.is_former ? { former_reason: p.former_reason, access: p.access, access_until: p.access_until ?? null, exit_type: p.exit_type ?? null, exit_case_id: p.exit_case_id ?? null } : {}) }),
})

const REFERENCE = { status: 1, data: { shifts: [], departments: [], job_roles: [], user_profiles: [], levels_of_responsibility: [], managers: [], next_employee_no: 'E-9', default_schedule: [], locations: [] } }

const LEGACY = {
  status: 1, message: 'ok', data: { monday: 1, tuesday: 1, wednesday: 1, thursday: 1, friday: 1, saturday: 0, sunday: 0, shift_name: 'General' },
  departments: [{ id: 1, name: 'Science' }], jobroleList: [{ id: 5, jobrole: 'Teacher', department_id: 1 }], user_profiles: [{ id: 3, name: 'HR Manager' }], employees: [],
}

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

interface Open {
  /** The address's search part, as a refresh or a shared link would have it. */
  search?: string
  width?: number
  /** An older server: no `meta.counts`, and rows without any of the new members. */
  older?: boolean
  people?: Person[]
  /** The first read of the list waits for this. */
  holdFirstRead?: Promise<void>
  /** Every read of the list after a status was written waits for this: what the screen shows meanwhile is what it worked out itself. */
  holdReadsAfterWrite?: Promise<void>
  /** The status endpoint refuses, with this sentence (HTTP 422, or 200 with `status: 0`). */
  refuse?: { message: string; http: 422 | 200 }
  /** The list cannot be read: the server's sentence and HTTP code. */
  listFails?: { message: string; http: number }
}

async function openDirectory(opts: Open = {}) {
  const people = opts.people ?? template()
  const older = opts.older === true
  let reads = 0
  let wrote = false

  const screen = await screenKit({
    search: opts.search ?? '',
    pathname: PATH,
    respond: async (call: Call) => {
      if (call.method === 'GET' && call.path.endsWith('/employees-management')) {
        reads += 1
        if (reads === 1 && opts.holdFirstRead) await opts.holdFirstRead
        if (wrote && opts.holdReadsAfterWrite) await opts.holdReadsAfterWrite
        if (opts.listFails) return { status: 0, message: opts.listFails.message, __status: opts.listFails.http }
        const former = call.query.get('former')
        const q = (call.query.get('q') ?? '').toLowerCase()
        const found = people
          .filter((p) => (former === 'only' ? p.is_former : former === 'show' ? true : !p.is_former))
          .filter((p) => !q || `${p.first} ${p.last}`.toLowerCase().includes(q))
        const counts = { current: people.filter((p) => !p.is_former).length, former: people.filter((p) => p.is_former).length }

        return { status: 1, message: 'ok', data: found.map((p) => rowOf(p, older)), meta: { total: found.length, empty_is_expected: false, empty_reason: null, ...(older ? {} : { counts }) } }
      }
      if (call.method === 'PATCH' && /\/employees-management\/\d+\/status/.test(call.path)) {
        if (opts.refuse) return opts.refuse.http === 422 ? { status: 0, message: opts.refuse.message, __status: 422 } : { status: 0, message: opts.refuse.message }
        const id = Number(/\/employees-management\/(\d+)\/status/.exec(call.path)![1])
        const target = people.find((p) => p.id === id)!
        const next = (call.body as { status: number }).status
        wrote = true
        if (next === 0) Object.assign(target, { status: 0, is_former: true, former_reason: 'inactive', access: 'login_off', exit_type: null, exit_case_id: null })
        else Object.assign(target, { status: 1, is_former: false, last_working_day: null, former_reason: undefined, access: undefined })

        return { status: 1, message: next === 0 ? 'Deactivated.' : 'Access restored. The leaving date that had passed was cleared.' }
      }
      if (call.path.endsWith('/employees-management/reference-data')) return REFERENCE
      if (call.path.endsWith('/field-settings/resolve/tbluser/list')) return { success: true, message: 'ok', data: { entity: 'tbluser', surface: 'list', can_manage: false, can_view_all: true, fields: [] } }
      const detail = /\/employees-management\/(\d+)$/.exec(call.path)
      if (detail && call.method === 'GET') {
        const found = people.find((p) => p.id === Number(detail[1]))
        return found ? { status: 1, message: 'ok', data: rowOf(found, older) } : undefined
      }
      if (/\/user\/add_user\/\d+\/edit$/.test(call.path)) return LEGACY
      if (/\/employee-record\/\d+\/history$/.test(call.path)) return { status: 1, message: 'ok', data: { items: [], next_cursor: null, recorded_since: {} } }
      return undefined
    },
  })
  active = screen
  const { k } = screen
  Object.defineProperty(k.w, 'innerWidth', { value: opts.width ?? 1440, configurable: true, writable: true })
  // The chosen view is kept in the tab: every test starts on the list.
  k.w.localStorage.removeItem('employee-directory-view')
  let confirmAsked = 0
  k.w.confirm = (() => { confirmAsked += 1; return true }) as typeof k.w.confirm

  const { EmployeeDirectory } = await import('../../components/domain/organization/employee-directory')
  await screen.mount(k.h(EmployeeDirectory, null), 120)
  await settle(k, 6)

  const page = () => textOf(k.w.document.body)
  const listCalls = () => screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/employees-management'))
  const patches = () => screen.calls.filter((call) => call.method === 'PATCH')
  const tabs = () => k.all('[role="tab"]')
  const tab = (label: string) => tabs().find((candidate) => (candidate.getAttribute('aria-label') ?? textOf(candidate)).startsWith(label))
  const headers = () => k.all('th').map((th) => textOf(th)).filter((text) => text !== '')
  const rowNamed = (name: string) => k.all('tr').find((candidate) => (candidate.textContent ?? '').includes(name))
  const button = (name: string) => k.all('button').find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined
  const openTab = async (label: string) => {
    const found = tab(label)
    assert.ok(found, `the tab "${label}" is drawn`)
    await k.click(found)
    await settle(k, 14)
  }
  const openMenu = async (name: string) => {
    const row = rowNamed(name)
    assert.ok(row, `${name} is in the list`)
    const trigger = row.querySelector('[data-row-actions]') as HTMLElement | null
    assert.ok(trigger, `${name} has a menu button`)
    await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
    await settle(k, 6)
  }
  const menuItems = () => k.all('[role="menuitem"]').map((item) => textOf(item))
  const chooseItem = async (label: string) => {
    const item = k.all('[role="menuitem"]').find((candidate) => textOf(candidate) === label)
    assert.ok(item, `"${label}" is in the menu`)
    await k.click(item)
    await settle(k, 8)
  }
  const dialog = () => k.one('[role="alertdialog"]')
  const press = async (name: string) => {
    const found = button(name)
    assert.ok(found, `the button "${name}" is drawn`)
    await k.click(found)
    await settle(k, 16)
  }

  return { ...screen, page, listCalls, patches, tabs, tab, headers, rowNamed, button, openTab, openMenu, menuItems, chooseItem, dialog, press, confirmAsked: () => confirmAsked, people }
}

type Directory = Awaited<ReturnType<typeof openDirectory>>

describe('the two tabs', () => {
  it('are a tab list named "People" with "Employees" and "Ex-employees", the first open, each with its number in a muted pill, and the old "Show" choice is gone', async () => {
    const s = await openDirectory()
    const list = s.k.one('[role="tablist"]')

    assert.ok(list, 'the tab list is drawn')
    assert.equal(list.getAttribute('aria-label'), 'People')
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('aria-label')), ['Employees 3', 'Ex-employees 3'])
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('aria-selected')), ['true', 'false'])
    assert.deepEqual(s.tabs().map((candidate) => [candidate.firstChild?.textContent, candidate.querySelector('span')?.textContent]), [['Employees', '3'], ['Ex-employees', '3']], 'the name, then its number')
    for (const candidate of s.tabs()) {
      const pill = candidate.querySelector('span')
      assert.ok(pill, 'the number is in its own piece')
      assert.match(pill.className, /rounded-full/)
      assert.match(pill.className, /bg-muted/)
      assert.match(pill.className, /text-muted-foreground/)
    }
    assert.ok(s.k.one('button[role="combobox"][aria-label="Show"]') === null, 'no "Show" choice beside the tabs')
    assert.doesNotMatch(s.page(), /Include former employees|Former employees only|Current employees/)
  })

  it('have one tab in the tab order, are linked to the one panel under them, and the panel is named after the open tab', async () => {
    const s = await openDirectory()
    const panel = s.k.one('[role="tabpanel"]')

    assert.ok(panel, 'the panel is drawn')
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('tabindex')), ['0', '-1'])
    for (const candidate of s.tabs()) assert.equal(candidate.getAttribute('aria-controls'), panel.id)
    assert.equal(panel.getAttribute('aria-labelledby'), s.tab('Employees')!.id)
    assert.ok(panel.contains(s.k.one('table')), 'the list is inside the panel')
    assert.equal(panel.contains(s.tab('Employees')!), false, 'the tabs are not inside it')

    await s.openTab('Ex-employees')
    assert.equal(s.k.one('[role="tabpanel"]')!.getAttribute('aria-labelledby'), s.tab('Ex-employees')!.id)
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('tabindex')), ['-1', '0'])
  })

  it('open the Ex-employees tab when it is pressed: the list is asked for with `former=only` and no `status`, and the address says `tab=ex`', async () => {
    const s = await openDirectory()
    await s.openTab('Ex-employees')

    const asked = s.listCalls().at(-1)!.query
    assert.equal(asked.get('former'), 'only')
    assert.equal(asked.has('status'), false)
    assert.equal(s.router.lastSearch(), 'tab=ex')
    assert.equal(s.tab('Ex-employees')!.getAttribute('aria-selected'), 'true')
    for (const name of ['Bina Rao', 'Farid Khan', 'Gita Iyer']) assert.ok(s.page().includes(name), name)
    for (const name of ['Anil Shah', 'Chirag Dave', 'Esha Nair']) assert.equal(s.page().includes(name), false, name)
  })

  it('go back to Employees: nothing extra is asked for, and the address loses the tab', async () => {
    const s = await openDirectory()
    await s.openTab('Ex-employees')
    await s.openTab('Employees')

    const asked = s.listCalls().at(-1)!.query
    assert.equal(asked.has('former'), false)
    assert.equal(asked.has('status'), false)
    assert.equal(s.router.lastSearch(), '', 'the first tab is the default and is left out of the address')
    assert.ok(s.page().includes('Anil Shah'), "the page says Anil Shah")
    assert.equal(s.page().includes('Bina Rao'), false)
  })

  it('are written to the address with a replace, and keep what else the address holds', async () => {
    const s = await openDirectory({ search: 'x=1' })
    await s.openTab('Ex-employees')

    assert.equal(s.router.lastSearch(), 'x=1&tab=ex')
    assert.ok(s.router.written.length >= 1, 'an address was written')
    assert.ok(s.router.written.every((url) => url.startsWith(PATH)), 'the same page')
  })

  it('land on Ex-employees from a shared link (`?tab=ex`): the first request is for ex-employees, with no read of the other list first', async () => {
    const s = await openDirectory({ search: 'tab=ex' })

    assert.equal(s.tab('Ex-employees')!.getAttribute('aria-selected'), 'true')
    assert.ok(s.listCalls().length >= 1, 'the list was read')
    for (const call of s.listCalls()) assert.equal(call.query.get('former'), 'only')
    assert.ok(s.page().includes('Bina Rao'), "the page says Bina Rao")
  })

  it('fall back to Employees for a stale value in the address', async () => {
    for (const search of ['tab=all', 'tab=', 'tab=EX', 'tab=employees']) {
      const s = await openDirectory({ search })

      assert.equal(s.tab('Employees')!.getAttribute('aria-selected'), 'true', search)
      for (const call of s.listCalls()) assert.equal(call.query.has('former'), false, search)
      await disposeAll()
      active?.restore()
    }
  })

  it('move with the arrow keys, Home and End, and the focus goes with them', async () => {
    const s = await openDirectory()
    const employees = s.tab('Employees')!

    assert.equal(await s.k.press('ArrowRight', employees), false, 'the arrow key is taken')
    await settle(s.k, 14)
    assert.equal(s.tab('Ex-employees')!.getAttribute('aria-selected'), 'true')
    assert.ok(s.k.w.document.activeElement === s.tab('Ex-employees'), 'focus moved to the tab that opened')

    await s.k.press('ArrowLeft', s.tab('Ex-employees')!)
    await settle(s.k, 14)
    assert.equal(s.tab('Employees')!.getAttribute('aria-selected'), 'true')

    await s.k.press('End', s.tab('Employees')!)
    await settle(s.k, 14)
    assert.equal(s.tab('Ex-employees')!.getAttribute('aria-selected'), 'true', 'End goes to the last tab')

    await s.k.press('Home', s.tab('Ex-employees')!)
    await settle(s.k, 14)
    assert.equal(s.tab('Employees')!.getAttribute('aria-selected'), 'true', 'Home goes to the first tab')

    await s.k.press('ArrowLeft', s.tab('Employees')!)
    await settle(s.k, 14)
    assert.equal(s.tab('Ex-employees')!.getAttribute('aria-selected'), 'true', 'the arrow wraps round')
    assert.equal(await s.k.press('a', s.tab('Ex-employees')!), true, 'any other key is left alone')
  })

  it('never show one tab\'s people under the other tab, even when the first answer arrives last', async () => {
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => { release = resolve })
    const s = await openDirectory({ holdFirstRead: held })

    assert.equal(s.page().includes('Anil Shah'), false, 'nothing yet: the first read is held')
    await s.openTab('Ex-employees')
    assert.ok(s.page().includes('Bina Rao'), "the page says Bina Rao")
    release()
    await settle(s.k, 12)

    assert.ok(s.page().includes('Bina Rao'), 'the Ex-employees tab still has its people')
    assert.equal(s.page().includes('Anil Shah'), false, 'the late answer for Employees was thrown away')
  })

  it('are drawn without numbers when the server is older and sends no counts', async () => {
    const s = await openDirectory({ older: true })

    assert.deepEqual(s.tabs().map((candidate) => textOf(candidate)), ['Employees', 'Ex-employees'])
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('aria-label')), [null, null])
    assert.equal(s.k.all('[role="tab"] span').length, 0, 'no pill')
    assert.ok(s.page().includes('Anil Shah'), 'the list is drawn as it always was')
  })
})

describe('the Employees tab', () => {
  it('is what the Directory always was: the same columns, the four summary cards and the same filters, minus the Status filter', async () => {
    const s = await openDirectory()

    assert.deepEqual(s.headers(), ['Employee', 'Center', 'Department', 'Job Role', 'Weekly off', 'Status', 'Action'])
    for (const card of ['Active Headcount', 'Incomplete Contact', 'Unassigned', 'No Job Role']) assert.ok(s.page().includes(card), card)
    const labels = s.k.all('label').map((label) => textOf(label))
    for (const wanted of ['Search Employee', 'Center', 'Department', 'Job Role']) assert.ok(labels.includes(wanted), wanted)
    assert.equal(labels.includes('Status'), false, 'everybody here is active, so there is no Status filter')
  })

  it('says "N employees" under the heading', async () => {
    const s = await openDirectory()

    assert.ok(s.page().includes('3 employees'), "the page says 3 employees")
    assert.doesNotMatch(s.page(), /total member/)
  })

  it('asks for no `former` and no `status`, on the first read and on every later one', async () => {
    const s = await openDirectory()

    assert.ok(s.listCalls().length >= 1, 'the list was read')
    for (const call of s.listCalls()) {
      assert.equal(call.query.has('former'), false)
      assert.equal(call.query.has('status'), false)
    }
  })

  it('offers View Profile, Transfer and Deactivate in a row\'s menu, and nothing called "Suspend"', async () => {
    const s = await openDirectory()
    await s.openMenu('Anil Shah')

    assert.deepEqual(s.menuItems(), ['View Profile', 'Transfer', 'Deactivate'])
  })
})

describe('Deactivate', () => {
  it('asks first, in a dialog and not the browser\'s box, with "Deactivate" and "Keep", and writes nothing yet', async () => {
    const s = await openDirectory()
    await s.openMenu('Anil Shah')
    await s.chooseItem('Deactivate')

    const asking = s.dialog()
    assert.ok(asking, 'a dialog is open')
    assert.equal(textOf(asking.querySelector('h2')), 'Deactivate Anil Shah?')
    assert.ok(textOf(asking).includes('Their login switches off now and they move to Ex-employees. Nothing is deleted, and you can restore their access later.'), "the question says Their login switches off now and they move to Ex-employees. Nothing is deleted, and you can restore their access later.")
    assert.deepEqual(Array.from(asking.querySelectorAll('button')).map((candidate) => textOf(candidate)), ['Keep', 'Deactivate'])
    assert.equal(s.patches().length, 0, 'nothing was written')
    assert.equal(s.confirmAsked(), 0, 'the browser\'s own confirm box was not used')
  })

  it('does nothing when the answer is "Keep": the person stays, the numbers stay, nothing is written', async () => {
    const s = await openDirectory()
    await s.openMenu('Anil Shah')
    await s.chooseItem('Deactivate')
    await s.press('Keep')

    assert.ok(s.dialog() === null, 'the question closed')
    assert.equal(s.patches().length, 0)
    assert.ok(s.page().includes('Anil Shah'), "the page says Anil Shah")
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('aria-label')), ['Employees 3', 'Ex-employees 3'])
  })

  it('moves the person and the numbers at once, before the list has been read again', async () => {
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => { release = resolve })
    const s = await openDirectory({ holdReadsAfterWrite: held })
    await s.openMenu('Anil Shah')
    await s.chooseItem('Deactivate')
    await s.press('Deactivate')

    assert.ok(s.rowNamed('Anil Shah') === undefined, 'Anil Shah is already out of the list')
    assert.ok(s.rowNamed('Chirag Dave'), 'the others are still listed, not replaced by loading rows')
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('aria-label')), ['Employees 2', 'Ex-employees 4'])
    assert.ok(s.page().includes('2 employees'), 'the line under the heading says so')
    release()
    await settle(s.k, 12)
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('aria-label')), ['Employees 2', 'Ex-employees 4'], 'and the server agrees')
  })

  it("gives focus back to the row's menu button after \"Keep\", and to the open tab when the person has left the list", async () => {
    const s = await openDirectory()
    await s.openMenu('Anil Shah')
    await s.chooseItem('Deactivate')
    await s.press('Keep')
    assert.ok(s.k.w.document.activeElement === s.rowNamed('Anil Shah')!.querySelector('[data-row-actions]'), 'back on the menu button of the row that asked')

    await s.openMenu('Anil Shah')
    await s.chooseItem('Deactivate')
    await s.press('Deactivate')
    assert.ok(s.k.w.document.activeElement === s.tab('Employees'), 'the row is gone, so focus goes to the open tab')
  })

  it('writes status 0 when it is confirmed: the person leaves the list, both numbers move, and a notice says so with a "View" link', async () => {
    const s = await openDirectory()
    await s.openMenu('Anil Shah')
    await s.chooseItem('Deactivate')
    await s.press('Deactivate')

    assert.equal(s.patches().length, 1)
    assert.match(s.patches()[0].path, /\/employees-management\/7\/status$/)
    assert.deepEqual(s.patches()[0].body, { status: 0 })
    assert.ok(s.dialog() === null, 'the question closed')
    assert.equal(s.page().includes('Anil Shah is deactivated'), true)
    assert.ok(s.rowNamed('Anil Shah') === undefined, 'Anil Shah left the list')
    assert.ok(s.page().includes('Chirag Dave'), "the page says Chirag Dave")
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('aria-label')), ['Employees 2', 'Ex-employees 4'])
    assert.ok(s.page().includes('2 employees'), "the page says 2 employees")

    const status = s.k.one('[role="status"]')
    assert.ok(status, 'the notice is in a live region')
    assert.match(textOf(status), /^Anil Shah is deactivated and moved to Ex-employees.s*View$/)
    const view = status.querySelector('a')
    assert.ok(view, 'there is a View link')
    assert.equal(textOf(view), 'View')
    assert.equal(view.getAttribute('href'), `${PATH}?tab=ex`, 'a link that opens on the same tab from a new window')
  })

  it('brings the notice into view when it appears, because on a phone it sits below the first screen', async () => {
    const s = await openDirectory({ width: 390 })
    // What happened to the page, in order: a scroll to the notice, a focus, and whether the focus was told not to scroll.
    const events: string[] = []
    const proto = s.k.w.HTMLElement.prototype as unknown as { scrollIntoView: (this: Element, options?: unknown) => void; focus: (this: HTMLElement, options?: { preventScroll?: boolean }) => void }
    const focus = proto.focus
    proto.scrollIntoView = function (this: Element) { events.push(this.getAttribute('role') === 'status' ? 'scroll to the notice' : 'scroll to something else') }
    proto.focus = function (this: HTMLElement, options?: { preventScroll?: boolean }) { events.push(options?.preventScroll === true ? 'focus without scrolling' : 'focus that may scroll'); return focus.call(this, options) }

    await s.openMenu('Anil Shah')
    await s.chooseItem('Deactivate')
    events.length = 0
    await s.press('Deactivate')

    assert.ok(events.includes('scroll to the notice'), `the notice was scrolled into view (events: ${events.join(', ')})`)
    assert.ok(!events.includes('focus that may scroll'), `the page was not scrolled away by giving focus back (events: ${events.join(', ')})`)
    assert.ok(events[events.length - 1] === 'scroll to the notice', `the last thing that happened is the scroll to the notice, after focus was given back (events: ${events.join(', ')})`)
  })

  it('reads the list again quietly afterwards, still on the Employees tab with the same filters, and does not blank it with loading rows', async () => {
    const s = await openDirectory()
    const box = s.k.one('input[placeholder="Search..."]') as HTMLInputElement
    await typeInto(s.k, box, 'a')
    await s.k.tick(500)
    await settle(s.k, 8)
    const before = s.listCalls().length

    await s.openMenu('Anil Shah')
    await s.chooseItem('Deactivate')
    await s.press('Deactivate')

    assert.ok(s.listCalls().length > before, 'the list was read again')
    assert.equal(s.listCalls().at(-1)!.query.get('q'), 'a', 'with the search still in it')
    assert.equal(s.listCalls().at(-1)!.query.has('former'), false)
    assert.equal(s.k.all('[role="status"]').some((element) => textOf(element) === 'Loading the list'), false, 'no loading rows')
  })

  it('moves to the Ex-employees tab when "View" is pressed, and the person is there with "Login off"', async () => {
    const s = await openDirectory()
    await s.openMenu('Anil Shah')
    await s.chooseItem('Deactivate')
    await s.press('Deactivate')
    const view = s.k.all('a').find((candidate) => textOf(candidate) === 'View')
    assert.ok(view, 'the View link is there')
    await s.k.click(view)
    await settle(s.k, 14)

    assert.equal(s.tab('Ex-employees')!.getAttribute('aria-selected'), 'true')
    assert.equal(s.router.lastSearch(), 'tab=ex')
    assert.match(textOf(s.rowNamed('Anil Shah')), /Anil Shah.*Not recorded.*—.*Login off/)
    assert.equal(s.page().includes('is deactivated and moved'), false, 'the notice went with the tab')
  })

  it('shows the server\'s own sentence when it refuses (HTTP 422), keeps the question open, and changes nothing', async () => {
    const s = await openDirectory({ refuse: { message: 'This is the last administrator, so they cannot be deactivated.', http: 422 } })
    await s.openMenu('Anil Shah')
    await s.chooseItem('Deactivate')
    await s.press('Deactivate')

    const asking = s.dialog()
    assert.ok(asking, 'the question is still open')
    assert.equal(textOf(asking.querySelector('[role="alert"]')), 'This is the last administrator, so they cannot be deactivated.')
    assert.equal(s.patches().length, 1)
    assert.ok(s.page().includes('Chirag Dave'), "the page says Chirag Dave")
    assert.ok(s.rowNamed('Anil Shah'), 'Anil Shah is still listed')
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('aria-label')), ['Employees 3', 'Ex-employees 3'])
    assert.equal(s.page().includes('is deactivated and moved'), false, 'no success notice')

    await s.press('Keep')
    assert.ok(s.dialog() === null, "it is not there")
    assert.ok(s.rowNamed('Anil Shah'), "Anil Shah is still listed")
  })

  it('shows the server\'s sentence when it refuses inside a 200 answer as well', async () => {
    const s = await openDirectory({ refuse: { message: 'You cannot deactivate yourself.', http: 200 } })
    await s.openMenu('Anil Shah')
    await s.chooseItem('Deactivate')
    await s.press('Deactivate')

    assert.equal(textOf(s.dialog()!.querySelector('[role="alert"]')), 'You cannot deactivate yourself.')
    assert.ok(s.rowNamed('Anil Shah'), "Anil Shah is still listed")
  })
})

describe('the Ex-employees tab', () => {
  it('has the columns Employee, Department, Job Role, Left on, Exit and Access, and the row menu: no selection, no Center, no Weekly off, no Status, no summary cards', async () => {
    const s = await openDirectory({ search: 'tab=ex' })

    assert.deepEqual(s.headers(), ['Employee', 'Department', 'Job Role', 'Left on', 'Exit', 'Access', 'Action'])
    assert.equal(s.k.all('input[type="checkbox"], [role="checkbox"]').length, 0, 'nobody can be selected here')
    for (const card of ['Active Headcount', 'Incomplete Contact', 'No Job Role']) assert.equal(s.page().includes(card), false, card)
  })

  it('says each person\'s day, exit and access in words, and a dash or "Not recorded" for what the server did not send', async () => {
    const s = await openDirectory({ search: 'tab=ex' })

    assert.match(textOf(s.rowNamed('Bina Rao')), /Teacher\s*30 Aug 2026\s*Resigned\s*Login off/)
    assert.match(textOf(s.rowNamed('Farid Khan')), /Teacher\s*Not recorded\s*—\s*Login off/)
    assert.match(textOf(s.rowNamed('Gita Iyer')), /Teacher\s*18 Dec 2026\s*Ended by the company\s*Payslips only until 30 Jan 2027/)
    assert.doesNotMatch(s.page(), /terminated_date|login_off|payslips_only|former_reason|involuntary/)
  })

  it('says "N ex-employees" under the heading, and "matching" once a search narrows it', async () => {
    const s = await openDirectory({ search: 'tab=ex' })

    assert.ok(s.page().includes('3 ex-employees'), "the page says 3 ex-employees")
    const box = s.k.one('input[placeholder="Search..."]') as HTMLInputElement
    await typeInto(s.k, box, 'bina')
    await s.k.tick(500)
    await settle(s.k, 8)
    assert.ok(s.page().includes('1 matching ex-employee'), "the page says 1 matching ex-employee")
    assert.equal(s.listCalls().at(-1)!.query.get('former'), 'only', 'the search keeps the tab')
  })

  it('offers View record and Restore access in a row\'s menu, and nothing else', async () => {
    const s = await openDirectory({ search: 'tab=ex' })
    await s.openMenu('Bina Rao')

    assert.deepEqual(s.menuItems(), ['View record', 'Restore access'])
  })

  it('has a grid with the same three facts as one muted line each, no hierarchy view, and keeps a saved hierarchy choice for the Employees tab', async () => {
    const s = await openDirectory({ search: 'tab=ex' })
    s.k.w.localStorage.setItem('employee-directory-view', 'hierarchy')
    assert.ok(s.k.one('button[aria-label="Hierarchy view"]') === null, 'the hierarchy view is not offered here')

    await s.k.click(s.k.one('button[aria-label="Grid view"]')!)
    await settle(s.k, 8)
    const card = s.k.all('div.cursor-pointer').find((candidate) => (candidate.textContent ?? '').includes('Bina Rao') && candidate.querySelector('[data-row-actions]'))
    assert.ok(card, 'the card is drawn')
    const lines = Array.from(card.querySelectorAll('p')).map((paragraph) => textOf(paragraph))
    for (const line of ['Left on: 30 Aug 2026', 'Exit: Resigned', 'Access: Login off']) assert.ok(lines.includes(line), line)
    for (const paragraph of Array.from(card.querySelectorAll('p')).filter((candidate) => /^(Left on|Exit|Access):/.test(textOf(candidate)))) assert.match(paragraph.className, /text-muted-foreground/)
    assert.equal(card.querySelector('input[type="checkbox"]'), null, 'no selection box on a card')
    assert.doesNotMatch(textOf(card), /Weekly off|Inactive/)
    const gita = s.k.all('div.cursor-pointer').find((candidate) => (candidate.textContent ?? '').includes('Gita Iyer'))
    assert.ok(Array.from(gita!.querySelectorAll('p')).some((paragraph) => textOf(paragraph) === 'Access: Payslips only until 30 Jan 2027'), 'the card says what access is left')

    s.k.w.localStorage.setItem('employee-directory-view', 'hierarchy')
    await s.openTab('Employees')
    assert.ok(s.k.one('button[aria-label="Hierarchy view"]'), 'the Employees tab has it again')
  })

  it('has no Add Employee and no Import here, and still has Refresh and Export', async () => {
    const s = await openDirectory({ search: 'tab=ex' })
    const names = s.k.all('button').map((candidate) => textOf(candidate))

    assert.equal(names.includes('Add Employee'), false)
    assert.equal(names.includes('Import'), false)
    assert.ok(names.includes('Refresh'), "Refresh is drawn")
    assert.ok(names.includes('Export'), "Export is drawn")
    await s.openTab('Employees')
    const here = s.k.all('button').map((candidate) => textOf(candidate))
    assert.ok(here.includes('Add Employee'), "Add Employee is drawn")
    assert.ok(here.includes('Import'), "Import is drawn")
  })
})

describe('Restore access', () => {
  it('asks first with "Restore access" and "Cancel", and says where the person goes', async () => {
    const s = await openDirectory({ search: 'tab=ex' })
    await s.openMenu('Bina Rao')
    await s.chooseItem('Restore access')

    const asking = s.dialog()
    assert.ok(asking, 'the question is open')
    assert.equal(textOf(asking.querySelector('h2')), 'Restore access for Bina Rao?')
    assert.ok(textOf(asking).includes('Their login switches back on and they return to Employees.'), "the question says Their login switches back on and they return to Employees.")
    assert.deepEqual(Array.from(asking.querySelectorAll('button')).map((candidate) => textOf(candidate)), ['Cancel', 'Restore access'])
    assert.equal(s.patches().length, 0)
    assert.equal(s.confirmAsked(), 0)

    await s.press('Cancel')
    assert.ok(s.dialog() === null, "it is not there")
    assert.equal(s.patches().length, 0, 'Cancel writes nothing')
    assert.ok(s.rowNamed('Bina Rao'), "Bina Rao is still listed")
  })

  it('writes status 1 when it is confirmed: the person leaves this list, the numbers move, and the server\'s message is shown as it is', async () => {
    const s = await openDirectory({ search: 'tab=ex' })
    await s.openMenu('Bina Rao')
    await s.chooseItem('Restore access')
    await s.press('Restore access')

    assert.equal(s.patches().length, 1)
    assert.match(s.patches()[0].path, /\/employees-management\/8\/status$/)
    assert.deepEqual(s.patches()[0].body, { status: 1 })
    assert.ok(s.dialog() === null, "it is not there")
    assert.ok(s.rowNamed('Bina Rao') === undefined, 'Bina Rao is back in Employees')
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('aria-label')), ['Employees 4', 'Ex-employees 2'])
    assert.equal(textOf(s.k.one('[role="status"]')), 'Access restored. The leaving date that had passed was cleared.')
    assert.equal(s.k.all('a').some((candidate) => textOf(candidate) === 'View'), false, 'no View link for a restore')
    assert.ok(s.page().includes('2 ex-employees'), "the page says 2 ex-employees")

    await s.openTab('Employees')
    assert.ok(s.page().includes('Bina Rao'), 'and she is in the Employees list')
  })

  it('shows the server\'s sentence when it refuses, keeps the question open and keeps the person in the list', async () => {
    const s = await openDirectory({ search: 'tab=ex', refuse: { message: 'This person cannot be restored.', http: 422 } })
    await s.openMenu('Bina Rao')
    await s.chooseItem('Restore access')
    await s.press('Restore access')

    assert.equal(textOf(s.dialog()!.querySelector('[role="alert"]')), 'This person cannot be restored.')
    assert.ok(s.rowNamed('Bina Rao'), "Bina Rao is still listed")
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('aria-label')), ['Employees 3', 'Ex-employees 3'])
  })
})

describe('the record of an ex-employee', () => {
  const openRecord = async (s: Directory, name: string) => {
    const row = s.rowNamed(name)
    assert.ok(row, `${name} is in the list`)
    await s.k.click(row)
    await settle(s.k, 14, 20)
  }
  const banner = (s: Directory) => s.k.all('[role="dialog"] div').find((candidate) => /^(Ex-employee|Deactivated)/.test(textOf(candidate)) && candidate.querySelector('p') && candidate.className.includes('rounded-lg'))

  it('has a banner at the top: "Ex-employee: left on 30 Aug 2026. Login off." and an outlined "Restore access" button', async () => {
    const s = await openDirectory({ search: 'tab=ex' })
    await openRecord(s, 'Bina Rao')

    const found = banner(s)
    assert.ok(found, 'the banner is drawn')
    assert.equal(textOf(found.querySelector('p')), 'Ex-employee: left on 30 Aug 2026. Login off.')
    const restore = Array.from(found.querySelectorAll('button')).find((candidate) => textOf(candidate) === 'Restore access')
    assert.ok(restore, 'with a Restore access button in it')
    assert.match(restore.className, /border-input/, 'outlined')
    assert.deepEqual(s.k.all('[role="dialog"] [role="tab"]').map((candidate) => textOf(candidate)), ['Profile', 'Attendance', 'Documents', 'Job role', 'Capability', 'Certificates', 'History'], 'the rest of the record is as it was')
  })

  it('says "Deactivated. Login off." for a person with no leaving date, and what access is left for a person on payslips only', async () => {
    const s = await openDirectory({ search: 'tab=ex' })
    await openRecord(s, 'Farid Khan')
    assert.equal(textOf(banner(s)!.querySelector('p')), 'Deactivated. Login off.')
    await s.k.press('Escape')
    await settle(s.k, 12, 20)
    await openRecord(s, 'Gita Iyer')
    assert.equal(textOf(banner(s)!.querySelector('p')), 'Ex-employee: left on 18 Dec 2026. Payslips only until 30 Jan 2027.')
  })

  it('is not drawn on the record of a person who is still here', async () => {
    const s = await openDirectory()
    await openRecord(s, 'Anil Shah')

    assert.ok(s.k.one('[role="dialog"]'), 'the record is open')
    assert.ok(banner(s) === undefined, "it is gone")
    assert.doesNotMatch(textOf(s.k.one('[role="dialog"]')), /Ex-employee:|Deactivated\./)
  })

  it('restores from the banner: asks first, writes status 1, closes the record, and the person leaves the Ex-employees list', async () => {
    const s = await openDirectory({ search: 'tab=ex' })
    await openRecord(s, 'Bina Rao')
    const restore = Array.from(banner(s)!.querySelectorAll('button')).find((candidate) => textOf(candidate) === 'Restore access')!
    await s.k.click(restore)
    await settle(s.k, 10)

    const asking = s.k.one('[role="alertdialog"]')
    assert.ok(asking, 'the question is asked over the record')
    assert.equal(textOf(asking.querySelector('h2')), 'Restore access for Bina Rao?')
    assert.equal(s.patches().length, 0)

    const confirm = Array.from(asking.querySelectorAll('button')).find((candidate) => textOf(candidate) === 'Restore access')!
    await s.k.click(confirm)
    await settle(s.k, 16, 20)

    assert.equal(s.patches().length, 1)
    assert.deepEqual(s.patches()[0].body, { status: 1 })
    assert.ok(s.k.one('[role="alertdialog"]') === null, "it is not there")
    assert.ok(s.k.one('[role="dialog"]') === null, 'the record closed')
    assert.ok(s.rowNamed('Bina Rao') === undefined, "it is gone")
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('aria-label')), ['Employees 4', 'Ex-employees 2'])
  })
})

describe('the four states', () => {
  it('shows loading rows, not "Loading...", while a tab is being read, on both tabs', async () => {
    for (const search of ['', 'tab=ex']) {
      let release: () => void = () => undefined
      const held = new Promise<void>((resolve) => { release = resolve })
      const s = await openDirectory({ search, holdFirstRead: held })
      const status = s.k.all('[role="status"]').find((element) => textOf(element) === 'Loading the list')

      assert.ok(status, `loading rows for "${search}"`)
      assert.ok(status.querySelectorAll('.animate-pulse').length >= 6, 'grey bars in the shape of rows')
      assert.ok(s.k.one('table'), 'the table header is kept so nothing moves')
      assert.equal(textOf(s.k.one('tbody')).includes('Loading...'), false)
      release()
      await settle(s.k, 12)
      assert.equal(s.k.all('[role="status"]').some((element) => textOf(element) === 'Loading the list'), false, 'and they are gone when the list arrives')
      await disposeAll()
      active?.restore()
    }
  })

  it('says "No ex-employees yet" and when somebody appears here, when there are none', async () => {
    const s = await openDirectory({ search: 'tab=ex', people: template().filter((p) => !p.is_former) })

    assert.ok(s.page().includes('No ex-employees yet'), "the page says No ex-employees yet")
    assert.ok(s.page().includes('Somebody appears here when they are deactivated or their exit closes their access.'), "the page says Somebody appears here when they are deactivated or their exit closes their access.")
    assert.deepEqual(s.tabs().map((candidate) => candidate.getAttribute('aria-label')), ['Employees 3', 'Ex-employees 0'])
  })

  it('says "No ex-employees match these filters." when a search finds nobody', async () => {
    const s = await openDirectory({ search: 'tab=ex' })
    const box = s.k.one('input[placeholder="Search..."]') as HTMLInputElement
    await typeInto(s.k, box, 'zzz')
    await s.k.tick(500)
    await settle(s.k, 8)

    assert.ok(s.page().includes('No ex-employees match these filters.'), "the page says No ex-employees match these filters.")
    assert.equal(s.page().includes('No ex-employees yet'), false)
  })

  it('says what it always said when there are no employees', async () => {
    const s = await openDirectory({ people: template().filter((p) => p.is_former) })

    assert.ok(s.page().includes('No employees yet.'), "the page says No employees yet.")
    assert.equal(s.page().includes('No ex-employees yet'), false)
  })

  it('shows the server\'s sentence with Retry when the list cannot be read, on both tabs, and Retry reads it again', async () => {
    for (const search of ['', 'tab=ex']) {
      const s = await openDirectory({ search, listFails: { message: 'The directory is not available right now.', http: 503 } })
      const alert = s.k.one('[role="alert"]')

      assert.ok(alert, `an error for "${search}"`)
      assert.ok(textOf(alert).includes('The directory is not available right now.'), "the question says The directory is not available right now.")
      const retry = s.button('Retry')
      assert.ok(retry, 'Retry is offered')
      const before = s.listCalls().length
      await s.k.click(retry)
      await settle(s.k, 12)
      assert.ok(s.listCalls().length > before, 'Retry asked again')
      assert.equal(s.page().includes('No data available'), false, 'and nothing under the error says there is no data')
      await disposeAll()
      active?.restore()
    }
  })
})

describe('an older server', () => {
  it('still draws both tabs: no numbers, and an ex-employee\'s facts are dashes and "Not recorded", never "Login off"', async () => {
    const s = await openDirectory({ older: true, search: 'tab=ex' })

    assert.deepEqual(s.tabs().map((candidate) => textOf(candidate)), ['Employees', 'Ex-employees'])
    // The older server sends no `is_former` and no `last_working_day`: the list is still the ex-employees by the request, and every fact is "not known".
    for (const name of ['Bina Rao', 'Farid Khan', 'Gita Iyer']) {
      assert.match(textOf(s.rowNamed(name)), /Teacher\s*Not recorded\s*—\s*—/, name)
      assert.doesNotMatch(textOf(s.rowNamed(name)), /Login off|Payslips/, name)
    }
    assert.ok(s.page().includes('3 ex-employees'), "the page says 3 ex-employees")
  })

  it('still deactivates and restores, and draws no numbers before or after', async () => {
    const s = await openDirectory({ older: true })
    await s.openMenu('Anil Shah')
    await s.chooseItem('Deactivate')
    await s.press('Deactivate')

    assert.equal(s.patches().length, 1)
    assert.ok(s.rowNamed('Anil Shah') === undefined, "it is gone")
    assert.deepEqual(s.tabs().map((candidate) => textOf(candidate)), ['Employees', 'Ex-employees'])
    assert.ok(s.page().includes('Anil Shah is deactivated and moved to Ex-employees.'), "the page says Anil Shah is deactivated and moved to Ex-employees.")
  })
})

describe('on a phone', () => {
  it('has tabs, a row menu button, the banner button and the dialog buttons 44 pixels high, and a tab list that scrolls instead of wrapping', async () => {
    const s = await openDirectory({ width: 390, search: 'tab=ex' })

    for (const candidate of s.tabs()) assert.match(candidate.className, /(^|\s)min-h-11(\s|$)/)
    assert.match(s.k.one('[role="tablist"]')!.className, /overflow-x-auto/)
    for (const candidate of s.tabs()) assert.match(candidate.className, /whitespace-nowrap/)
    assert.match(s.rowNamed('Bina Rao')!.querySelector('[data-row-actions]')!.className, /(^|\s)h-11(\s|$)/)
    await s.openMenu('Bina Rao')
    await s.chooseItem('Restore access')
    for (const candidate of Array.from(s.dialog()!.querySelectorAll('button'))) assert.match(candidate.className, /(^|\s)h-11(\s|$)/, textOf(candidate))
  })
})
