import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * The task screens and the priority list. The real screens, the real task service client and the real fake-browser; only the network is replaced. What is checked is that the
 * choices come from what the server sends (Urgent, High, Medium, Low, then the organisation's own), in the server's order, and that the three the server has always had are what a
 * screen falls back to when the server has said nothing. Nothing here works out a due date: the server fills it in.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const option = (name: string, sort_order: number, over: Record<string, unknown> = {}) => ({
  id: null, name, sort_order, sla_hours: null, color: null, is_system: true, active: true, ...over,
})

/** What the server sends once the organisation has the four levels and one of its own, and one it has switched off. */
const OFFERED = [
  option('Urgent', 5, { sla_hours: 4, color: '#7E22CE' }),
  option('High', 10, { color: '#EB1414' }),
  option('Medium', 20, { color: '#F59F0A' }),
  option('Low', 30, { color: '#21C45D' }),
  option('Escalated', 40, { id: '7', is_system: false, color: '#0F766E' }),
  option('Retired', 50, { id: '8', is_system: false, active: false }),
]

const NAMES = ['Urgent', 'High', 'Medium', 'Low', 'Escalated']

const SESSION = { token: 'test-token', sub_institute_id: 1, user_id: 2, user_profile_id: 16, syear: '2026' }

type Responder = (call: Call) => unknown

/** Every task screen shows the due-reminders toast, which reads its own list: it has none to show. */
const withReminders = (respond: Responder): Responder => (call) =>
  call.path.endsWith('/task-management/calendar/reminders/due') ? { status: 1, message: 'ok', data: { reminders: [] } } : respond(call)

async function mountScreen(importer: () => Promise<Record<string, unknown>>, name: string, props: Record<string, unknown>, respond: Responder, search = '') {
  const screen = await screenKit({ pathname: '/module/task-management', search, respond: withReminders(respond) })
  active = screen
  screen.k.w.localStorage.setItem('userData', JSON.stringify(SESSION))
  const loaded = await importer()
  await screen.mount(screen.k.h(loaded[name] as never, props as never), 160)

  return screen
}

const priorities = (offered: unknown) => (call: Call) => (call.method === 'GET' && call.path.endsWith('/task-management/priorities') ? { status: 1, message: 'ok', data: { priorities: offered } } : undefined)

describe('the Create Task form', () => {
  const open = (respond: Responder) =>
    mountScreen(() => import('../../components/domain/task/create-task-modal'), 'CreateTaskModal', { isOpen: true, onClose: () => {} }, respond)

  const buttons = (screen: Awaited<ReturnType<typeof open>>) => screen.k.all('[role="group"][aria-label="Task priority"] button') as HTMLButtonElement[]

  it('offers the priorities the server sends, Urgent first, and not one that is switched off', async () => {
    const screen = await open(priorities(OFFERED))
    assert.deepEqual(buttons(screen).map(textOf), NAMES)
    assert.equal(screen.to('/task-management/priorities').length, 1, 'the list is read once')
  })

  it('starts on Medium, and a click picks another, one at a time', async () => {
    const screen = await open(priorities(OFFERED))
    assert.deepEqual(buttons(screen).map((button) => button.getAttribute('aria-pressed')), ['false', 'false', 'true', 'false', 'false'])

    await screen.k.click(buttons(screen)[0])
    assert.deepEqual(buttons(screen).map((button) => button.getAttribute('aria-pressed')), ['true', 'false', 'false', 'false', 'false'], 'Urgent is the one picked')

    await screen.k.click(buttons(screen)[4])
    assert.deepEqual(buttons(screen).map((button) => button.getAttribute('aria-pressed')), ['false', 'false', 'false', 'false', 'true'], 'a priority the organisation added can be picked too')
  })

  it('draws a priority’s own colour on its dot, and the product’s on a level with none', async () => {
    const screen = await open(priorities([option('Urgent', 5, { color: '#7E22CE' }), option('High', 10), option('Medium', 20), option('Low', 30)]))
    const dots = buttons(screen).map((button) => button.querySelector('span') as HTMLElement)
    assert.match(dots[0].getAttribute('style') ?? '', /#7E22CE|rgb\(126, 34, 206\)/i)
    assert.equal(dots[1].getAttribute('style'), null, 'no colour of its own: the product’s own class draws it')
    assert.match(dots[1].className, /bg-destructive/)
  })

  it('offers the three the server has always had when the list could not be read', async () => {
    const screen = await open((call) => (call.path.endsWith('/task-management/priorities') ? { __status: 500, status: 0, message: 'The server is busy.' } : undefined))
    assert.deepEqual(buttons(screen).map(textOf), ['High', 'Medium', 'Low'])
    assert.deepEqual(buttons(screen).map((button) => button.getAttribute('aria-pressed')), ['false', 'true', 'false'])
  })

  it('has a name for the group, so a screen reader says what the buttons are', async () => {
    const screen = await open(priorities(OFFERED))
    assert.equal(screen.k.all('[role="group"][aria-label="Task priority"]').length, 1)
  })
})

describe('My Tasks', () => {
  const mine = (offered: unknown) => (call: Call) => {
    if (call.method === 'GET' && call.path.endsWith('/task-management/my-tasks')) {
      return {
        status: 1,
        message: 'ok',
        data: {
          tasks: [],
          summary: { due_today: 0, on_hold: 0, in_progress: 0, completed_this_month: 0 },
          pagination: { current_page: 1, last_page: 1, per_page: 20, total: 0 },
          filters: { statuses: [], priorities: ['High', 'Medium', 'Low'], status_options: [], priority_options: offered },
        },
      }
    }

    return undefined
  }

  const open = (respond: Responder) => mountScreen(() => import('../../components/domain/task/my-tasks-view'), 'MyTasksView', {}, respond)

  async function listed(screen: Awaited<ReturnType<typeof open>>): Promise<string[]> {
    const trigger = screen.k.all('[role="combobox"]').find((element) => textOf(element) === 'All Priorities')
    assert.ok(trigger, 'the priority filter is drawn')
    await screen.k.click(trigger)
    await screen.k.tick(40)

    return screen.k.all('[role="listbox"] [role="option"]').map(textOf)
  }

  it('lists the priorities the server sends in the filter, Urgent first', async () => {
    const screen = await open(mine(OFFERED))
    assert.deepEqual(await listed(screen), ['All Priorities', ...NAMES])
  })

  it('asks the server for the one that was picked, by its name', async () => {
    const screen = await open(mine(OFFERED))
    await listed(screen)
    const urgent = screen.k.all('[role="listbox"] [role="option"]').find((element) => textOf(element) === 'Urgent')
    assert.ok(urgent, 'Urgent is an option')
    // The list takes a choice on the pointer going down, as a real one does.
    await screen.k.act(async () => { urgent.dispatchEvent(new screen.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await screen.k.tick(80)

    const asked = screen.to('/task-management/my-tasks').at(-1)
    assert.equal(asked?.query.get('priority'), 'Urgent')
  })

  it('lists the three the server has always had until it has said anything', async () => {
    const screen = await open((call) => (call.path.endsWith('/task-management/my-tasks') ? { __status: 500, status: 0, message: 'The server is busy.' } : undefined))
    assert.deepEqual(await listed(screen), ['All Priorities', 'High', 'Medium', 'Low'])
  })
})

describe('the backlog', () => {
  const BACKLOG_ITEM = {
    id: '12', title: 'Post the offer on social media', notes: null, type: 'ROUTINE', priority: 'Medium', status: 'OPEN', rank: 0,
    project_id: null, workstream_id: null, task_id: null, project_name: null, project_code: null, workstream_name: null, task_title: null, task_status: null,
    created_at: '2026-12-01 10:00:00', updated_at: '2026-12-01 10:00:00',
  }

  const backlog = (names: string[] | undefined) => (call: Call) => {
    if (call.method === 'GET' && call.path.endsWith('/task-management/backlog')) {
      return { status: 1, message: 'ok', data: { items: [BACKLOG_ITEM], options: { types: ['NEW', 'FIX', 'IMPROVE', 'SETUP', 'ROUTINE', 'REQUEST'], ...(names ? { priorities: names } : {}), statuses: ['OPEN', 'ASSIGNED', 'DONE', 'DROPPED'] } } }
    }
    if (call.path.includes('/field-settings/resolve/')) return { success: true, message: 'ok', data: { entity: 'task_management_backlog_items', surface: 'create', can_manage: false, fields: [] } }

    return undefined
  }

  const open = (respond: Responder) => mountScreen(() => import('../../components/domain/task/backlog-board'), 'BacklogBoard', { projectId: null, autoOpenAdd: true }, respond)

  async function listed(screen: Awaited<ReturnType<typeof open>>): Promise<string[]> {
    const trigger = screen.k.all('[role="dialog"] [role="combobox"]').find((element) => textOf(element) === 'Medium')
    assert.ok(trigger, 'the priority choice is in the dialog')
    await screen.k.click(trigger)
    await screen.k.tick(40)

    return screen.k.all('[role="listbox"] [role="option"]').map(textOf)
  }

  it('offers the priorities the server sent with the list, Urgent first', async () => {
    const screen = await open(backlog(['Urgent', 'High', 'Medium', 'Low', 'Escalated']))
    assert.deepEqual(await listed(screen), ['Urgent', 'High', 'Medium', 'Low', 'Escalated'])
  })

  it('offers the three the server has always had when the list names none', async () => {
    const screen = await open(backlog(undefined))
    assert.deepEqual(await listed(screen), ['High', 'Medium', 'Low'])
  })
})

describe('the board by priority', () => {
  const task = (id: string, priority: string | null) => ({
    id, title: `Task ${id}`, description: '', project_id: null, project: '', department_id: null, department: '', assignee_id: '5', assignee: 'Priya Shah', owner_id: null, owner: '',
    status: 'PENDING', status_label: null, priority, due_date: '2026-12-30', time_start: null, time_end: null, remarks: null, recurrence_id: null, approved: false, approved_on: null,
    approve_status: null, approve_remarks: null, created_at: null, updated_at: null, attachment: null, source: null,
  })

  const workspace = (offered: unknown, tasks: unknown[]) => (call: Call) => {
    if (call.method === 'GET' && call.path.endsWith('/task-management/workspace')) {
      return {
        status: 1,
        message: 'ok',
        data: {
          tasks,
          summary: {
            active: tasks.length, pending_review: 0, blocked_overdue: 0, completed_this_month: 0,
            quick: { mine: 0, overdue: 0, due_today: 0, due_week: 0, unassigned: 0, approved_review: 0, sent_back: 0 },
            by_status: { PENDING: tasks.length, 'IN-PROGRESS': 0, 'ON HOLD': 0, COMPLETED: 0 }, by_priority: [], extension_pending: 0,
          },
          pagination: { current_page: 1, last_page: 1, per_page: 25, total: tasks.length },
          filters: { statuses: [], priorities: [], users: [], status_options: [], priority_options: offered },
        },
      }
    }

    return undefined
  }

  const open = (respond: Responder) => mountScreen(() => import('../../components/domain/task/task-workspace'), 'TaskWorkspace', {}, respond)

  async function byPriority(screen: Awaited<ReturnType<typeof open>>) {
    const board = screen.k.all('button').find((button) => button.getAttribute('aria-label') === 'Board layout')
    assert.ok(board, 'the Board layout choice is drawn')
    await screen.k.click(board)
    await screen.k.tick(60)

    const choice = screen.k.all('button').find((button) => textOf(button) === 'priority')
    assert.ok(choice, 'the Group by choice is drawn')
    await screen.k.click(choice)
    await screen.k.tick(60)
  }

  it('has a column for Urgent first, and an Urgent card takes its own colour on its top edge', async () => {
    const screen = await open(workspace(OFFERED, [task('1', 'Urgent'), task('2', 'High'), task('3', null)]))
    await byPriority(screen)

    const headings = screen.k.all('section header h3').map(textOf)
    assert.deepEqual(headings.slice(0, 5), ['Urgent', 'High', 'Medium', 'Low', 'Escalated'], 'the server’s order, Urgent first')
    assert.equal(headings.at(-1), 'No Priority')

    const urgent = screen.k.one('[data-task-open="1"]') as HTMLElement
    assert.match(urgent.getAttribute('style') ?? '', /border-top-color:\s*(#7E22CE|rgb\(126, 34, 206\))/i)
    assert.match(urgent.className, /border-t-purple-700/, 'and the product’s purple where the server gave no colour')
  })

  it('draws an Urgent card in purple when the server gave Urgent no colour, and an unknown priority neutral', async () => {
    const screen = await open(workspace([option('Urgent', 5), option('High', 10), option('Medium', 20), option('Low', 30)], [task('1', 'Urgent'), task('2', 'Mystery')]))
    await byPriority(screen)

    const urgent = screen.k.one('[data-task-open="1"]') as HTMLElement
    assert.equal(urgent.getAttribute('style'), null)
    assert.match(urgent.className, /border-t-purple-700/)
    const mystery = screen.k.one('[data-task-open="2"]') as HTMLElement
    assert.match(mystery.className, /border-t-border/)
    assert.doesNotMatch(mystery.className, /purple/)
  })
})

describe('Priority Management', () => {
  const open = (respond: Responder) => mountScreen(() => import('../../components/domain/task/tm-priority-management'), 'TmPriorityManagement', {}, respond)

  it('lists the four system levels as read-only and points to Master setup for their hours', async () => {
    const screen = await open(priorities(OFFERED))
    const page = textOf(screen.k.one('h1')?.parentElement?.parentElement)

    assert.doesNotMatch(page, /informational for now/i, 'hours are not informational any more')
    assert.match(page, /SLA hours count working hours/)
    assert.match(page, /The hours for Urgent, High, Medium and Low are set in Master setup, under Task priorities and deadlines\./)

    const link = screen.k.all('a').find((anchor) => textOf(anchor) === 'Open Task priorities and deadlines')
    assert.ok(link, 'the line has a link')
    assert.equal(link.getAttribute('href'), '/platform-services/master-setup?area=task.priority_sla')

    const rows = screen.k.all('p.text-sm.font-bold').map(textOf)
    assert.deepEqual(rows.slice(0, 4), ['Urgent', 'High', 'Medium', 'Low'])
    const locks = screen.k.all('span').filter((element) => textOf(element) === 'System')
    assert.equal(locks.length, 4, 'each of the four is a system level')
    const editButtons = screen.k.all('button').filter((button) => textOf(button) === 'Edit')
    assert.equal(editButtons.length, 2, 'only the organisation’s own two (one in use, one switched off) can be edited here, none of the four')
  })

  it('shows the hours the server gives a system level, and that a level has none', async () => {
    const screen = await open(priorities(OFFERED))
    const text = textOf(screen.k.one('h1')?.parentElement?.parentElement?.parentElement)
    assert.match(text, /SLA 4h/)
    assert.match(text, /No SLA/)
  })
})
