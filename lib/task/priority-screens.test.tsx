import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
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

/*
 * AFTER A RENAME. The organisation has called Urgent "P1" and Low "Whenever" (Master setup > Task priorities and deadlines) and has added "Escalated" of its own. The server sends each
 * priority as its stored KEY (`name`) and the word to print (`label`). Every screen prints the word and keeps the key in every value it holds, filters by and sends.
 */
const RENAMED = [
  option('Urgent', 5, { sla_hours: 4, color: '#7E22CE', label: 'P1' }),
  option('High', 10, { color: '#EB1414', label: 'High' }),
  option('Medium', 20, { color: '#F59F0A', label: 'Medium' }),
  option('Low', 30, { color: '#21C45D', label: 'Whenever' }),
  option('Escalated', 40, { id: '7', is_system: false, color: '#0F766E', label: 'Escalated' }),
  option('Retired', 50, { id: '8', is_system: false, active: false, label: 'Retired' }),
]

const WORDS = ['P1', 'High', 'Medium', 'Whenever', 'Escalated']
const KEYS = ['Urgent', 'High', 'Medium', 'Low', 'Escalated']

describe('the Create Task form after a rename', () => {
  const open = (respond: Responder) =>
    mountScreen(() => import('../../components/domain/task/create-task-modal'), 'CreateTaskModal', { isOpen: true, onClose: () => {} }, respond)

  const buttons = (screen: Awaited<ReturnType<typeof open>>) => screen.k.all('[role="group"][aria-label="Task priority"] button') as HTMLButtonElement[]

  it('shows the organisation’s words, in the server’s order, and not a priority that is switched off', async () => {
    const screen = await open(priorities(RENAMED))
    assert.deepEqual(buttons(screen).map(textOf), WORDS)
    assert.deepEqual(buttons(screen).map((button) => button.getAttribute('aria-pressed')), ['false', 'false', 'true', 'false', 'false'], 'it still starts on Medium')
  })

  it('asks the server for the due date by the KEY of the word that was pressed, never the word', async () => {
    const screen = await open(priorities(RENAMED))
    const p1 = buttons(screen).find((button) => textOf(button) === 'P1')
    assert.ok(p1, 'P1 is offered')
    await screen.k.click(p1)
    await screen.k.tick(60)

    assert.equal(p1.getAttribute('aria-pressed'), 'true')
    const asked = screen.to('/task-management/sla-default')
    assert.equal(asked.length, 1)
    assert.equal(asked[0].query.get('priority'), 'Urgent')

    const whenever = buttons(screen).find((button) => textOf(button) === 'Whenever')
    assert.ok(whenever, 'Whenever is offered')
    await screen.k.click(whenever)
    await screen.k.tick(60)
    assert.equal(screen.to('/task-management/sla-default').at(-1)?.query.get('priority'), 'Low')
  })

  it('reads and sends keys only: the form never looks a label up', () => {
    const source = readFileSync(join(process.cwd(), 'components', 'domain', 'task', 'create-task-modal.tsx'), 'utf8')
    assert.doesNotMatch(source, /priorityLabel|usePriorityText|usePriorityLabels|optionLabel|choice\.label/, 'a label is for reading: nothing in the form that is saved or posted can come from one')
    // The browser no longer posts the task to an outside address at all (S1, 30 Dec 2026: it used to send the held key, among the title, description, assignees, KRA and KPI, to an n8n test URL).
    assert.doesNotMatch(source, /sendAssignmentWebhook|webhook-test|n8n\.triz/, 'nothing in the form posts the task to an outside address')
    assert.match(source, /priority, repeatDays: send\.repeatDays, dueDate: send\.dueDate/, 'and so does the save, beside the repeat and the date that lib/task/create-repeat.ts decides')
    // A saved template keeps the KEY too (Chain C2 / W9): the held `priority` goes in as it is, never as a word read from the choices.
    const template = source.slice(source.indexOf('const templatePayload = '), source.indexOf('  function close() {'))
    assert.ok(template.length > 100, 'the template payload was found')
    assert.match(template, /title, description, priority, kra, kpa/, 'a template keeps the held priority key')
    assert.doesNotMatch(template, /priority:/, 'and nothing replaces it with another value')
  })
})

