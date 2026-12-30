import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { h } from '../scaffolds/h'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * THE SCREENS THAT OPEN THE ASSIGN TASK FORM TO CREATE A TASK, AND WHO IS OFFERED THEM (30 Dec 2026): the Task Management Dashboard ("Assign Task" and "Assign" on a backlog item), the Task Calendar
 * ("Assign Task") and a project's backlog ("Assign"). Role and Permissions decides (lib/task/create-right.ts): the server's word (`GET /task-management/create-right`), and when the server has not said, the
 * menu the person already holds. The dashboard is mounted for real (real component, real hook, real service client; only the network is replaced). The calendar and the project screen need a whole
 * calendar and a whole project to mount, so what has to hold there is small and is checked in the files themselves, like lib/intelligence-center/dashboard-wiring.test.ts does for the dashboards.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const SESSION = { token: 'test-token', sub_institute_id: 1, user_id: 2, user_profile_id: 16, syear: '2026' }
const RIGHT_PATH = '/task-management/create-right'

/** What the server says about the right: a word, nothing (an older server answers 200 with no field), or a failure. */
type Word = boolean | 'silent' | 'fails'

const EMPTY_WORKSPACE = {
  tasks: [],
  summary: {
    active: 0, pending_review: 0, blocked_overdue: 0, completed_this_month: 0,
    quick: { mine: 0, overdue: 0, due_today: 0, due_week: 0, unassigned: 0, approved_review: 0, sent_back: 0 },
    by_status: { PENDING: 0, 'IN-PROGRESS': 0, 'ON HOLD': 0, COMPLETED: 0 }, by_priority: [], extension_pending: 0,
  },
  pagination: { current_page: 1, last_page: 1, per_page: 25, total: 0 },
  filters: { statuses: [], priorities: [], users: [], status_options: [], priority_options: [] },
}

const responder = (word: Word) => (call: Call) => {
  if (call.path.endsWith('/task-management/calendar/reminders/due')) return { status: 1, message: 'ok', data: { reminders: [] } }
  if (call.method === 'GET' && call.path.endsWith(RIGHT_PATH)) {
    if (word === 'fails') return { __status: 500, status: 0, message: 'SQLSTATE hidden detail' }
    if (word === 'silent') return { status: 1, data: {} }
    return { status: 1, data: { can_create: word } }
  }
  if (call.method === 'GET' && call.path.endsWith('/task-management/workspace')) return { status: 1, message: 'ok', data: EMPTY_WORKSPACE }
  return undefined
}

async function mountDashboard(word: Word, role?: string) {
  const screen = await screenKit({ pathname: '/module/task-management', respond: responder(word) })
  active = screen
  screen.k.w.localStorage.setItem('userData', JSON.stringify(SESSION))
  const { TaskWorkspace } = await import('../../components/domain/task/task-workspace')
  // `require`, as the screen kit does: the screen must read the very context object this file provides.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  const element = h(TaskWorkspace as never, {} as never)
  await screen.mount(role ? h(AuthContext.Provider, { value: { user: { id: '2', role } } as never }, element) : element, 160)

  const buttons = (label: string) => screen.k.all('button').filter((button) => textOf(button).trim() === label)

  return { screen, assign: () => buttons('Assign Task'), backlog: () => buttons('Add to Backlog'), asked: () => screen.to(RIGHT_PATH) }
}

describe('the Task Management Dashboard: "Assign Task"', () => {
  it('is offered to a person the server says may create a task, beside "Add to Backlog"', async () => {
    const page = await mountDashboard(true, 'hr_manager')

    assert.equal(page.assign().length, 1)
    assert.equal(page.backlog().length, 1)
  })

  it('is not offered to a person the server says may not, and "Add to Backlog" (not a task) stays', async () => {
    const page = await mountDashboard(false, 'hr_manager')

    assert.equal(page.assign().length, 0)
    assert.equal(page.backlog().length, 1, 'a note on a notepad is not a task')
  })

  it('follows the server\'s no even for an administrator (its administrator bypass is switched off)', async () => {
    const page = await mountDashboard(false, 'administrator')

    assert.equal(page.assign().length, 0)
  })

  it('follows the server\'s yes over the menu: a person whose menu has no Add on the dashboard is offered it when Add is ticked for them', async () => {
    const page = await mountDashboard(true)

    assert.equal(page.assign().length, 1)
  })

  it('asks the server once, and nothing about who is asking: the person is the token\'s', async () => {
    const page = await mountDashboard(true, 'hr_manager')

    assert.equal(page.asked().length, 1)
    assert.equal(page.asked()[0].query.toString(), '', 'no user, no organisation in the address')
  })

  it('when the server did not say (an older server), offers it to an administrator and to nobody else', async () => {
    const admin = await mountDashboard('silent', 'administrator')
    assert.equal(admin.assign().length, 1)
    await disposeAll()
    active?.restore()

    const hr = await mountDashboard('silent', 'hr_manager')
    assert.equal(hr.assign().length, 0)
  })

  it('when the question fails, decides the same way from the menu, and never shows the server\'s words', async () => {
    const admin = await mountDashboard('fails', 'administrator')
    assert.equal(admin.assign().length, 1, 'a failed question never takes the button from an administrator')
    assert.doesNotMatch(textOf(admin.screen.k.w.document.body), /SQLSTATE/)
    await disposeAll()
    active?.restore()

    const other = await mountDashboard('fails', 'hr_manager')
    assert.equal(other.assign().length, 0)
    assert.doesNotMatch(textOf(other.screen.k.w.document.body), /SQLSTATE/)
  })
})

