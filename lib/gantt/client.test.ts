import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { LaravelContext } from '@/lib/laravel-context'
import { supportProjectsService } from '@/services/support-projects'
import { scheduleBatch, scheduleTask } from '@/services/support-projects/schedule'
import { taskService } from '@/services/task'
import type {
  ImplementationsData,
  ScheduleBatchBody,
  ScheduleBody,
  SupportProjectListItem,
  SupportProjectOptions,
  SupportProjectPayload,
  SupportProjectTicketOptionsData,
  SupportProjectTicketsData,
  TicketLinkData,
} from '@/types/support-projects'
import { GanttQueryError, ganttFeedQuery } from './feed-query'
import { conflictBody, scenarioFeed, scheduleResource } from './fixtures'
import { apiId, normalizeFeed } from './model'
import { scheduleBody } from './intents'

/**
 * The typed client (WP-B1, 15 Dec 2026): the Gantt feed query, the Support Projects routes, the schedule routes and what each does with an answer.
 * No request leaves the process: `fetch` is replaced for each test. The answers are the shapes of CONTRACT section 5 (fixtures.ts), because no server answers yet.
 */

const context: LaravelContext = { token: 'test-token', subInstituteId: '6', syear: '2025', userId: '63', organizationId: '', orgType: '', profileId: '17' }

interface Call {
  url: URL
  init: RequestInit
  body: Record<string, unknown> | null
}

const restore: Array<() => void> = []
afterEach(() => {
  for (const fn of restore.splice(0)) fn()
})

function bodyOf(init: RequestInit | undefined): Record<string, unknown> | null {
  return typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null
}