describe('the job-role bulk panel', () => {
  const rows = () => ({}) as Record<string, never>

  async function mountPanel(extra: Record<string, unknown>, changes: unknown[] = []) {
    const screen = await screenKit({ pathname: '/module/task-management' })
    active = screen
    const { BulkRoleTaskPanel } = await import('../../components/domain/task/bulk-role-task-panel')
    await screen.mount(screen.k.h(BulkRoleTaskPanel, {
      suggestions: ['Check the stock'], rows: rows(), onRowsChange: (next: unknown) => { changes.push(next) }, selected: ['Check the stock'], onSelectedChange: () => {},
      observers: [], defaultObserverId: '', onCancel: () => {}, ...extra,
    } as never), 40)

    return screen
  }

  const select = (screen: Awaited<ReturnType<typeof mountPanel>>) => screen.k.one('select[aria-label="Priority for Check the stock"]') as HTMLSelectElement

  it('offers Urgent and the organisation’s own word, showing each word and holding each key', async () => {
    const { priorityChoices } = await import('./priority-choices')
    const screen = await mountPanel({ priorities: priorityChoices(RENAMED) })
    const options = Array.from(select(screen).querySelectorAll('option')) as HTMLOptionElement[]

    assert.deepEqual(options.map(textOf), WORDS)
    assert.deepEqual(options.map((entry) => entry.value), KEYS, 'the value of every option is the key')
    assert.equal(select(screen).value, 'Medium')
  })

  it('puts the KEY in the row when a word is picked', async () => {
    const { priorityChoices } = await import('./priority-choices')
    const { choose } = await import('../fields/dom-helpers')
    const changes: Array<Record<string, { priority: string }>> = []
    const screen = await mountPanel({ priorities: priorityChoices(RENAMED) }, changes)

    await choose(screen.k, select(screen), 'Urgent')
    assert.equal(changes.at(-1)?.['Check the stock'].priority, 'Urgent')
    assert.notEqual(changes.at(-1)?.['Check the stock'].priority, 'P1')
  })

  it('offers the three the server has always had when it is given no list', async () => {
    const screen = await mountPanel({})
    assert.deepEqual((Array.from(select(screen).querySelectorAll('option')) as HTMLOptionElement[]).map(textOf), ['High', 'Medium', 'Low'])
  })
})

