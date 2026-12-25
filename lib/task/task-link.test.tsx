import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { myTasksTaskHref, readTaskParam, withoutTaskParam } from './task-link'

/**
 * `?task=<id>` on My Tasks (chain effort W6/W5): the address a ticket's task card and a CRM record's "Task in My Tasks" link to. My Tasks reads it ONCE, opens that task's panel and takes the key
 * out of the address, so a refresh returns to the list. The pure helpers first, then the real screen in the fake browser.
 */

describe('readTaskParam: the task a link asks for', () => {
  it('reads a whole positive number and nothing else', () => {
    assert.equal(readTaskParam('?task=42'), '42')
    assert.equal(readTaskParam('?group=ongoing&task=7'), '7')
    for (const bad of ['', '?task=', '?task=0', '?task=-3', '?task=abc', '?task=42abc', '?task=4.2', '?task=%20', '?tasks=42', '?group=ongoing']) assert.equal(readTaskParam(bad), null, bad)
  })
})

describe('withoutTaskParam: the same address without it', () => {
  it('takes the key out and keeps everything else', () => {
    assert.equal(withoutTaskParam('http://localhost:3000/module/task-management/my-tasks?task=42'), '/module/task-management/my-tasks')
    assert.equal(withoutTaskParam('http://localhost:3000/module/task-management/my-tasks?group=ongoing&task=42#top'), '/module/task-management/my-tasks?group=ongoing#top')
    assert.equal(withoutTaskParam('/module/x?task=1&b=2'), '/module/x?b=2')
  })
})

describe('myTasksTaskHref: where "Open task" goes', () => {
  const base = '/module/task-management/my-tasks'

  it('is My Tasks opened on that task', () => {
    assert.equal(myTasksTaskHref(base, 42), `${base}?task=42`)
    assert.equal(myTasksTaskHref(base, '42'), `${base}?task=42`)
    assert.equal(myTasksTaskHref('/x?view=1', 7), '/x?view=1&task=7')
  })

  it('is nothing for a person who has no My Tasks (the sidebar answers the dashboard), for an address that is not a plain path here, and for an id that is not a whole number', () => {
    for (const route of ['/dashboard', '', null, undefined, '//evil.example/x', 'https://evil.example/x', 'javascript:alert(1)', '/a b', '/a\\b']) assert.equal(myTasksTaskHref(route as never, 42), null, String(route))
    for (const id of [0, '0', '', null, undefined, 'abc', '4x', -1, 1.5]) assert.equal(myTasksTaskHref(base, id as never), null, String(id))
  })
})

// ── the screen ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const SESSION = { token: 'test-token', sub_institute_id: 1, user_id: 2, user_profile_id: 16, syear: '2026' }

const respond = (call: Call): unknown => {
  if (call.path.endsWith('/task-management/calendar/reminders/due')) return { status: 1, message: 'ok', data: { reminders: [] } }
  // The panel that opens is for a task this person may not see: the server answers 404 to the task and to everything the panel reads about it. That the panel ASKED is what is under test.
  if (call.method === 'GET' && /\/task-management\/(my-tasks\/\d+|workspace\/\d+|tasks\/\d+)/.test(call.path)) return { __status: 404, status: 0, message: 'Task not found.' }
  if (call.method === 'GET' && call.path.endsWith('/task-management/deadline-extensions')) return { status: 1, message: 'ok', data: { extensions: [] } }
  if (call.method === 'GET' && call.path.endsWith('/task-management/my-tasks')) {
    return {
      status: 1, message: 'ok',
      data: {
        tasks: [], summary: { due_today: 0, on_hold: 0, in_progress: 0, completed_this_month: 0 }, pagination: { current_page: 1, last_page: 1, per_page: 20, total: 0 },
        filters: { statuses: [], priorities: ['High', 'Medium', 'Low'], status_options: [], priority_options: [] },
      },
    }
  }
  return undefined
}

async function openMyTasks(address: string) {
  const screen = await screenKit({ pathname: '/module/task-management/my-tasks', respond })
  screen.k.w.localStorage.setItem('userData', JSON.stringify(SESSION))
  screen.k.w.history.replaceState({}, '', `/module/task-management/my-tasks${address}`)
  const { MyTasksView } = await import('../../components/domain/task/my-tasks-view')
  await screen.mount(screen.k.h(MyTasksView), 160)
  return screen
}

describe('My Tasks opened with ?task=<id>', () => {
  afterEach(async () => { await disposeAll() })

  it('opens that task\'s panel once, and takes the key out of the address', async () => {
    const screen = await openMyTasks('?task=42')
    assert.equal(screen.to('/task-management/my-tasks/42').length > 0, true, 'the panel asked the server for task 42')
    assert.equal(screen.k.w.location.search, '', 'the key is gone from the address, so a refresh returns to the list')
    assert.equal(screen.k.w.location.pathname, '/module/task-management/my-tasks')
    screen.restore()
  })

  it('keeps the other keys of the address (?group=ongoing) and still opens the task', async () => {
    const screen = await openMyTasks('?group=ongoing&task=7')
    assert.equal(screen.to('/task-management/my-tasks/7').length > 0, true)
    assert.equal(screen.k.w.location.search, '?group=ongoing')
    assert.equal(screen.to('/task-management/my-tasks').at(-1)?.query.get('group'), 'ongoing', 'the group of the same address is read too')
    screen.restore()
  })

  it('opens no panel for an address that names no task, or something that is not a task id, and leaves that address alone', async () => {
    for (const address of ['', '?task=abc', '?task=0', '?task=']) {
      const screen = await openMyTasks(address)
      assert.equal(screen.calls.filter((c) => /\/task-management\/my-tasks\/\d+/.test(c.path)).length, 0, `no task is asked for with "${address}"`)
      assert.equal(screen.k.w.location.search, address, 'an address with nothing to open is not rewritten')
      screen.restore()
      await disposeAll()
    }
  })
})
