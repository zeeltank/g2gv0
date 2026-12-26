import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { taskEventTimes } from '../../components/domain/task/create-event-modal'

/**
 * A CRM record's "Add task" (chain effort W5): a real task in My Tasks, asked for on the record's own Schedule tab and Activity timeline. The assignment mirror already turns a CRM-linked calendar
 * event into its owner's task, so "Add task" is the SAME event row asked for as a task: a title, a due date, an optional time and notes. The REAL modal, tabs, sidebar hook and service
 * clients in the fake browser; only the network is replaced.
 *
 * What must hold: the Task Calendar's "New Event" is exactly what it was (the default mode); task mode shows only what a task has and says the verified rules in words; what it posts is one event
 * (no repetition, reminder or invitation); a row whose event already has a task says so, and links to it only for the person it is in the list of.
 */

const MY_TASKS = '/module/task-management/my-tasks'

// ── what a task form's answers become ────────────────────────────────────────────────────────────────────────────────────────────────────

describe('taskEventTimes: the event a task is stored as', () => {
  it('is an all-day event on the date when there is no time, so the task has a date and no clock', () => {
    assert.deepEqual(taskEventTimes('2026-12-28', null), { start_at: '2026-12-28 00:00:00', end_at: '2026-12-28 23:59:00', all_day: true })
    for (const none of ['', 'abc', '9:00', '25h']) assert.equal(taskEventTimes('2026-12-28', none).all_day, true, `"${none}" is no time`)
  })

  it('is a 30-minute event from the time, never running past the end of that day', () => {
    assert.deepEqual(taskEventTimes('2026-12-28', '09:00'), { start_at: '2026-12-28 09:00:00', end_at: '2026-12-28 09:30:00', all_day: false })
    assert.deepEqual(taskEventTimes('2026-12-28', '09:45'), { start_at: '2026-12-28 09:45:00', end_at: '2026-12-28 10:15:00', all_day: false })
    assert.equal(taskEventTimes('2026-12-28', '23:30').end_at, '2026-12-28 23:59:00')
    assert.equal(taskEventTimes('2026-12-28', '23:45').end_at, '2026-12-28 23:59:00', 'the end is still on the same day')
    assert.equal(taskEventTimes('2026-12-28', '23:29').end_at, '2026-12-28 23:59:00')
    assert.equal(taskEventTimes('2026-12-28', '09:00:00').start_at, '2026-12-28 09:00:00', 'a time with seconds is read as its hours and minutes')
  })
})

// ── the modal ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function menu() {
  const leaf = (id: number, label: string, access_link: string, parent_id: number) => ({ id, label, icon: null, access_link, page_type: 'page', sort_order: id, parent_id, children: [] })
  return [
    { id: 199, label: 'Sales & Marketing', icon: null, access_link: '/module/crm', page_type: null, sort_order: 1, parent_id: null, children: [leaf(452, 'Organizations', '/module/crm/marketing/organizations', 199)] },
    { id: 210, label: 'Task Management', icon: null, access_link: '/module/task-management', page_type: null, sort_order: 2, parent_id: null, children: [leaf(211, 'My Tasks', MY_TASKS, 210)] },
  ]
}

interface World {
  events?: unknown[]
  /** Refuse the next event write with this sentence. */
  refuse?: string
  menu?: unknown
}

const event = (id: number, over: Record<string, unknown> = {}) => ({
  id: String(id), title: `Event ${id}`, description: '', location: null, start_at: '2026-12-28 10:00:00', end_at: '2026-12-28 11:00:00', all_day: false, status: 'Planned', visibility: 'PUBLIC',
  owner_id: '2', linked_type: 'ORGANIZATION', linked_id: '135', recurrence_id: null, task_id: null, ...over,
})