describe('where the buttons are wired (read from the files)', () => {
  const ROOT = join(__dirname, '..', '..')

  /** The file's code with its block comments (JSX ones included) and whole-line comments removed, so a sentence that names a control is not counted as the control. */
  function code(relative: string): string {
    const source = readFileSync(join(ROOT, relative), 'utf8').replace(/\r\n/g, '\n')
    return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  }

  const count = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).length

  it('the dashboard asks the hook once, and both its "Assign Task" button and the backlog\'s "Assign" are behind it', () => {
    const source = code('components/domain/task/task-workspace.tsx')

    assert.equal(count(source, /useMayCreateTask\(\)/g), 1)
    assert.equal(count(source, /setCreateOpen\(true\)/g), 1, 'one way to open the form to create')
    assert.match(source, /\{mayCreate && <Button onClick=\{\(\) => setCreateOpen\(true\)\}>/)
    assert.equal(count(source, /onAssign=/g), 1)
    assert.match(source, /onAssign=\{mayCreate \? \(item\) => setPromoting\(item\) : undefined\}/)
  })

  it('the calendar\'s "Assign Task" is behind the hook, and "Add Task" (always for oneself) and "Add Event" are not', () => {
    const source = code('components/domain/task/task-calendar-view.tsx')

    assert.equal(count(source, /useMayCreateTask\(\)/g), 1)
    assert.equal(count(source, /setAssignTaskOpen\(true\)/g), 1)
    assert.match(source, /\{mayCreate && \(\s*<Button variant="outline" onClick=\{\(\) => setAssignTaskOpen\(true\)\}>/)
    assert.match(source, /setSelfTaskOpen\(true\)/, 'the self-assigned Add Task is still there')
    assert.doesNotMatch(source, /mayCreate[^\n]*setSelfTaskOpen/, 'and it is not behind the right')
  })

  it('a project\'s backlog "Assign" is behind the hook, and the hook is above the screen\'s early return', () => {
    const source = code('components/domain/task/project-detail-view.tsx')

    assert.equal(count(source, /useMayCreateTask\(\)/g), 1)
    assert.equal(count(source, /onAssign=/g), 1)
    assert.match(source, /onAssign=\{mayCreate \? \(item\) => setAssignSeed\(item\) : undefined\}/)
    assert.ok(source.indexOf('useMayCreateTask()') < source.indexOf('if (loading) return'), 'a hook after an early return breaks the rules of hooks')
  })

  it('the person\'s own quick add and the edit form do not ask: they are not the right', () => {
    for (const relative of ['components/domain/task/my-tasks-view.tsx', 'components/domain/task/quick-add-task-bar.tsx', 'components/domain/task/self-task-entry-modal.tsx', 'components/domain/task/task-detail/task-detail-panel.tsx']) {
      assert.doesNotMatch(code(relative), /useMayCreateTask|mayCreateTask/, relative)
    }
  })

  it('the hook asks the one endpoint, once, keeps the answer half a minute and does not retry', () => {
    const source = code('components/domain/task/use-may-create-task.ts')

    assert.match(source, /taskCreateRightService\.get\(\)/)
    assert.match(source, /staleTime: 30_000/)
    assert.match(source, /retry: false/)
    assert.match(source, /enabled: isLaravelContextReady\(context\)/)
    assert.match(source, /serverSays: answer\.data \?\? null/)
  })
})