describe('My Tasks after a rename', () => {
  const MY_TASK = {
    id: '31', title: 'Print the badges', description: '', assignee: 'Priya Shah', assignee_id: '5', owner: 'Ravi Nair', owner_id: '6', department: 'Admin', status: 'PENDING', status_label: null,
    priority: 'Urgent', task_type: 'Urgent', due_date: '2026-12-30', remarks: null, recurrence_id: null, visibility: 'PUBLIC', created_at: null, updated_at: null,
  }

  const mine = (call: Call) => {
    if (call.method === 'GET' && call.path.endsWith('/task-management/my-tasks')) {
      return {
        status: 1,
        message: 'ok',
        data: {
          tasks: [MY_TASK],
          summary: { due_today: 0, on_hold: 0, in_progress: 0, completed_this_month: 0 },
          pagination: { current_page: 1, last_page: 1, per_page: 20, total: 1 },
          filters: { statuses: [], priorities: KEYS, status_options: [], priority_options: RENAMED },
        },
      }
    }

    return undefined
  }

  const open = () => mountScreen(() => import('../../components/domain/task/my-tasks-view'), 'MyTasksView', {}, mine)

  async function listed(screen: Awaited<ReturnType<typeof open>>): Promise<string[]> {
    const trigger = screen.k.all('[role="combobox"]').find((element) => textOf(element) === 'All Priorities')
    assert.ok(trigger, 'the priority filter is drawn')
    await screen.k.click(trigger)
    await screen.k.tick(40)

    return screen.k.all('[role="listbox"] [role="option"]').map(textOf)
  }

  it('lists the words in the filter, and asks the server for the key of the one that is picked', async () => {
    const screen = await open()
    assert.deepEqual(await listed(screen), ['All Priorities', ...WORDS])

    const p1 = screen.k.all('[role="listbox"] [role="option"]').find((element) => textOf(element) === 'P1')
    assert.ok(p1, 'P1 is an option')
    await screen.k.act(async () => { p1.dispatchEvent(new screen.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await screen.k.tick(80)

    assert.equal(screen.to('/task-management/my-tasks').at(-1)?.query.get('priority'), 'Urgent')
  })

  it('prints the word on the task, in Urgent’s own colour', async () => {
    const screen = await open()
    const badges = screen.k.all('span.rounded-full').filter((element) => /border-purple-800/.test(element.className))

    assert.ok(badges.length > 0, 'the task carries a badge in Urgent’s colour')
    assert.deepEqual([...new Set(badges.map(textOf))], ['P1'])
    assert.ok(!screen.k.bodyText().includes('Urgent'), 'the stored word is not printed anywhere on the page')
  })
})

describe('the backlog after a rename', () => {
  const BACKLOG_ITEM = {
    id: '12', title: 'Post the offer on social media', notes: null, type: 'ROUTINE', priority: 'Urgent', status: 'OPEN', rank: 0,
    project_id: null, workstream_id: null, task_id: null, project_name: null, project_code: null, workstream_name: null, task_title: null, task_status: null,
    created_at: '2026-12-01 10:00:00', updated_at: '2026-12-01 10:00:00',
  }

  const backlog = (call: Call) => {
    if (call.method === 'GET' && call.path.endsWith('/task-management/backlog')) {
      return { status: 1, message: 'ok', data: { items: [BACKLOG_ITEM], options: { types: ['NEW', 'FIX', 'IMPROVE', 'SETUP', 'ROUTINE', 'REQUEST'], priorities: KEYS, priority_options: RENAMED, statuses: ['OPEN', 'ASSIGNED', 'DONE', 'DROPPED'] } } }
    }
    if (call.method === 'POST' && call.path.endsWith('/task-management/backlog')) return { status: 1, message: 'Added.', data: { id: '13' } }
    if (call.path.includes('/field-settings/resolve/')) return { success: true, message: 'ok', data: { entity: 'task_management_backlog_items', surface: 'create', can_manage: false, fields: [] } }

    return undefined
  }

  const open = () => mountScreen(() => import('../../components/domain/task/backlog-board'), 'BacklogBoard', { projectId: null, autoOpenAdd: true }, backlog)

  it('offers the words and posts the key of the one that is picked', async () => {
    const { typeInto } = await import('../fields/dom-helpers')
    const screen = await open()
    const trigger = screen.k.all('[role="dialog"] [role="combobox"]').find((element) => textOf(element) === 'Medium')
    assert.ok(trigger, 'the priority choice is in the dialog')
    await screen.k.click(trigger)
    await screen.k.tick(40)

    const listed = screen.k.all('[role="listbox"] [role="option"]')
    assert.deepEqual(listed.map(textOf), WORDS)
    const p1 = listed.find((element) => textOf(element) === 'P1')
    assert.ok(p1, 'P1 is an option')
    await screen.k.act(async () => { p1.dispatchEvent(new screen.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await screen.k.tick(60)

    await typeInto(screen.k, screen.k.one('[role="dialog"] input') as Element, 'Order more chairs')
    const add = screen.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Add to backlog')
    assert.ok(add, 'the save button is drawn')
    await screen.k.click(add)
    await screen.k.tick(80)

    const posted = screen.calls.find((call) => call.method === 'POST' && call.path.endsWith('/task-management/backlog'))
    assert.ok(posted, 'the item was posted')
    assert.equal((posted.body as { priority?: string }).priority, 'Urgent')
  })

  it('prints the word on the item', async () => {
    const screen = await open()
    const badges = screen.k.all('span.rounded-full').filter((element) => /border-purple-800/.test(element.className))
    assert.ok(badges.length > 0)
    assert.ok(badges.every((badge) => textOf(badge) === 'P1'))
  })
})

describe('the board by priority after a rename', () => {
  const task = (id: string, priority: string | null) => ({
    id, title: `Task ${id}`, description: '', project_id: null, project: '', department_id: null, department: '', assignee_id: '5', assignee: 'Priya Shah', owner_id: null, owner: '',
    status: 'PENDING', status_label: null, priority, due_date: '2026-12-30', time_start: null, time_end: null, remarks: null, recurrence_id: null, approved: false, approved_on: null,
    approve_status: null, approve_remarks: null, created_at: null, updated_at: null, attachment: null, source: null,
  })

  const workspace = (tasks: unknown[]) => (call: Call) => {
    if (call.method === 'GET' && call.path.endsWith('/task-management/workspace')) {
      return {
        status: 1,
        message: 'ok',
        data: {
          tasks,
          summary: {
            active: tasks.length, pending_review: 0, blocked_overdue: 0, completed_this_month: 0,
            quick: { mine: 0, overdue: 0, due_today: 0, due_week: 0, unassigned: 0, approved_review: 0, sent_back: 0 },
            by_status: { PENDING: tasks.length, 'IN-PROGRESS': 0, 'ON HOLD': 0, COMPLETED: 0 }, by_priority: [{ priority: 'Urgent', count: 2 }, { priority: 'Low', count: 1 }], extension_pending: 0,
          },
          pagination: { current_page: 1, last_page: 1, per_page: 25, total: tasks.length },
          filters: { statuses: [], priorities: KEYS, users: [], status_options: [], priority_options: RENAMED },
        },
      }
    }

    return undefined
  }

  const open = (tasks: unknown[]) => mountScreen(() => import('../../components/domain/task/task-workspace'), 'TaskWorkspace', {}, workspace(tasks))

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

  it('has a column for each word, and a task lands in the column of its KEY', async () => {
    const screen = await open([task('1', 'Urgent'), task('2', 'Low'), task('3', 'Low')])
    await byPriority(screen)

    const headings = screen.k.all('section header h3').map(textOf)
    assert.deepEqual(headings.slice(0, 5), WORDS)
    assert.equal(headings.at(-1), 'No Priority')

    const columns = screen.k.all('section')
    const columnOf = (heading: string) => columns.find((column) => textOf(column.querySelector('header h3')) === heading)
    assert.ok(columnOf('P1')?.querySelector('[data-task-open="1"]'), 'the Urgent task is in the P1 column')
    assert.ok(columnOf('Whenever')?.querySelector('[data-task-open="2"]'), 'a Low task is in the Whenever column')
    assert.ok(columnOf('Whenever')?.querySelector('[data-task-open="3"]'))
    assert.equal(columnOf('No Priority')?.querySelectorAll('[data-task-open]').length, 0)

    const urgent = screen.k.one('[data-task-open="1"]') as HTMLElement
    assert.match(urgent.className, /border-t-purple-700/, 'the card edge follows the key, not the word')
  })

  it('prints the word on the task in the list, in Urgent’s colour', async () => {
    const screen = await open([task('1', 'Urgent'), task('2', 'Low')])
    const badges = screen.k.all('span.rounded-full').filter((element) => /border-(purple-800|success)/.test(element.className))

    assert.deepEqual([...new Set(badges.map(textOf))].sort(), ['P1', 'Whenever'])
    assert.ok(badges.some((badge) => textOf(badge) === 'P1' && /border-purple-800/.test(badge.className)), 'P1 is in Urgent’s purple')
    assert.ok(badges.some((badge) => textOf(badge) === 'Whenever' && /border-success/.test(badge.className)), 'Whenever is in Low’s green')
  })
})

describe('Priority Management after a rename', () => {
  const open = (respond: Responder) => mountScreen(() => import('../../components/domain/task/tm-priority-management'), 'TmPriorityManagement', {}, respond)

  it('shows the word of each of the four, says what is stored, and still lists them as read-only system levels', async () => {
    const screen = await open(priorities(RENAMED))
    const rows = screen.k.all('p.text-sm.font-bold').map(textOf)
    assert.deepEqual(rows.slice(0, 4), ['P1', 'High', 'Medium', 'Whenever'])
    assert.match(textOf(screen.k.one('h1')?.parentElement?.parentElement), /The hours for Urgent, High, Medium and Low are set in Master setup, under Task priorities and deadlines\./)
    assert.match(textOf(screen.k.one('h1')?.parentElement?.parentElement), /The word each of the four goes by is set there too\./)
    assert.match(screen.k.bodyText(), /SLA 4h · stored as Urgent/)
    assert.match(screen.k.bodyText(), /No SLA · stored as Low/)
    assert.equal(screen.k.all('span').filter((element) => textOf(element) === 'System').length, 4)
    assert.equal(screen.k.all('button').filter((button) => textOf(button) === 'Edit').length, 2, 'the four are still not editable here')
  })

  it('names a level as it always did when the server sends no label', async () => {
    const screen = await open(priorities(OFFERED))
    assert.deepEqual(screen.k.all('p.text-sm.font-bold').map(textOf).slice(0, 4), ['Urgent', 'High', 'Medium', 'Low'])
    assert.ok(!/stored as/.test(screen.k.bodyText()))
  })
})