async function open(world: World = {}) {
  const screen = await screenKit({
    pathname: '/module/crm/marketing/organizations/135',
    respond: (call: Call) => {
      if (call.method === 'GET' && /\/task-management\/calendar\/events\/linked\//.test(call.path)) return { status: 1, message: 'ok', data: { entries: world.events ?? [] } }
      if (call.method === 'POST' && call.path.endsWith('/task-management/calendar/events')) return world.refuse ? { __status: 422, status: 0, message: world.refuse } : { status: 1, message: 'Event created successfully.', data: { id: '900' } }
      if (call.method === 'GET' && call.path.endsWith('/task-management/projects/options')) return { status: 1, message: 'ok', data: { users: [], projects: [] } }
      if (call.method === 'GET' && call.path.endsWith('/emails')) return { status: 1, message: 'ok', data: [] }
      // The record picker of the form lists the records of the chosen type (here: no organizations, leads, contacts, opportunities or tickets to pick from).
      if (call.method === 'GET' && /\/crm\//.test(call.path)) return { status: 1, message: 'ok', data: { items: [], pagination: { current_page: 1, last_page: 1, per_page: 100, total: 0 } } }
      return undefined
    },
  })
  screen.k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 1, user_id: 2, user_profile_id: 16, syear: '2026' }))
  screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({ status_code: 200, message: 'ok', data: world.menu ?? menu() }))
  const writes = () => screen.calls.filter((c) => c.method === 'POST' && c.path.endsWith('/task-management/calendar/events'))
  const labels = () => screen.k.all('label').map((l) => l.textContent?.trim())
  const button = (text: string) => screen.k.all('button').find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined
  const dialog = () => screen.k.one('[role="dialog"]')
  const type = async (field: HTMLElement, value: string, kind: 'input' | 'textarea' = 'input') => {
    const proto = kind === 'textarea' ? screen.k.w.HTMLTextAreaElement.prototype : screen.k.w.HTMLInputElement.prototype
    await screen.k.act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, value); field.dispatchEvent(new screen.k.w.Event('input', { bubbles: true })) })
    await screen.k.tick(5)
  }
  return { ...screen, writes, labels, button, dialog, type }
}

async function mountModal(world: World, props: Record<string, unknown> = {}) {
  const s = await open(world)
  const created: string[] = []
  const closed: number[] = []
  const { CreateEventModal } = await import('../../components/domain/task/create-event-modal')
  await s.mount(s.k.h(CreateEventModal, { isOpen: true, onClose: () => closed.push(1), onCreated: (m: string) => created.push(m), initialDate: '2026-12-28', initialLink: { type: 'ORGANIZATION', id: '135', label: 'Hillcrest Academy' }, ...props } as never), 60)
  return { ...s, created, closed }
}

describe('the event form is what it was (the Task Calendar\'s "New Event")', () => {
  afterEach(async () => { await disposeAll() })

  it('is the event form with every field it had, and posts what it always posted', async () => {
    const s = await mountModal({})
    assert.ok(s.dialog()!.textContent!.includes('New Event'))
    assert.ok(s.dialog()!.textContent!.includes('A meeting or call on your calendar — separate from a task.'))
    for (const label of ['Title', 'Description', 'Location', 'All day', 'Private', 'Starts', 'Ends', 'Reminder', 'Invite employees', 'Invite attendees (email)']) assert.ok(s.labels().includes(label), `"${label}" is there`)
    assert.ok(!s.labels().includes('Due date'))
    assert.ok(!s.labels().includes('Notes'))
    assert.equal(s.k.one('[data-add-task-help]'), null)
    assert.ok(s.button('Create Event'), 'the button says what it always said')
    assert.equal(s.calls.filter((c) => c.path.endsWith('/task-management/projects/options')).length, 1, 'the employees to invite are read')

    await s.type(s.k.one('#event-title') as HTMLElement, 'Weekly sync')
    await s.k.click(s.button('Create Event')!)
    await s.k.tick(60)

    assert.equal(s.writes().length, 1)
    assert.deepEqual(s.writes()[0].body, {
      title: 'Weekly sync', start_at: '2026-12-28 10:00', end_at: '2026-12-28 11:00', all_day: false, visibility: 'PUBLIC', linked_type: 'ORGANIZATION', linked_id: '135',
      token: 'test-token', sub_institute_id: '1', syear: '2026',
    })
    assert.deepEqual(s.created, ['Event created successfully.'], 'the server\'s own sentence, as before')
    s.restore()
  })

  it('is what the Task Calendar opens: it asks for no mode', () => {
    const source = readFileSync(join(process.cwd(), 'components/domain/task/task-calendar-view.tsx'), 'utf8')
    const at = source.indexOf('<CreateEventModal')
    assert.ok(at > 0, 'the Task Calendar opens the modal')
    assert.ok(!/mode=/.test(source.slice(at, source.indexOf('/>', at) + 2)), 'and does not pass a mode')
  })
})