/** Replace the global fetch; every request is recorded and answered with `reply`. */
function fakeFetch(reply: (call: Call) => { status?: number; json?: unknown; text?: string } | Error): Call[] {
  const calls: Call[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const call: Call = { url: new URL(String(input), 'http://test.local'), init: init ?? {}, body: bodyOf(init) }
    calls.push(call)
    const answer = reply(call)
    if (answer instanceof Error) throw answer
    const text = answer.text ?? JSON.stringify(answer.json ?? {})
    return new Response(text, { status: answer.status ?? 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  restore.push(() => {
    globalThis.fetch = original
  })
  return calls
}

/** A fetch that answers a `scheduleTask` or `scheduleBatch` call directly, for the transport tests. */
function answering(reply: (call: Call) => { status?: number; json?: unknown; text?: string } | Error): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = []
  const impl = (async (input: unknown, init?: RequestInit) => {
    const call: Call = { url: new URL(String(input), 'http://test.local'), init: init ?? {}, body: bodyOf(init) }
    calls.push(call)
    const answer = reply(call)
    if (answer instanceof Error) throw answer
    return new Response(answer.text ?? JSON.stringify(answer.json ?? {}), { status: answer.status ?? 200 })
  }) as typeof fetch
  return { fetch: impl, calls }
}

const headersOf = (call: Call): Record<string, string> => (call.init.headers ?? {}) as Record<string, string>

/* ────────────────────────────────────────────────────────────────────────
 * The feed query
 * ──────────────────────────────────────────────────────────────────────── */

describe('ganttFeedQuery: the contract\'s parameter names', () => {
  it('always carries the three keys that say who is asking, and nothing else for an empty request', () => {
    assert.deepEqual(ganttFeedQuery(context), { token: 'test-token', sub_institute_id: '6', syear: '2025' })
  })

  it('sends one project as project_id and several as project_ids[n], without repeats and with the single id folded in', () => {
    assert.equal(ganttFeedQuery(context, { projectId: 31 }).project_id, '31')
    assert.deepEqual(ganttFeedQuery(context, { projectIds: [7, '31', 7] }), { token: 'test-token', sub_institute_id: '6', syear: '2025', 'project_ids[0]': '7', 'project_ids[1]': '31' })
    const merged = ganttFeedQuery(context, { projectId: 7, projectIds: [31] })
    assert.equal('project_id' in merged, false)
    assert.deepEqual([merged['project_ids[0]'], merged['project_ids[1]']], ['7', '31'])
    assert.equal(ganttFeedQuery(context, { projectId: 7, projectIds: [7] }).project_id, '7', 'the same project twice is one project')
  })

  it('sends include_children and include_archived as 1, and only when they are on', () => {
    assert.equal(ganttFeedQuery(context, { includeChildren: true }).include_children, '1')
    assert.equal('include_children' in ganttFeedQuery(context, { includeChildren: false }), false)
    assert.equal(ganttFeedQuery(context, { includeArchived: true }).include_archived, '1')
    assert.equal('include_archived' in ganttFeedQuery(context, { includeArchived: false }), false)
  })

  it('sends assignees and statuses as numbered lists, statuses as the server spells them, without blanks or repeats', () => {
    const q = ganttFeedQuery(context, { assigneeIds: [9, '12'], statuses: ['PENDING', 'ON HOLD', ' ', 'PENDING', 'IN-PROGRESS'] })
    assert.equal(q['assignee_id[0]'], '9')
    assert.equal(q['assignee_id[1]'], '12')
    assert.deepEqual([q['status[0]'], q['status[1]'], q['status[2]']], ['PENDING', 'ON HOLD', 'IN-PROGRESS'])
    assert.equal('status[3]' in q, false)
  })

  it('sends the department, the window and the include list in a fixed order', () => {
    const q = ganttFeedQuery(context, { departmentId: 4, from: '2026-12-01', to: '2027-01-31', include: ['dependencies', 'tickets', 'milestones'] })
    assert.equal(q.department_id, '4')
    assert.equal(q.from, '2026-12-01')
    assert.equal(q.to, '2027-01-31')
    assert.equal(q.include, 'tickets,milestones,dependencies')
    assert.equal(ganttFeedQuery(context, { include: ['dependencies'] }).include, 'dependencies')
    assert.equal('include' in ganttFeedQuery(context, {}), false, 'left out: the server sends all three')
    assert.equal(ganttFeedQuery(context, { include: [] }).include, 'none', 'an empty list asks for none of them')
  })

  it('refuses what would widen or corrupt the request, instead of sending it (a dropped filter shows the wrong people)', () => {
    assert.throws(() => ganttFeedQuery(context, { assigneeIds: ['12', ''] }), GanttQueryError)
    assert.throws(() => ganttFeedQuery(context, { assigneeIds: ['task:5'] }), GanttQueryError, 'a row key is not an assignee')
    assert.throws(() => ganttFeedQuery(context, { projectId: '7; DROP' }), GanttQueryError)
    assert.throws(() => ganttFeedQuery(context, { projectId: -3 }), GanttQueryError)
    assert.throws(() => ganttFeedQuery(context, { projectIds: [1.5] }), GanttQueryError)
    assert.throws(() => ganttFeedQuery(context, { from: '2026-12-01T00:00:00Z' }), GanttQueryError)
    assert.throws(() => ganttFeedQuery(context, { to: '2026-02-30' }), GanttQueryError)
    assert.throws(() => ganttFeedQuery(context, { from: '2027-01-02', to: '2027-01-01' }), GanttQueryError)
    assert.doesNotThrow(() => ganttFeedQuery(context, { from: '2027-01-01', to: '2027-01-01' }))
    assert.throws(() => ganttFeedQuery(context, { include: ['dependencies', 'everything' as never] }), GanttQueryError)
    assert.throws(() => ganttFeedQuery(context, { departmentId: 'Support' }), GanttQueryError, 'a department is sent by id, never by name')
  })

  it('reads a blank department as no department: an empty choice asks for everyone', () => {
    assert.equal('department_id' in ganttFeedQuery(context, { departmentId: '' }), false)
    assert.equal('department_id' in ganttFeedQuery(context, { departmentId: '  ' }), false)
  })
})

describe('taskService.getGanttFeed', () => {
  it('asks for GET /task-management/gantt with the contract\'s parameters and hands back an answer the model reads without a single problem', async () => {
    const calls = fakeFetch(() => ({ json: { status: 1, message: 'Gantt retrieved successfully.', data: scenarioFeed() } }))
    const answer = await taskService.getGanttFeed(context, { projectId: 31, includeChildren: true, include: ['tickets', 'milestones', 'dependencies'], from: '2026-12-01' })
    assert.equal(calls.length, 1)
    assert.ok(calls[0].url.pathname.endsWith('/task-management/gantt'))
    assert.equal(calls[0].init.method, 'GET')
    const q = calls[0].url.searchParams
    assert.deepEqual([q.get('project_id'), q.get('include_children'), q.get('include'), q.get('from'), q.get('token'), q.get('sub_institute_id'), q.get('syear')], ['31', '1', 'tickets,milestones,dependencies', '2026-12-01', 'test-token', '6', '2025'])
    const model = normalizeFeed(answer.data)
    assert.equal(model.rows.length, 19)
    assert.deepEqual(model.problems, [])
  })

  it('sends a list as numbered keys that PHP reads back as an array', async () => {
    const calls = fakeFetch(() => ({ json: { status: 1, message: 'ok', data: scenarioFeed() } }))
    await taskService.getGanttFeed(context, { projectIds: [7, 31], statuses: ['ON HOLD'] })
    const q = calls[0].url.searchParams
    assert.deepEqual([q.get('project_ids[0]'), q.get('project_ids[1]'), q.get('status[0]')], ['7', '31', 'ON HOLD'])
    assert.ok(calls[0].url.search.includes('project_ids%5B0%5D=7'), 'the brackets are escaped in the address, which is what PHP expects to decode')
  })
})

/* ────────────────────────────────────────────────────────────────────────
 * The older schedule call, as the Calendar still uses it (DT-27), and the new keys
 * ──────────────────────────────────────────────────────────────────────── */

describe('taskService.updateTaskSchedule', () => {
  it('DT-27: the Calendar\'s payload goes out exactly as it did: the due date and the three keys, nothing added', async () => {
    const calls = fakeFetch(() => ({ json: { status: 1, message: 'Schedule updated.', data: { schedule: scheduleResource(42, null, '2026-12-22') } } }))
    await taskService.updateTaskSchedule(context, '42', { due_date: '2026-12-22' })
    assert.ok(calls[0].url.pathname.endsWith('/task-management/workspace/42/schedule'))
    assert.equal(calls[0].init.method, 'PUT')
    assert.equal(calls[0].init.body, '{"due_date":"2026-12-22","token":"test-token","sub_institute_id":"6","syear":"2025"}')
  })

  it('DT-27: a timed task dragged in the month grid keeps its times and gains no Gantt key', async () => {
    const calls = fakeFetch(() => ({ json: { status: 1, message: 'ok', data: { schedule: scheduleResource(42, null, '2026-12-21') } } }))
    await taskService.updateTaskSchedule(context, '42', { due_date: '2026-12-21', time_start: '10:00', time_end: '11:00' })
    assert.deepEqual(calls[0].body, { due_date: '2026-12-21', time_start: '10:00', time_end: '11:00', token: 'test-token', sub_institute_id: '6', syear: '2025' })
    assert.equal('expected' in (calls[0].body ?? {}), false)
    assert.equal('via' in (calls[0].body ?? {}), false)
  })

  it('carries expected and via when the Gantt gives them', async () => {
    const calls = fakeFetch(() => ({ json: { status: 1, message: 'ok', data: { schedule: scheduleResource(42, null, '2026-12-22') } } }))
    await taskService.updateTaskSchedule(context, '42', { due_date: '2026-12-22', expected: { planned_start_date: null, due_date: '2026-12-18' }, via: 'gantt' })
    assert.deepEqual(calls[0].body, { due_date: '2026-12-22', expected: { planned_start_date: null, due_date: '2026-12-18' }, via: 'gantt', token: 'test-token', sub_institute_id: '6', syear: '2025' })
  })
})

describe('taskService.batchSchedule', () => {
  it('posts the moves, via and the three keys to /task-management/schedule/batch', async () => {
    const batch: ScheduleBatchBody = { via: 'gantt', moves: [{ task_id: '2', planned_start_date: '2026-12-21', due_date: '2026-12-25', expected: { planned_start_date: '2026-12-11', due_date: '2026-12-15' } }] }
    const calls = fakeFetch(() => ({ json: { status: 1, message: 'Schedule updated.', data: { results: [{ task_id: '2', ok: true }] } } }))
    const answer = await taskService.batchSchedule(context, batch)
    assert.ok(calls[0].url.pathname.endsWith('/task-management/schedule/batch'))
    assert.equal(calls[0].init.method, 'POST')
    assert.deepEqual(calls[0].body, { ...batch, token: 'test-token', sub_institute_id: '6', syear: '2025' })
    assert.equal(answer.data.results[0].ok, true)
  })
})

/* ────────────────────────────────────────────────────────────────────────
 * The schedule transport: what each answer becomes
 * ──────────────────────────────────────────────────────────────────────── */

describe('scheduleTask', () => {
  const body: ScheduleBody = scheduleBody({ due_date: '2026-12-22' }, { planned_start_date: null, due_date: '2026-12-18' })

  it('sends PUT to the task\'s schedule address with the body, the three keys and the bearer header', async () => {
    const { fetch, calls } = answering(() => ({ json: { status: 1, message: 'Schedule updated.', data: { schedule: scheduleResource(42, null, '2026-12-22') } } }))
    await scheduleTask(context, '42', body, { fetch })
    assert.equal(calls.length, 1)
    assert.ok(calls[0].url.pathname.endsWith('/task-management/workspace/42/schedule'))
    assert.equal(calls[0].init.method, 'PUT')
    assert.deepEqual(calls[0].body, { due_date: '2026-12-22', expected: { planned_start_date: null, due_date: '2026-12-18' }, via: 'gantt', token: 'test-token', sub_institute_id: '6', syear: '2025' })
    assert.equal(headersOf(calls[0]).Authorization, 'Bearer test-token')
    assert.equal(headersOf(calls[0]).Accept, 'application/json')
    assert.equal(headersOf(calls[0])['Content-Type'], 'application/json')
  })

  it('sends no bearer header when there is no token, and asks for the edges only when told to', async () => {
    const { fetch, calls } = answering(() => ({ json: { status: 1, message: 'ok', data: { schedule: scheduleResource(42, null, '2026-12-22') } } }))
    await scheduleTask({ ...context, token: '' }, '42', body, { fetch })
    assert.equal('Authorization' in headersOf(calls[0]), false)
    assert.equal('include' in (calls[0].body ?? {}), false)
    await scheduleTask(context, '42', body, { fetch, includeDependencies: true })
    assert.equal(calls[1].body?.include, 'dependencies')
  })

  it('200: the dates the server stored, not the dates that were asked for', async () => {
    const { fetch } = answering(() => ({ json: { status: 1, message: 'Schedule updated.', data: { schedule: scheduleResource(42, '2026-12-20', '2026-12-23') } } }))
    const outcome = await scheduleTask(context, '42', body, { fetch })
    assert.equal(outcome.kind, 'saved')
    if (outcome.kind === 'saved') {
      assert.deepEqual(outcome.window, { start: '2026-12-20', due: '2026-12-23' })
      assert.equal(outcome.message, 'Schedule updated.')
      assert.equal(outcome.schedule.task_id, '42')
      assert.equal(outcome.dependencies, null)
    }
  })

  it('200 with the edges: hands them over', async () => {
    const edges = [{ id: 4, type: 'FS', lag_days: 0, predecessor: 504, successor: 505, state: 'violated', implied_date: '2026-12-19' }]
    const { fetch } = answering(() => ({ json: { status: 1, message: 'ok', data: { schedule: scheduleResource(505, '2026-12-17', '2026-12-26'), dependencies: edges } } }))
    const outcome = await scheduleTask(context, '505', body, { fetch, includeDependencies: true })
    assert.equal(outcome.kind === 'saved' && outcome.dependencies?.[0].state, 'violated')
  })

  it('409 schedule_changed: the other person\'s dates, their name and the time, as a conflict (the body CONTRACT section 5 names)', async () => {
    const { fetch } = answering(() => ({ status: 409, json: conflictBody() }))
    const outcome = await scheduleTask(context, '42', body, { fetch })
    assert.deepEqual(outcome, {
      kind: 'conflict',
      message: 'Meera Joshi changed the dates of this task while you were moving it.',
      current: { start: '2026-12-21', due: '2026-12-24' },
      updatedBy: 'Meera Joshi',
      updatedAt: '2026-12-15T11:42:07+00:00',
    })
  })

  it('409 with a due-only task on the other side: a null start is a date that is not there', async () => {
    const { fetch } = answering(() => ({ status: 409, json: conflictBody({ planned_start_date: null, due_date: '2026-12-30', updated_by_name: null, updated_at: null }) }))
    const outcome = await scheduleTask(context, '42', body, { fetch })
    assert.equal(outcome.kind, 'conflict')
    if (outcome.kind === 'conflict') assert.deepEqual([outcome.current, outcome.updatedBy, outcome.updatedAt], [{ start: null, due: '2026-12-30' }, null, null])
  })

  it('a 409 that is not the schedule conflict, or whose dates cannot be read, is a refusal with its sentence, not a conflict', async () => {
    const other = answering(() => ({ status: 409, json: { status: 0, message: 'Something else is in the way.' } }))
    const a = await scheduleTask(context, '42', body, { fetch: other.fetch })
    assert.deepEqual(a, { kind: 'refused', status: 409, message: 'Something else is in the way.', errors: null })
    const broken = answering(() => ({ status: 409, json: { ...conflictBody(), current: { planned_start_date: 'soon', due_date: null, updated_by_name: 'x', updated_at: null } } }))
    assert.equal((await scheduleTask(context, '42', body, { fetch: broken.fetch })).kind, 'refused')
    // Dates in the answer are not enough: it has to be the schedule conflict. Some other 409 that happens to carry a `current` is somebody else's business.
    const otherCode = answering(() => ({ status: 409, json: { ...conflictBody(), code: 'something_else' } }))
    assert.equal((await scheduleTask(context, '42', body, { fetch: otherCode.fetch })).kind, 'refused')
    const noCode = answering(() => ({ status: 409, json: { status: 0, message: 'Conflict.', current: conflictBody().current } }))
    assert.equal((await scheduleTask(context, '42', body, { fetch: noCode.fetch })).kind, 'refused')
    // The right code with nothing to show for it: no `current` at all, or one that is not a record. A refusal with the server's sentence, never a crash.
    const noCurrent = answering(() => ({ status: 409, json: { status: 0, code: 'schedule_changed', message: 'Changed.' } }))
    assert.deepEqual(await scheduleTask(context, '42', body, { fetch: noCurrent.fetch }), { kind: 'refused', status: 409, message: 'Changed.', errors: null })
    const textCurrent = answering(() => ({ status: 409, json: { status: 0, code: 'schedule_changed', message: 'Changed.', current: 'later' } }))
    assert.deepEqual(await scheduleTask(context, '42', body, { fetch: textCurrent.fetch }), { kind: 'refused', status: 409, message: 'Changed.', errors: null })
  })

  it('403, 404, 422: a refusal that keeps the server\'s own sentence and its field errors', async () => {
    const sentence = 'You can change a task only if it is yours, you gave it, or you created it.'
    const forbidden = answering(() => ({ status: 403, json: { status: 0, message: sentence } }))
    assert.deepEqual(await scheduleTask(context, '42', body, { fetch: forbidden.fetch }), { kind: 'refused', status: 403, message: sentence, errors: null })
    const invalid = answering(() => ({ status: 422, json: { status: 0, message: 'The start date cannot be after the due date.', errors: { due_date: ['The start date cannot be after the due date.'] } } }))
    assert.deepEqual(await scheduleTask(context, '42', body, { fetch: invalid.fetch }), {
      kind: 'refused', status: 422, message: 'The start date cannot be after the due date.', errors: { due_date: ['The start date cannot be after the due date.'] },
    })
    const missing = answering(() => ({ status: 404, json: { status: 0, message: 'Task not found.' } }))
    assert.equal((await scheduleTask(context, '42', body, { fetch: missing.fetch })).kind, 'refused')
    const bare = answering(() => ({ status: 403, text: '' }))
    assert.deepEqual(await scheduleTask(context, '42', body, { fetch: bare.fetch }), { kind: 'refused', status: 403, message: 'The server refused the change (HTTP 403).', errors: null })
  })

  it('500, a proxy page, no answer, a refusal to connect: a failure, with nothing claimed about what was written', async () => {
    const five = answering(() => ({ status: 500, json: { message: 'SQLSTATE[HY000]: General error' } }))
    const failed = await scheduleTask(context, '42', body, { fetch: five.fetch })
    assert.deepEqual(failed, { kind: 'failed', status: 500, message: 'The server had a problem (HTTP 500).' }, 'the internal message is not shown')
    const html = answering(() => ({ status: 502, text: '<html>Bad gateway</html>' }))
    assert.equal((await scheduleTask(context, '42', body, { fetch: html.fetch })).kind, 'failed')
    const offline = answering(() => new TypeError('Failed to fetch'))
    assert.deepEqual(await scheduleTask(context, '42', body, { fetch: offline.fetch }), { kind: 'failed', status: null, message: 'The server could not be reached.' })
    const aborted = answering(() => new DOMException('The operation was aborted.', 'AbortError'))
    assert.deepEqual(await scheduleTask(context, '42', body, { fetch: aborted.fetch }), { kind: 'failed', status: null, message: 'The request was cancelled.' })
  })

  it('a 200 whose answer cannot be read is a failure that says to reload, never a quiet success with dates made up', async () => {
    for (const json of [{}, { status: 1, message: 'ok' }, { status: 1, data: { schedule: { task_id: '42', planned_start_date: 'soon', due_date: null } } }, { status: 1, data: { schedule: { task_id: '42' } } }]) {
      const { fetch } = answering(() => ({ json }))
      const outcome = await scheduleTask(context, '42', body, { fetch })
      assert.equal(outcome.kind, 'failed', JSON.stringify(json))
      if (outcome.kind === 'failed') assert.match(outcome.message, /Reload/)
    }
  })

  it('refuses a task id that is not whole digits before anything is sent: no path, no name, no blank becomes part of the address', async () => {
    const { fetch, calls } = answering(() => ({ json: {} }))
    for (const bad of ['../etc', '', 'a b/c', '42/schedule', '-1', '4.2', 'task:42', '42 ']) {
      if (bad === '42 ') continue
      await assert.rejects(() => scheduleTask(context, bad, body, { fetch }), RangeError, JSON.stringify(bad))
    }
    assert.equal(calls.length, 0)
  })
})

describe('scheduleBatch', () => {
  const batch: ScheduleBatchBody = {
    via: 'gantt',
    moves: [
      { task_id: '2', planned_start_date: '2026-12-21', due_date: '2026-12-25', expected: { planned_start_date: '2026-12-11', due_date: '2026-12-15' } },
      { task_id: '3', due_date: '2026-12-21', expected: { planned_start_date: null, due_date: '2026-12-09' } },
    ],
  }

  it('posts the batch with the three keys and reads every task\'s stored dates from a 200', async () => {
    const { fetch, calls } = answering(() => ({
      json: {
        status: 1, message: 'Schedule updated.',
        data: { batch_id: 'b-77', results: [{ task_id: 2, ok: true, schedule: scheduleResource(2, '2026-12-21', '2026-12-25') }, { task_id: 3, ok: true, schedule: scheduleResource(3, null, '2026-12-21') }] },
      },
    }))
    const outcome = await scheduleBatch(context, batch, { fetch })
    assert.ok(calls[0].url.pathname.endsWith('/task-management/schedule/batch'))
    assert.equal(calls[0].init.method, 'POST')
    assert.deepEqual(calls[0].body, { ...batch, token: 'test-token', sub_institute_id: '6', syear: '2025' })
    assert.deepEqual(outcome, {
      kind: 'saved', message: 'Schedule updated.', batchId: 'b-77',
      results: [{ taskId: '2', window: { start: '2026-12-21', due: '2026-12-25' } }, { taskId: '3', window: { start: null, due: '2026-12-21' } }],
    })
  })

  it('all or nothing: a refusal lists each task that could not be moved and why, as ScheduleBatchController writes it (results at the top, `message` and `code` on each)', async () => {
    const { fetch } = answering(() => ({
      status: 422,
      json: {
        status: 0, message: 'Nothing was moved: 2 of 2 could not be.', code: 'batch_refused',
        results: [
          { index: 0, task_id: '2', ok: false, moved: false, status: 409, code: 'rolled_back', message: 'Not moved: another task of the batch could not be moved.' },
          { index: 1, task_id: '3', ok: false, moved: false, status: 422, code: 'refused', message: 'This task is completed. Reopen it first.' },
        ],
      },
    }))
    const outcome = await scheduleBatch(context, batch, { fetch })
    assert.deepEqual(outcome, {
      kind: 'refused', status: 422, message: 'Nothing was moved: 2 of 2 could not be.', errors: null,
      items: [
        { taskId: '2', reason: 'Not moved: another task of the batch could not be moved.', code: 'rolled_back', current: null },
        { taskId: '3', reason: 'This task is completed. Reopen it first.', code: 'refused', current: null },
      ],
    })
  })

  it('a move that passed the check is not listed as a reason: only what could not be done is', async () => {
    const { fetch } = answering(() => ({
      status: 422,
      json: { status: 0, message: 'Nothing was moved: 1 of 2 could not be.', code: 'batch_refused', results: [{ index: 0, task_id: '2', ok: true, moved: false }, { index: 1, task_id: '3', ok: false, moved: false, status: 403, code: 'forbidden', message: 'You can change a task only if it is yours, you gave it, or you created it.' }] },
    }))
    const outcome = await scheduleBatch(context, batch, { fetch })
    assert.equal(outcome.kind === 'refused' && outcome.items.length, 1)
    if (outcome.kind === 'refused') assert.deepEqual(outcome.items[0], { taskId: '3', reason: 'You can change a task only if it is yours, you gave it, or you created it.', code: 'forbidden', current: null })
  })

  it('still reads `reason` where an older answer calls the sentence that', async () => {
    const { fetch } = answering(() => ({ status: 422, json: { status: 0, message: 'Nothing was changed.', data: { results: [{ task_id: 2, ok: true }, { task_id: 3, ok: false, reason: 'This task is completed. Reopen it first.' }] } } }))
    const outcome = await scheduleBatch(context, batch, { fetch })
    assert.deepEqual(outcome.kind === 'refused' && outcome.items, [{ taskId: '3', reason: 'This task is completed. Reopen it first.', code: null, current: null }])
  })

  it('prefers `message` to `reason` when an item has both', async () => {
    const { fetch } = answering(() => ({ status: 422, json: { status: 0, message: 'No.', results: [{ task_id: '3', ok: false, message: 'The sentence.', reason: 'The older word.' }] } }))
    const outcome = await scheduleBatch(context, batch, { fetch })
    assert.deepEqual(outcome.kind === 'refused' && outcome.items[0].reason, 'The sentence.')
  })

  it('says "This move could not be made" for a refused move whose answer gave no sentence, rather than nothing', async () => {
    const { fetch } = answering(() => ({ status: 422, json: { status: 0, message: 'No.', results: [{ task_id: '3', ok: false }] } }))
    const outcome = await scheduleBatch(context, batch, { fetch })
    assert.deepEqual(outcome.kind === 'refused' && outcome.items, [{ taskId: '3', reason: 'This move could not be made.', code: null, current: null }])
  })

  it('or from Laravel\'s own field errors, where `moves.1.due_date` is the second move', async () => {
    const { fetch } = answering(() => ({ status: 422, json: { status: 0, message: 'The due date is not valid.', errors: { 'moves.1.due_date': ['The start date cannot be after the due date.'] } } }))
    const outcome = await scheduleBatch(context, batch, { fetch })
    assert.equal(outcome.kind, 'refused')
    if (outcome.kind === 'refused') assert.deepEqual(outcome.items, [{ taskId: '3', reason: 'The start date cannot be after the due date.', code: 'validation', current: null }])
  })

  it('409 for a stale task in the batch: a refusal that says which, and writes nothing', async () => {
    const { fetch } = answering(() => ({
      status: 409,
      json: {
        status: 0, code: 'batch_refused', message: 'Nothing was moved: 2 of 2 could not be.',
        results: [
          { index: 0, task_id: '2', ok: false, moved: false, status: 409, code: 'schedule_changed', message: 'Meera Joshi changed the dates of this task while you were working on it.', current: { planned_start_date: '2026-12-21', due_date: '2026-12-24', updated_by_name: 'Meera Joshi', updated_at: '2026-12-15T11:42:07+00:00' } },
          { index: 1, task_id: '3', ok: false, moved: false, status: 409, code: 'rolled_back', message: 'Not moved: another task of the batch could not be moved.' },
        ],
      },
    }))
    const outcome = await scheduleBatch(context, batch, { fetch })
    assert.equal(outcome.kind, 'refused')
    if (outcome.kind === 'refused') {
      assert.equal(outcome.status, 409)
      assert.deepEqual(outcome.items, [
        { taskId: '2', reason: 'Meera Joshi changed the dates of this task while you were working on it.', code: 'schedule_changed', current: { start: '2026-12-21', due: '2026-12-24' } },
        { taskId: '3', reason: 'Not moved: another task of the batch could not be moved.', code: 'rolled_back', current: null },
      ])
    }
  })

  it('a 200 that says a move was not made is not a success', async () => {
    const { fetch } = answering(() => ({ json: { status: 1, message: 'ok', data: { results: [{ task_id: 2, ok: true }, { task_id: 3, ok: false, reason: 'No.' }] } } }))
    const outcome = await scheduleBatch(context, batch, { fetch })
    assert.equal(outcome.kind, 'refused')
    const unreadable = answering(() => ({ json: { status: 1, message: 'ok' } }))
    assert.equal((await scheduleBatch(context, batch, { fetch: unreadable.fetch })).kind, 'failed')
  })

  it('500 and no answer are failures', async () => {
    const five = answering(() => ({ status: 503, text: 'maintenance' }))
    assert.deepEqual(await scheduleBatch(context, batch, { fetch: five.fetch }), { kind: 'failed', status: 503, message: 'The server had a problem (HTTP 503).' })
    const offline = answering(() => new TypeError('Failed to fetch'))
    assert.deepEqual(await scheduleBatch(context, batch, { fetch: offline.fetch }), { kind: 'failed', status: null, message: 'The server could not be reached.' })
  })
})

/* ────────────────────────────────────────────────────────────────────────
 * The Support Projects routes
 * ──────────────────────────────────────────────────────────────────────── */

const listItem: SupportProjectListItem = {
  id: 31,
  code: 'PRJ-00031',
  name: 'HRMS & Task Management Implementation',
  status: 'IN PROGRESS',
  customer: { id: 77, name: 'Org A' },
  parent: { id: 7, name: 'G2G' },
  manager: { id: 63, name: 'Milan' },
  departments: [{ id: 3, name: 'Team Alpha', primary: true }],
  start: '2026-12-01',
  due: '2027-02-26',
  progress: { percent: 20, done: 1, total: 5 },
  counts: { tasks: 5, overdue: 2, tickets_open: 2 },
  can: { edit: true },
}

describe('supportProjectsService', () => {
  const ok = (data: unknown) => ({ json: { status: 1, message: 'ok', data } })

  it('lists with the filters under the contract\'s names, a page, and nothing for an empty search', async () => {
    const calls = fakeFetch(() => ok({ projects: [listItem], pagination: { current_page: 1, last_page: 1, per_page: 12, total: 1 } }))
    const answer = await supportProjectsService.list(context, { search: '  hrms ', status: 'IN PROGRESS', customerId: 77, parentId: 7, departmentId: 3, includeArchived: true, page: 2, perPage: 20 })
    assert.ok(calls[0].url.pathname.endsWith('/support-projects'))
    assert.equal(calls[0].init.method, 'GET')
    const q = calls[0].url.searchParams
    assert.deepEqual(
      [q.get('search'), q.get('status'), q.get('customer'), q.get('parent'), q.get('department'), q.get('include_archived'), q.get('page'), q.get('per_page'), q.get('token'), q.get('sub_institute_id'), q.get('syear')],
      ['hrms', 'IN PROGRESS', '77', '7', '3', '1', '2', '20', 'test-token', '6', '2025'],
    )
    assert.equal(answer.data.projects[0].customer?.name, 'Org A')
    await supportProjectsService.list(context, { search: '   ' })
    const empty = calls[1].url.searchParams
    for (const name of ['search', 'status', 'customer', 'parent', 'department', 'include_archived']) assert.equal(empty.has(name), false, name)
    for (const name of ['customer_id', 'parent_id', 'department_id']) assert.equal(empty.has(name), false, `${name} is not what the route reads`)
    assert.deepEqual([empty.get('page'), empty.get('per_page')], ['1', '12'])
  })

  it('reads one, creates, updates and archives with the routes of the contract', async () => {
    const calls = fakeFetch(() => ok({ ...listItem, description: null, members: [] }))
    const payload: SupportProjectPayload = { name: 'HRMS & Task Management Implementation', crm_organization_id: 77, manager_id: 63, parent_project_id: 7, department_ids: [3], primary_department_id: 3, member_ids: [9, 12], start_date: '2026-12-01', due_date: '2027-02-26' }
    await supportProjectsService.get(context, 31)
    await supportProjectsService.create(context, payload)
    await supportProjectsService.update(context, 31, payload)
    await supportProjectsService.archive(context, 31)
    assert.deepEqual(calls.map((c) => [c.init.method, c.url.pathname.replace(/^.*\/support-projects/, '/support-projects')]), [
      ['GET', '/support-projects/31'], ['POST', '/support-projects'], ['PUT', '/support-projects/31'], ['POST', '/support-projects/31/archive'],
    ])
    assert.deepEqual(calls[1].body, { ...payload, token: 'test-token', sub_institute_id: '6', syear: '2025' })
    assert.deepEqual(calls[2].body, { ...payload, token: 'test-token', sub_institute_id: '6', syear: '2025' })
    assert.deepEqual(calls[3].body, { token: 'test-token', sub_institute_id: '6', syear: '2025' })
  })

  it('reads the options of the create form, with a search for the customers', async () => {
    const calls = fakeFetch(() => ok({ customers: [], main_projects: [], departments: [], users: [] }))
    await supportProjectsService.getOptions(context)
    await supportProjectsService.getOptions(context, { search: 'org' })
    assert.ok(calls[0].url.pathname.endsWith('/support-projects/options'))
    assert.equal(calls[0].url.searchParams.has('search'), false)
    assert.equal(calls[1].url.searchParams.get('search'), 'org')
  })

  it('lists, links and unlinks a project\'s tickets, and finds tickets to link', async () => {
    const calls = fakeFetch(() => ok({ tickets: [] }))
    await supportProjectsService.getTickets(context, 31)
    await supportProjectsService.linkTicket(context, 31, 900)
    await supportProjectsService.unlinkTicket(context, 31, 900)
    await supportProjectsService.getTicketOptions(context, { search: 'delegate', projectId: 31 })
    await supportProjectsService.getTicketOptions(context)
    const where = calls.map((c) => [c.init.method, c.url.pathname.replace(/^.*\/support-projects/, '/support-projects')])
    assert.deepEqual(where, [['GET', '/support-projects/31/tickets'], ['POST', '/support-projects/31/tickets'], ['DELETE', '/support-projects/31/tickets/900'], ['GET', '/support-projects/ticket-options'], ['GET', '/support-projects/ticket-options']])
    assert.deepEqual(calls[1].body, { ticket_id: '900', token: 'test-token', sub_institute_id: '6', syear: '2025' })
    assert.deepEqual([calls[2].url.searchParams.get('token'), calls[2].url.searchParams.get('syear')], ['test-token', '2025'], 'a DELETE carries the keys in its address')
    assert.deepEqual([calls[3].url.searchParams.get('search'), calls[3].url.searchParams.get('project_id')], ['delegate', '31'])
    assert.equal(calls[4].url.searchParams.has('project_id'), false)
  })

  it('reads a main project\'s implementations from the Task Management route (D4)', async () => {
    const calls = fakeFetch(() => ok({ summary: { total: 2, active: 2, late: 1 }, implementations: [listItem] }))
    const answer = await supportProjectsService.getImplementations(context, 7)
    assert.ok(calls[0].url.pathname.endsWith('/task-management/projects/7/implementations'))
    assert.deepEqual(answer.data.summary, { total: 2, active: 2, late: 1 })
  })

  it('never lets an id that is not whole digits become part of an address, a body or a filter', () => {
    assert.throws(() => supportProjectsService.get(context, '../projects/1'), RangeError)
    assert.throws(() => supportProjectsService.get(context, ''), RangeError)
    assert.throws(() => supportProjectsService.get(context, -1), RangeError)
    assert.throws(() => supportProjectsService.get(context, 'a b'), RangeError)
    assert.throws(() => supportProjectsService.get(context, '31?x=1'), RangeError)
    assert.throws(() => supportProjectsService.archive(context, '31/archive'), RangeError)
    assert.throws(() => supportProjectsService.linkTicket(context, 31, ' '), RangeError)
    assert.throws(() => supportProjectsService.unlinkTicket(context, 31, '900/../1'), RangeError)
    assert.throws(() => supportProjectsService.getImplementations(context, 'x'), RangeError)
    assert.throws(() => supportProjectsService.list(context, { customerId: 'a&b=c' }), RangeError)
    assert.throws(() => supportProjectsService.getTicketOptions(context, { projectId: 'p1' }), RangeError)
  })

  it('takes an id as a number or as digits, with the spaces a form may leave', async () => {
    const calls = fakeFetch(() => ok({}))
    await supportProjectsService.get(context, 31)
    await supportProjectsService.get(context, '31')
    await supportProjectsService.get(context, ' 31 ')
    assert.deepEqual(calls.map((c) => c.url.pathname.replace(/^.*\/support-projects/, '')), ['/31', '/31', '/31'])
  })
})

describe('apiId: the ids this app sends', () => {
  it('is whole digits, as a number or as text, and nothing else', () => {
    assert.equal(apiId(31), '31')
    assert.equal(apiId('31'), '31')
    assert.equal(apiId(' 31 '), '31')
    assert.equal(apiId(0), '0')
    assert.equal(apiId('007'), '007')
    for (const bad of ['', ' ', 'a', '3a', '-3', '3.5', '3e2', '0x1', '../1', '1/2', 'task:1', -1, 1.5, Number.NaN, 2 ** 60, null, undefined, {}, [], true]) {
      assert.equal(apiId(bad), null, JSON.stringify(bad))
    }
  })
})

describe('the answers the producer writes, as the types say they are (hp_erp SupportProjectPresenter, SupportProjectTickets, ProjectController)', () => {
  const ok = (data: unknown) => ({ json: { status: 1, message: 'ok', data } })

  it('reads a list line with everything the presenter adds: the main project with its dates, the sponsor, the soft note, the counts of open tickets', async () => {
    const line: SupportProjectListItem = {
      ...listItem,
      project_kind: 'SUPPORT',
      description: null,
      priority: 'Medium',
      crm_organization_id: '77',
      parent_project_id: '7',
      parent: { id: '7', name: 'G2G', code: 'PRJ-00007', start: '2026-07-13', due: '2026-09-05' },
      outside_parent_window: true,
      sponsor: null,
      members_count: 3,
      archived_at: null,
    }
    fakeFetch(() => ok({ projects: [line], pagination: { current_page: 1, last_page: 1, per_page: 12, total: 1 }, filters: { statuses: ['PLANNING'], priorities: ['High'] } }))
    const answer = await supportProjectsService.list(context)
    assert.equal(answer.data.projects[0].parent?.due, '2026-09-05')
    assert.equal(answer.data.projects[0].outside_parent_window, true)
    assert.deepEqual(answer.data.projects[0].counts, { tasks: 5, overdue: 2, tickets_open: 2 })
  })

  it('reads the options of the create panel: a capped customer list, main projects with their dates, departments with their parent, people with theirs', async () => {
    const options: SupportProjectOptions = {
      customers: [{ id: '77', name: 'Org A' }],
      customers_capped: false,
      main_projects: [{ id: '7', code: 'PRJ-00007', name: 'G2G', status: 'IN PROGRESS', start: '2026-07-13', due: '2026-09-05' }],
      departments: [{ id: '3', name: 'Team Alpha', parent_id: null }],
      users: [{ id: '9', name: 'Ravi Shah', department_id: '3' }],
      statuses: ['PLANNING'],
      priorities: ['High', 'Medium', 'Low'],
    }
    fakeFetch(() => ok(options))
    const answer = await supportProjectsService.getOptions(context)
    assert.equal(answer.data.main_projects[0].due, '2026-09-05')
    assert.equal(answer.data.users[0].department_id, '3')
    assert.equal(answer.data.customers_capped, false)
  })

  it('reads a ticket list with a line the viewer may not read (no number, no title) and one that has a task', async () => {
    const data: SupportProjectTicketsData = {
      tickets: [
        { id: '900', ticket_no: 'T-900', title: 'Branch switch says the delegate record is inconsistent', status: 'OPEN', priority: 'Medium', organization: { id: '77', name: 'Org A' }, owner: { id: '12', name: 'Meera Joshi' }, has_task: true, task_id: '901', redacted: false, linked_at: '2026-12-15 10:00:00' },
        { id: '901', ticket_no: null, title: null, status: 'OPEN', priority: 'Medium', organization: null, owner: null, has_task: false, task_id: null, redacted: true },
      ],
      viewer: { can_read_ticket_text: false },
      task_links_enabled: false,
    }
    fakeFetch(() => ok(data))
    const answer = await supportProjectsService.getTickets(context, 31)
    assert.deepEqual(answer.data.tickets.map((t) => [t.id, t.redacted, t.has_task, t.task_id]), [['900', false, true, '901'], ['901', true, false, null]])
    assert.equal(answer.data.task_links_enabled, false)
  })

  it('reads the ticket picker and the answer to a link, a first link and a repeat', async () => {
    const options: SupportProjectTicketOptionsData = {
      tickets: [{ id: '902', ticket_no: 'T-902', title: 'Reset a password', status: 'OPEN', priority: 'Low', organization: { id: '77', name: 'Org A' }, same_customer: true, linked_project: null }],
      capped: false,
    }
    fakeFetch(() => ok(options))
    const picked = await supportProjectsService.getTicketOptions(context, { projectId: 31 })
    assert.equal(picked.data.tickets[0].same_customer, true)
    const link: TicketLinkData = { ticket_id: '902', project_id: '31', already_linked: false }
    fakeFetch(() => ({ status: 201, json: { status: 1, message: 'Ticket linked to the project.', data: link } }))
    const linked = await supportProjectsService.linkTicket(context, 31, 902)
    assert.deepEqual(linked.data, { ticket_id: '902', project_id: '31', already_linked: false })
  })

  it('reads the implementations with the main project that was asked about', async () => {
    const data: ImplementationsData = { project: { id: '7', code: 'PRJ-00007', name: 'G2G' }, summary: { total: 1, active: 1, late: 1 }, implementations: [listItem] }
    fakeFetch(() => ok(data))
    const answer = await supportProjectsService.getImplementations(context, 7)
    assert.deepEqual(answer.data.project, { id: '7', code: 'PRJ-00007', name: 'G2G' })
    assert.deepEqual(answer.data.summary, { total: 1, active: 1, late: 1 })
  })
})