describe('task mode: "Add task"', () => {
  afterEach(async () => { await disposeAll() })

  it('asks for a title, notes, a due date, an optional time and whether it is private, and for nothing an event has beyond that', async () => {
    const s = await mountModal({}, { mode: 'task' })
    const dialog = s.dialog()!.textContent!
    assert.ok(dialog.includes('Add task'))
    for (const label of ['Title', 'Notes', 'Due date', 'Set a time', 'Private']) assert.ok(s.labels().includes(label), `"${label}" is there`)
    for (const gone of ['Location', 'All day', 'Starts', 'Ends', 'Reminder', 'Invite employees', 'Invite attendees (email)']) assert.ok(!s.labels().includes(gone), `"${gone}" is not asked`)
    assert.equal(s.k.all('button').some((b) => /repeat|recurrence/i.test(b.textContent ?? '')) || /Repeat/.test(dialog), false, 'no repetition')
    assert.ok(dialog.includes('Linking to: Hillcrest Academy'), 'the record is prefilled')
    assert.equal(s.calls.filter((c) => c.path.endsWith('/task-management/projects/options')).length, 0, 'there is nobody to invite, so nobody is read')
    assert.ok(s.button('Add task') && !s.button('Create Event'))
    s.restore()
  })

  it('says the rules in words: created for you, when it shows in My Tasks, what is changed where, and what completing it does', async () => {
    const s = await mountModal({}, { mode: 'task' })
    const help = s.k.one('[data-add-task-help]')!.textContent!.replace(/\s+/g, ' ')
    assert.ok(help.includes('The task is created for you.'))
    assert.ok(help.includes('It shows in My Tasks when it is due within 7 days (a later one appears 7 days before; the Task Calendar shows it now).'))
    assert.ok(help.includes('Change its title, date and time on this record, not in My Tasks.'))
    assert.ok(help.includes('Completing the task marks the event Held.'))
    s.restore()
  })

  it('starts the due date on the local today, not the UTC date (which is yesterday in the first hours of an Indian morning)', async () => {
    // 20:30 UTC on 28 Dec: the 29th in India, the 28th in London.
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-28T20:30:00Z') })
    try {
      const s = await mountModal({}, { mode: 'task', initialDate: undefined })
      const now = new Date()
      const local = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      assert.equal((s.k.one('#task-due-date') as HTMLInputElement).value, local, 'the due date is the local day')
      s.restore()
    } finally {
      mock.timers.reset()
    }
  })

  it('posts one event for a task with no time: all day on the due date, with the notes, linked to the record, and nothing else', async () => {
    const s = await mountModal({}, { mode: 'task' })
    await s.type(s.k.one('#event-title') as HTMLElement, 'Send the revised quote')
    await s.type(s.k.one('#event-description') as HTMLElement, 'Include the AMC line.', 'textarea')
    await s.type(s.k.one('#task-due-date') as HTMLElement, '2026-12-30')
    await s.k.click(s.button('Add task')!)
    await s.k.tick(60)

    assert.equal(s.calls.filter((c) => c.method === 'POST').length, 1, 'one write: no repetition, no reminder, no invitation')
    assert.deepEqual(s.writes()[0].body, {
      title: 'Send the revised quote', description: 'Include the AMC line.', start_at: '2026-12-30 00:00:00', end_at: '2026-12-30 23:59:00', all_day: true, visibility: 'PUBLIC',
      linked_type: 'ORGANIZATION', linked_id: '135', token: 'test-token', sub_institute_id: '1', syear: '2026',
    })
    assert.ok(!('owner_id' in (s.writes()[0].body as object)), 'created for the caller: no owner is named')
    assert.deepEqual(s.created, ['Task added.'])
    assert.equal(s.closed.length, 1)
    s.restore()
  })

  it('posts a 30-minute event from the time when "Set a time" is on, and keeps Private private', async () => {
    const s = await mountModal({}, { mode: 'task' })
    await s.type(s.k.one('#event-title') as HTMLElement, 'Call the principal')
    await s.k.click(s.k.one('#task-with-time')!)
    await s.k.tick(10)
    await s.k.click(s.k.one('#event-private')!)
    await s.k.tick(10)
    await s.k.click(s.button('Add task')!)
    await s.k.tick(60)

    const body = s.writes()[0].body as Record<string, unknown>
    assert.equal(body.start_at, '2026-12-28 09:00:00', 'the time picker starts on 09:00')
    assert.equal(body.end_at, '2026-12-28 09:30:00')
    assert.equal(body.all_day, false)
    assert.equal(body.visibility, 'PRIVATE')
    assert.ok(!('description' in body), 'no notes, no description')
    s.restore()
  })

  it('cannot be added without a title or without a due date, and says what the server refused in the words of a task', async () => {
    const s = await mountModal({ refuse: 'The linked record was not found.' }, { mode: 'task' })
    assert.equal(s.button('Add task')!.disabled, true, 'no title yet')
    await s.type(s.k.one('#event-title') as HTMLElement, 'Chase the PO')
    assert.equal(s.button('Add task')!.disabled, false)
    await s.type(s.k.one('#task-due-date') as HTMLElement, '')
    assert.equal(s.button('Add task')!.disabled, true, 'no due date')
    await s.type(s.k.one('#task-due-date') as HTMLElement, '2026-12-29')
    await s.k.click(s.button('Add task')!)
    await s.k.tick(60)
    assert.ok(s.dialog()!.textContent!.includes('The linked record was not found.'))
    assert.deepEqual(s.created, [], 'nothing was reported as added')
    assert.equal(s.closed.length, 0, 'and the form stays open for another try')
    s.restore()
  })
})

// ── the Schedule tab ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

async function openTab(world: World) {
  const s = await open(world)
  const { CrmScheduleTab } = await import('../../components/domain/crm/crm-schedule-tab')
  await s.mount(s.k.h(CrmScheduleTab, { linkedType: 'ORGANIZATION', linkedId: '135', recordLabel: 'Hillcrest Academy' } as never), 80)
  const row = (id: number) => s.k.one(`[data-schedule-row="${id}"]`)
  const reads = () => s.calls.filter((c) => c.method === 'GET' && /\/task-management\/calendar\/events\/linked\//.test(c.path))
  return { ...s, row, reads }
}

describe('the Schedule tab of a record', () => {
  afterEach(async () => { await disposeAll() })

  it('has two buttons, "Add task" and "Schedule meeting/call", and each opens its own form', async () => {
    const s = await openTab({ events: [event(1)] })
    assert.ok(s.button('Add task') && s.button('Schedule meeting/call'))
    assert.equal(s.button('Schedule'), undefined, 'the one button it had is now two')

    await s.k.click(s.button('Add task')!)
    await s.k.tick(40)
    assert.ok(s.dialog()!.textContent!.includes('A task for you, about this record.'), 'the task form')
    assert.ok(s.k.one('#task-due-date'))
    await s.k.press('Escape')
    await s.k.tick(40)

    await s.k.click(s.button('Schedule meeting/call')!)
    await s.k.tick(40)
    assert.ok(s.dialog()!.textContent!.includes('New Event'), 'the event form')
    assert.equal(s.k.one('#task-due-date'), null)
    s.restore()
  })

  it('offers both on a record with nothing scheduled yet', async () => {
    const s = await openTab({ events: [] })
    assert.ok(s.k.bodyText().includes('Nothing scheduled yet'))
    const buttons = s.k.all('button').map((b) => b.textContent?.trim())
    assert.equal(buttons.filter((t) => t === 'Add task').length, 2, 'in the header and in the empty state')
    assert.equal(buttons.filter((t) => t === 'Schedule meeting/call').length, 2)
    s.restore()
  })

  it('reads the list again after a task was added, and the new event is a row like any other', async () => {
    const world: World = { events: [] }
    const s = await openTab(world)
    assert.equal(s.reads().length, 1)
    await s.k.click(s.button('Add task')!)   // the first of them: the header's
    await s.k.tick(40)
    await s.type(s.k.one('#event-title') as HTMLElement, 'Send the quote')
    world.events = [event(7, { title: 'Send the quote', all_day: true })]
    await s.k.click(s.k.all('[role="dialog"] button').find((b) => b.textContent?.trim() === 'Add task') as HTMLElement)
    await s.k.tick(80)
    assert.equal(s.reads().length, 2, 'the tab read the list again')
    assert.ok(s.row(7), 'and shows the new row')
    assert.equal(s.dialog(), null, 'the form closed')
    s.restore()
  })

  it('says "Task in My Tasks" on an event that already has its task, and links it, for the person it is in the list of', async () => {
    const s = await openTab({ events: [event(1, { task_id: '31', owner_id: '2' }), event(2), event(3, { task_id: '44', owner_id: '9' })] })
    const link = s.row(1)!.querySelector('a[data-task-link]') as HTMLAnchorElement
    assert.equal(link.textContent, 'Task in My Tasks')
    assert.equal(link.getAttribute('href'), `${MY_TASKS}?task=31`)
    assert.equal(s.row(2)!.querySelector('[data-task-link], [data-task-badge]'), null, 'an event with no task says nothing')
    assert.equal(s.row(3)!.querySelector('a'), null, 'somebody else\'s task is not offered as a link')
    assert.equal(s.row(3)!.querySelector('[data-task-badge]')!.textContent, 'Task in the owner’s My Tasks')
    s.restore()
  })

  it('says it without a link when the person has no My Tasks screen, and still lets the row open the event', async () => {
    const noMyTasks = [{ id: 199, label: 'Sales & Marketing', icon: null, access_link: '/module/crm', page_type: null, sort_order: 1, parent_id: null, children: [] }]
    const s = await openTab({ events: [event(1, { task_id: '31' })], menu: noMyTasks })
    assert.equal(s.row(1)!.querySelector('a'), null)
    assert.equal(s.row(1)!.querySelector('[data-task-badge]')!.textContent, 'Task in My Tasks')
    assert.ok(s.row(1)!.querySelector('button'), 'the row is still a button that opens the event')
    s.restore()
  })
})

// ── the Activity timeline of a lead ──────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the Activity timeline of a lead', () => {
  afterEach(async () => { await disposeAll() })

  it('has the two buttons and says "Task in My Tasks" on an event that has its task', async () => {
    const s = await open({
      events: [
        event(1, { linked_type: 'LEAD', linked_id: '41', task_id: '31' }),
        event(2, { linked_type: 'LEAD', linked_id: '41', start_at: '2026-12-20 10:00:00' }),
        event(3, { linked_type: 'LEAD', linked_id: '41', start_at: '2026-12-18 10:00:00', task_id: '44', owner_id: '9' }),
      ],
    })
    const { getLaravelContext } = await import('../../lib/laravel-context')
    const { CrmActivityTimeline } = await import('../../components/domain/crm/crm-activity-timeline')
    await s.mount(s.k.h(CrmActivityTimeline, { entityType: 'lead', entityId: '41', context: getLaravelContext() } as never), 80)

    assert.ok(s.button('Add task') && s.button('Schedule meeting/call'))
    assert.equal(s.button('Schedule'), undefined)
    const link = s.k.one('a[data-task-link]') as HTMLAnchorElement
    assert.equal(link.getAttribute('href'), `${MY_TASKS}?task=31`)
    assert.equal(s.k.all('a[data-task-link]').length, 1, 'only your own task is a link')
    assert.deepEqual(s.k.all('[data-task-badge]').map((b) => b.textContent), ['Task in the owner’s My Tasks'], 'a task of somebody else is said to exist, and not offered')
    assert.equal(s.k.all('[data-task-link], [data-task-badge]').length, 2, 'the event with no task says nothing')

    await s.k.click(s.button('Add task')!)
    await s.k.tick(40)
    assert.ok(s.k.one('#task-due-date'), 'the task form opens')
    s.restore()
  })
})
