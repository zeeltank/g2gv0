import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { GANTT_TIMING, GanttController, type GanttControllerDeps } from '../../components/domain/gantt/gantt-controller'
import { parseDay } from '../gantt/dates'
import { proposeMoveDependents } from '../gantt/deps'
import { normalizeFeed } from '../gantt/model'
import { producerFeed } from '../gantt/fixtures'
import type { BatchOutcome, ScheduleOutcome } from '../../services/support-projects/schedule'
import type { GanttFeedData, ScheduleBatchBody, ScheduleBody } from '../../types/support-projects'

/**
 * THE DATA OWNER OF THE GANTT, WITHOUT A BROWSER (components/domain/gantt/gantt-controller.ts).
 *
 * Everything that decides whether a bar stays where a person put it lives here, so it is proved here with a fake server that keeps the dates it has stored, can hold an answer, fail, or answer 409:
 * the exact request body of every intent (CONTRACT section 4: DT-01 .. DT-07 and DT-24), the optimistic move and its rollback, a refetch that must not undo a move in flight (the fix for the Task
 * Calendar's "a slow save snaps the event back", SP-29), the 409 choice, the queue of moves of one task, "Move dependents" as one batch, read-only, and a screen that has gone away.
 */

const CONTEXT = { token: 't', subInstituteId: '6', syear: '2026', userId: '28', organizationId: '', orgType: '', profileId: '' }
const day = (text: string) => parseDay(text) as number

interface Held {
  hold: boolean
  waiting: Array<() => void>
}
const gate = (): Held => ({ hold: false, waiting: [] })
const wait = async (held: Held) => {
  if (held.hold) await new Promise<void>((resolve) => held.waiting.push(resolve))
}
const open = (held: Held) => {
  held.hold = false
  for (const go of held.waiting.splice(0)) go()
}
/** Lets the promises of the fake server and the controller settle (a timer for the quiet refetch included). */
const flush = async (ms = 8) => {
  for (let round = 0; round < 4; round += 1) await new Promise((resolve) => setTimeout(resolve, ms))
}

const saved = (taskId: string, start: string | null, due: string | null): ScheduleOutcome => ({
  kind: 'saved',
  message: 'Schedule updated.',
  window: { start, due },
  schedule: { task_id: taskId, planned_start_date: start, due_date: due, time_start: null, time_end: null, estimated_hours: null, actual_hours: null, remaining_hours: null },
  dependencies: null,
})

function world() {
  GANTT_TIMING.refetchDelayMs = 0
  const feedData: { current: GanttFeedData } = { current: producerFeed() }
  const stored = new Map<string, { start: string | null; due: string | null }>()
  const take = (id: string, fields: { start: string | null; due: string | null }) => stored.set(id, { start: fields.start, due: fields.due })
  for (const row of feedData.current.rows) if (row.kind === 'task') take(String(row.id), row)
  for (const entry of feedData.current.unscheduled ?? []) if (typeof entry === 'object') take(String(entry.id), entry)

  const feedGate = gate()
  const feedRequests: unknown[] = []
  const feedFail: { next: string | null } = { next: null }
  /** While on, every list carries the dates the feed had at the start (a read that is behind the write). */
  const lag = { on: false }
  /** The list as the server would write it right now: the dates it has stored, unless it is lagging. */
  const listNow = (): GanttFeedData => {
    const list = JSON.parse(JSON.stringify(feedData.current)) as GanttFeedData
    if (lag.on) return list
    const write = (target: { start: string | null; due: string | null; version: { planned_start_date: string | null; due_date: string | null } }, id: string) => {
      const now = stored.get(id)
      if (!now) return
      target.start = now.start
      target.due = now.due
      target.version = { planned_start_date: now.start, due_date: now.due }
    }
    for (const row of list.rows) if (row.kind === 'task') write(row, String(row.id))
    for (const entry of list.unscheduled ?? []) if (typeof entry === 'object') write(entry, String(entry.id))
    return list
  }
  const scheduleGate = gate()
  const calls: Array<{ taskId: string; body: ScheduleBody }> = []
  const batches: ScheduleBatchBody[] = []
  const scripted: Array<(taskId: string, body: ScheduleBody) => ScheduleOutcome> = []
  const batchScripted: BatchOutcome[] = []

  const deps: Partial<GanttControllerDeps> = {
    context: () => CONTEXT,
    ready: () => true,
    now: () => new Date(2026, 11, 15),
    getFeed: async (_context, params) => {
      feedRequests.push(JSON.parse(JSON.stringify(params)))
      // The list is read when it is asked for, then waits: a list requested before a write finished carries the dates from before it, whenever it arrives.
      const list = listNow()
      await wait(feedGate)
      if (feedFail.next !== null) {
        const message = feedFail.next
        feedFail.next = null
        throw new Error(message)
      }
      return { status: 1, message: 'ok', data: list }
    },
    scheduleTask: async (_context, taskId, body) => {
      calls.push({ taskId, body: JSON.parse(JSON.stringify(body)) })
      await wait(scheduleGate)
      const script = scripted.shift()
      if (script) return script(taskId, body)
      const now = stored.get(taskId) ?? { start: null, due: null }
      if (body.expected && (body.expected.planned_start_date !== now.start || body.expected.due_date !== now.due)) {
        return { kind: 'conflict', message: 'Meera Joshi changed the dates of this task while you were working on it.', current: { start: now.start, due: now.due }, updatedBy: 'Meera Joshi', updatedAt: null }
      }
      const next = { start: 'planned_start_date' in body ? (body.planned_start_date as string) : now.start, due: 'due_date' in body ? (body.due_date as string) : now.due }
      stored.set(taskId, next)
      return saved(taskId, next.start, next.due)
    },
    scheduleBatch: async (_context, body) => {
      batches.push(JSON.parse(JSON.stringify(body)))
      await wait(scheduleGate)
      const scripted = batchScripted.shift()
      if (scripted) return scripted
      const results = body.moves.map((move) => {
        const id = String(move.task_id)
        const now = stored.get(id) ?? { start: null, due: null }
        const next = { start: move.planned_start_date ?? now.start, due: move.due_date ?? now.due }
        stored.set(id, next)
        return { taskId: id, window: { start: next.start, due: next.due } }
      })
      return { kind: 'saved', message: 'Schedule updated.', batchId: 'b-1', results }
    },
  }

  const controller = new GanttController(deps)
  controller.connect()
  created.push(controller)
  return { controller, feedData, stored, feedGate, feedRequests, feedFail, lag, scheduleGate, calls, batches, scripted, batchScripted }
}

type World = ReturnType<typeof world>

async function ready(): Promise<World> {
  const w = world()
  w.controller.setQuery({ projectId: 31 })
  await flush()
  assert.equal(w.controller.getSnapshot().phase, 'ready')
  return w
}

const created: GanttController[] = []

afterEach(() => {
  GANTT_TIMING.refetchDelayMs = 700
  // A controller that is left connected keeps its refresh timer, and the process would wait for it.
  for (const controller of created.splice(0)) controller.disconnect()
})

describe('reading the feed', () => {
  it('is loading until the feed arrives, then ready with its rows, and asks once however often the same query is set', async () => {
    const w = world()
    assert.equal(w.controller.getSnapshot().phase, 'loading')
    w.controller.setQuery({ projectId: 31 })
    w.controller.setQuery({ projectId: 31 })
    await flush()
    const snapshot = w.controller.getSnapshot()
    assert.equal(snapshot.phase, 'ready')
    assert.equal(snapshot.feed?.rows.length, 18)
    assert.equal(w.feedRequests.length, 1)
  })

  it('keeps the previous frame while a different query is read, and says it is refreshing', async () => {
    const w = await ready()
    w.feedGate.hold = true
    w.controller.setQuery({ projectId: 31, includeChildren: true })
    const during = w.controller.getSnapshot()
    assert.equal(during.phase, 'ready', 'no skeleton on a refetch')
    assert.equal(during.refreshing, true)
    assert.ok(during.feed)
    open(w.feedGate)
    await flush()
    assert.equal(w.controller.getSnapshot().refreshing, false)
    assert.equal(w.feedRequests.length, 2)
  })

  it('says what went wrong with the server\'s own sentence, and Try again asks again', async () => {
    const w = world()
    w.feedFail.next = 'The Gantt feed is not available.'
    w.controller.setQuery({ projectId: 31 })
    await flush()
    assert.equal(w.controller.getSnapshot().phase, 'error')
    assert.equal(w.controller.getSnapshot().error, 'The Gantt feed is not available.')
    w.controller.reload()
    await flush()
    assert.equal(w.controller.getSnapshot().phase, 'ready')
  })

  it('does not ask while there is no session', async () => {
    const w = world()
    const guarded = new GanttController({ context: () => CONTEXT, ready: () => false, getFeed: async () => { throw new Error('should not be asked') } })
    guarded.connect()
    guarded.setQuery({ projectId: 31 })
    await flush()
    assert.equal(guarded.getSnapshot().phase, 'loading')
    assert.equal(w.feedRequests.length, 0)
  })

  it('remembers everybody who has had work on the timeline, so a filter does not shrink its own list', async () => {
    const w = await ready()
    assert.deepEqual(w.controller.getSnapshot().people.map((person) => person.name), ['Meera Joshi', 'Ravi Shah'])
    w.feedData.current = { ...w.feedData.current, rows: w.feedData.current.rows.filter((row) => !(row.kind === 'ticket')) }
    w.controller.setQuery({ projectId: 31, assigneeIds: ['9'] })
    await flush()
    assert.deepEqual(w.controller.getSnapshot().people.map((person) => person.name), ['Meera Joshi', 'Ravi Shah'], 'Meera has no work in this answer and is still listed')
  })

  it('counts rows it could not place but not ongoing responsibilities, which are left out on purpose', async () => {
    const w = world()
    ;(w.feedData.current.rows as unknown[]).push({ kind: 'banana', id: '1' }, { kind: 'task', id: '99', title: 'Standing duty', source: { kind: 'ongoing' }, can: {}, version: {} })
    w.controller.setQuery({ projectId: 31 })
    await flush()
    assert.equal(w.controller.getSnapshot().skipped, 1)
    assert.ok(normalizeFeed(w.feedData.current).problems.some((problem) => problem.code === 'row-ongoing'))
  })
})

describe('what a move sends: CONTRACT section 4, DT-01 .. DT-07 and DT-24, exactly', () => {
  it('DT-01: a due-only task moved by days sends the due date, what it last saw as expected, via gantt, and nothing else', async () => {
    const w = await ready()
    w.controller.move('503', { kind: 'move', deltaDays: 2 })
    await flush()
    assert.deepEqual(w.calls[0], { taskId: '503', body: { due_date: '2026-12-16', expected: { planned_start_date: null, due_date: '2026-12-14' }, via: 'gantt' } })
  })

  it('DT-02: a task with a start and a due date moved by days sends both', async () => {
    const w = await ready()
    w.controller.move('505', { kind: 'move', deltaDays: 3 })
    await flush()
    assert.deepEqual(w.calls[0].body, { planned_start_date: '2026-12-24', due_date: '2027-01-02', expected: { planned_start_date: '2026-12-21', due_date: '2026-12-30' }, via: 'gantt' })
  })

  it('DT-03: the end resized sends the new due date and the start unchanged, so the order is checked even before the new service is behind the route', async () => {
    const w = await ready()
    w.controller.move('505', { kind: 'resize-end', deltaDays: 1 })
    await flush()
    assert.deepEqual(w.calls[0].body, { planned_start_date: '2026-12-21', due_date: '2026-12-31', expected: { planned_start_date: '2026-12-21', due_date: '2026-12-30' }, via: 'gantt' })
  })

  it('DT-04: the start resized sends the start only', async () => {
    const w = await ready()
    w.controller.move('505', { kind: 'resize-start', deltaDays: -2 })
    await flush()
    assert.deepEqual(w.calls[0].body, { planned_start_date: '2026-12-19', expected: { planned_start_date: '2026-12-21', due_date: '2026-12-30' }, via: 'gantt' })
  })

  it('DT-05: the left handle of a due-only task adds a start date and leaves the due date alone', async () => {
    const w = await ready()
    w.controller.move('503', { kind: 'add-start', deltaDays: -3 })
    await flush()
    assert.deepEqual(w.calls[0].body, { planned_start_date: '2026-12-11', expected: { planned_start_date: null, due_date: '2026-12-14' }, via: 'gantt' })
  })

  it('DT-06: a start after the due date is refused with the server\'s own sentence and nothing is sent or shown', async () => {
    const w = await ready()
    const outcome = w.controller.plan('505', { kind: 'set', start: day('2026-12-31') })
    assert.deepEqual(outcome.ok, false)
    assert.equal(outcome.ok === false && outcome.message, 'The start date cannot be after the due date.')
    w.controller.move('505', { kind: 'set', start: day('2026-12-31') })
    await flush()
    assert.equal(w.calls.length, 0)
    assert.equal(w.controller.getSnapshot().shown.size, 0)
    assert.equal(w.controller.getSnapshot().notices.at(-1)?.text, 'The start date cannot be after the due date.')
  })

  it('DT-07: a timed task moved sends date keys only, never a time of day', async () => {
    const w = await ready()
    w.controller.move('502', { kind: 'move', deltaDays: 1 })
    await flush()
    assert.deepEqual(Object.keys(w.calls[0].body).sort(), ['due_date', 'expected', 'planned_start_date', 'via'])
    assert.equal('time_start' in w.calls[0].body || 'time_end' in w.calls[0].body, false)
  })

  it('DT-24: a task from the tray dropped on a day sets the due date only, and expects both dates to be empty', async () => {
    const w = await ready()
    w.controller.move('507', { kind: 'drop', day: day('2026-12-18') })
    await flush()
    assert.deepEqual(w.calls[0].body, { due_date: '2026-12-18', expected: { planned_start_date: null, due_date: null }, via: 'gantt' })
  })

  it('refuses a drop on a task that already has a due date, a completed task, a locked task, and a move of nothing', async () => {
    const w = await ready()
    const refusal = (id: string, intent: Parameters<GanttController['plan']>[1]) => {
      const outcome = w.controller.plan(id, intent)
      return outcome.ok ? 'allowed' : outcome.code
    }
    assert.equal(refusal('503', { kind: 'drop', day: day('2026-12-18') }), 'already-scheduled')
    assert.equal(refusal('501', { kind: 'move', deltaDays: 1 }), 'completed')
    assert.equal(refusal('509', { kind: 'move', deltaDays: 1 }), 'locked')
    assert.equal(refusal('503', { kind: 'move', deltaDays: 0 }), 'unchanged')
    assert.equal(refusal('999', { kind: 'move', deltaDays: 1 }), 'not-found')
    assert.equal(w.calls.length, 0)
  })
})

describe('an optimistic move, and what happens when the server answers or does not', () => {
  it('shows the new dates at once, before the server has answered, and counts the task as saving', async () => {
    const w = await ready()
    w.scheduleGate.hold = true
    w.controller.move('503', { kind: 'move', deltaDays: 2 })
    const snapshot = w.controller.getSnapshot()
    assert.deepEqual(snapshot.shown.get('503'), { start: null, due: '2026-12-16' })
    assert.ok(snapshot.saving.has('503'))
    assert.equal(snapshot.live?.text, 'Dry run. Moved to 16 Dec')
    open(w.scheduleGate)
    await flush()
    assert.ok(!w.controller.getSnapshot().saving.has('503'))
    assert.equal(w.controller.getSnapshot().live?.text, 'Dry run. Saved')
  })

  it('keeps the moved dates after the server says yes, until a list requested after the answer agrees; then the list is the truth', async () => {
    const w = await ready()
    w.lag.on = true // the first list after the answer is still behind
    w.controller.move('503', { kind: 'move', deltaDays: 2 })
    await flush()
    assert.deepEqual(w.controller.getSnapshot().shown.get('503'), { start: null, due: '2026-12-16' }, 'a list that is behind does not undo it')
    w.lag.on = false
    w.controller.setQuery({ projectId: 31, includeChildren: true })
    await flush()
    assert.equal(w.controller.getSnapshot().shown.has('503'), false, 'the list agrees: the overlay has done its job')
    assert.equal(normalizeTaskDue(w.controller.getSnapshot().feed!, '503'), '2026-12-16')
  })

  it('puts the bar back and keeps the server\'s sentence when the save fails, and Try again sends the same move again', async () => {
    const w = await ready()
    w.scripted.push(() => ({ kind: 'failed', status: 500, message: 'The server had a problem (HTTP 500).' }))
    w.controller.move('503', { kind: 'move', deltaDays: 2 })
    await flush()
    const failed = w.controller.getSnapshot()
    assert.equal(failed.shown.has('503'), false, 'the bar is back where the server has it')
    const entry = failed.pending.entries['503']
    assert.equal(entry.phase, 'failed')
    assert.equal(entry.phase === 'failed' && entry.message, 'The server had a problem (HTTP 500).')

    assert.deepEqual(w.controller.shownWindowOf('503'), { start: null, due: '2026-12-14' }, 'what the bar is drawn at: the server\'s dates')
    w.controller.retry('503')
    await flush()
    assert.equal(w.calls.length, 2)
    assert.deepEqual(w.calls[1].body, w.calls[0].body, 'the same dates, the same expected')
    assert.deepEqual(w.controller.shownWindowOf('503'), { start: null, due: '2026-12-16' })
    assert.equal(w.stored.get('503')?.due, '2026-12-16')
  })

  it('treats a refusal (403, 422) like a failure: the bar returns and the server\'s own sentence is kept', async () => {
    const w = await ready()
    w.scripted.push(() => ({ kind: 'refused', status: 403, message: 'You can change a task only if you are its assignee, the one who gave it, its creator or a manager.', errors: null }))
    w.controller.move('504', { kind: 'move', deltaDays: 1 })
    await flush()
    const entry = w.controller.getSnapshot().pending.entries['504']
    assert.equal(entry.phase === 'failed' && entry.message, 'You can change a task only if you are its assignee, the one who gave it, its creator or a manager.')
    assert.equal(w.controller.getSnapshot().shown.has('504'), false)
  })

  it('lets a failed move be dismissed, which clears it', async () => {
    const w = await ready()
    w.scripted.push(() => ({ kind: 'failed', status: null, message: 'The server could not be reached.' }))
    w.controller.move('504', { kind: 'move', deltaDays: 1 })
    await flush()
    w.controller.dismissFailure('504')
    assert.equal(w.controller.getSnapshot().pending.entries['504'], undefined)
  })

  it('turns a thrown error into a failure instead of an unhandled rejection', async () => {
    const w = await ready()
    w.scripted.push(() => {
      throw new RangeError('taskId is not an id')
    })
    w.controller.move('504', { kind: 'move', deltaDays: 1 })
    await flush()
    const entry = w.controller.getSnapshot().pending.entries['504']
    assert.equal(entry.phase === 'failed' && entry.message, 'taskId is not an id')
  })
})

function normalizeTaskDue(feed: NonNullable<ReturnType<GanttController['getSnapshot']>['feed']>, taskId: string): string | null {
  const key = feed.keysByTaskId.get(taskId)?.[0]
  const row = key === undefined ? undefined : feed.byKey.get(key)
  return row && row.kind === 'task' ? row.task.due : null
}

describe('a list that arrives must never undo a move (SP-29: a slow save used to snap the event back)', () => {
  it('leaves a move that is still in flight alone when a list that carries the OLD dates arrives', async () => {
    const w = await ready()
    w.scheduleGate.hold = true
    w.controller.move('503', { kind: 'move', deltaDays: 2 })
    // The feed still says the old dates (the write has not finished): a refetch arrives while the save is on its way.
    w.controller.setQuery({ projectId: 31, includeChildren: true })
    await flush()
    assert.equal(normalizeTaskDue(w.controller.getSnapshot().feed!, '503'), '2026-12-14', 'the list really did carry the old date')
    assert.deepEqual(w.controller.getSnapshot().shown.get('503'), { start: null, due: '2026-12-16' }, 'and the bar did not go back')
    open(w.scheduleGate)
    await flush()
    assert.deepEqual(w.controller.shownWindowOf('503'), { start: null, due: '2026-12-16' })
    assert.equal(w.stored.get('503')?.due, '2026-12-16')
  })

  it('does not let a list that was REQUESTED before the answer but arrives after it put the old dates back', async () => {
    const w = await ready()
    GANTT_TIMING.refetchDelayMs = 60_000 // no quiet refresh after the save: the only list in play is the one requested before it
    w.feedGate.hold = true
    w.controller.setQuery({ projectId: 31, includeChildren: true }) // requested now, answered later: read before the write, so it carries the old dates
    w.controller.move('503', { kind: 'move', deltaDays: 2 })
    await flush()
    assert.ok(w.calls.length === 1 && !w.controller.getSnapshot().saving.has('503'), 'the save has been answered')
    open(w.feedGate)
    await flush()
    assert.equal(normalizeTaskDue(w.controller.getSnapshot().feed!, '503'), '2026-12-14', 'the late list did arrive, with the old date')
    assert.deepEqual(w.controller.getSnapshot().shown.get('503'), { start: null, due: '2026-12-16' }, 'a list asked for before the write finished is not believed')
    w.controller.disconnect()
  })

  it('ignores a stale list twice after the answer, then takes the server\'s word (the old dates are not defended for ever)', async () => {
    const w = await ready()
    w.lag.on = true // a read replica that is behind: every list still carries the old dates
    w.controller.move('503', { kind: 'move', deltaDays: 2 })
    await flush()
    const stillThere = () => assert.deepEqual(w.controller.getSnapshot().shown.get('503'), { start: null, due: '2026-12-16' })
    stillThere() // stale list 1: the quiet refresh after the save
    w.controller.setQuery({ projectId: 31, includeChildren: true, from: '2026-12-01' })
    await flush()
    stillThere() // stale list 2
    w.controller.setQuery({ projectId: 31, includeChildren: true, from: '2026-12-02' })
    await flush()
    assert.equal(w.controller.getSnapshot().shown.has('503'), false, 'stale list 3 is believed: the old dates are not defended for ever')
    assert.equal(normalizeTaskDue(w.controller.getSnapshot().feed!, '503'), '2026-12-14')
  })

  it('does not look at a quiet refresh that fails: the screen stays as it was', async () => {
    const w = await ready()
    w.controller.move('503', { kind: 'move', deltaDays: 2 })
    w.feedFail.next = 'The server is busy.'
    await flush()
    const snapshot = w.controller.getSnapshot()
    assert.equal(snapshot.phase, 'ready')
    assert.equal(snapshot.error, null)
    assert.deepEqual(snapshot.shown.get('503'), { start: null, due: '2026-12-16' })
  })

  it('drops an answer that arrives after the screen has gone away', async () => {
    const w = world()
    w.feedGate.hold = true
    w.controller.setQuery({ projectId: 31 })
    w.controller.disconnect()
    open(w.feedGate)
    await flush()
    assert.equal(w.controller.getSnapshot().feed, null)
    assert.equal(w.controller.getSnapshot().phase, 'loading')
  })
})

describe('moves of one task that overlap', () => {
  it('sends one request at a time per task: a second move waits and goes out against what the first answer says is stored', async () => {
    const w = await ready()
    w.scheduleGate.hold = true
    w.controller.move('503', { kind: 'move', deltaDays: 1 })
    w.controller.move('503', { kind: 'move', deltaDays: 1 })
    assert.equal(w.calls.length, 1, 'the second is queued, not sent')
    assert.deepEqual(w.controller.getSnapshot().shown.get('503'), { start: null, due: '2026-12-16' }, 'but it is already shown: 14 + 1 + 1')
    open(w.scheduleGate)
    await flush()
    assert.equal(w.calls.length, 2)
    assert.deepEqual(w.calls[1].body, { due_date: '2026-12-16', expected: { planned_start_date: null, due_date: '2026-12-15' }, via: 'gantt' })
  })

  it('keeps only the newest of several queued moves: three presses cost two requests', async () => {
    const w = await ready()
    w.scheduleGate.hold = true
    for (let press = 0; press < 3; press += 1) w.controller.move('503', { kind: 'move', deltaDays: 1 })
    open(w.scheduleGate)
    await flush()
    assert.equal(w.calls.length, 2)
    assert.equal(w.calls[1].body.due_date, '2026-12-17')
    assert.deepEqual(w.controller.shownWindowOf('503'), { start: null, due: '2026-12-17' })
    assert.equal(w.stored.get('503')?.due, '2026-12-17')
  })
})

describe('a 409: somebody else changed the dates', () => {
  async function conflicted() {
    const w = await ready()
    w.stored.set('503', { start: null, due: '2026-12-20' }) // somebody moved it behind my back
    w.controller.move('503', { kind: 'move', deltaDays: 1 })
    await flush()
    return w
  }

  it('shows THEIR dates, keeps my move for the choice, says who and what, and takes no further move of that task until one is chosen', async () => {
    const w = await conflicted()
    const snapshot = w.controller.getSnapshot()
    const entry = snapshot.pending.entries['503']
    assert.equal(entry.phase, 'conflict')
    assert.deepEqual(snapshot.shown.get('503'), { start: null, due: '2026-12-20' })
    assert.equal(snapshot.live?.text, 'Dry run. Meera Joshi changed the dates to 20 Dec while you were moving it. Choose Use mine or Keep theirs.')
    const refused = w.controller.plan('503', { kind: 'move', deltaDays: 1 })
    assert.equal(refused.ok === false && refused.code, 'conflict')
  })

  it('"Use mine" sends my dates again with THEIR dates as what it expects, and wins if nobody has changed it since', async () => {
    const w = await conflicted()
    w.controller.resolve('503', 'mine')
    await flush()
    assert.equal(w.calls.length, 2)
    assert.deepEqual(w.calls[1].body, { due_date: '2026-12-15', expected: { planned_start_date: null, due_date: '2026-12-20' }, via: 'gantt' })
    assert.deepEqual(w.controller.shownWindowOf('503'), { start: null, due: '2026-12-15' })
    assert.equal(w.stored.get('503')?.due, '2026-12-15')
  })

  it('"Keep theirs" accepts their dates and sends nothing', async () => {
    const w = await conflicted()
    GANTT_TIMING.refetchDelayMs = 60_000
    w.controller.resolve('503', 'theirs')
    await flush()
    assert.equal(w.calls.length, 1)
    assert.deepEqual(w.controller.getSnapshot().shown.get('503'), { start: null, due: '2026-12-20' })
    assert.equal(w.controller.getSnapshot().pending.entries['503'].phase, 'settled')
    assert.equal(w.controller.getSnapshot().live?.text, 'Dry run. Kept their dates')
    w.controller.disconnect()
  })

  it('"Use mine" that meets yet another change is a new 409, not a silent overwrite', async () => {
    const w = await conflicted()
    w.stored.set('503', { start: null, due: '2026-12-22' })
    w.controller.resolve('503', 'mine')
    await flush()
    assert.equal(w.controller.getSnapshot().pending.entries['503'].phase, 'conflict')
    assert.deepEqual(w.controller.getSnapshot().shown.get('503'), { start: null, due: '2026-12-22' })
  })
})

describe('read-only', () => {
  it('refuses every move with the host\'s sentence, shows it, and sends nothing', async () => {
    const w = await ready()
    w.controller.setReadOnlyReason('This timeline belongs to another team.')
    const outcome = w.controller.plan('503', { kind: 'move', deltaDays: 1 })
    assert.deepEqual(outcome, { ok: false, code: 'read-only', message: 'This timeline belongs to another team.' })
    w.controller.move('503', { kind: 'move', deltaDays: 1 })
    w.controller.move('507', { kind: 'drop', day: day('2026-12-18') })
    await flush()
    assert.equal(w.calls.length, 0)
    assert.equal(w.controller.getSnapshot().notices.at(-1)?.text, 'This timeline belongs to another team.')
    w.controller.setReadOnlyReason(null)
    assert.equal(w.controller.plan('503', { kind: 'move', deltaDays: 1 }).ok, true, 'and allowed again when it is not')
  })

  it('says a refusal once however many times it is asked for', async () => {
    const w = await ready()
    for (let n = 0; n < 4; n += 1) w.controller.move('501', { kind: 'move', deltaDays: 1 })
    assert.equal(w.controller.getSnapshot().notices.filter((notice) => notice.text.includes('Reopen it first')).length, 1)
  })
})

describe('"Move dependents": one batch, all or nothing', () => {
  function proposal(w: World) {
    const feed = w.controller.getSnapshot().feed!
    return proposeMoveDependents({ feed, rootTaskIds: ['505'] })
  }

  it('sends ONE request holding every move, with only the date keys and what each task expects, and shows the moves at once', async () => {
    const w = await ready()
    const plan = proposal(w)
    assert.equal(plan.moves.length, 1)
    w.scheduleGate.hold = true
    const answer = w.controller.moveDependents(plan)
    assert.deepEqual(w.controller.getSnapshot().shown.get('510'), { start: '2026-12-31', due: '2027-01-01' }, 'shown before the server answers')
    open(w.scheduleGate)
    assert.deepEqual(await answer, { ok: true, moved: 1 })
    assert.equal(w.batches.length, 1)
    assert.equal(w.calls.length, 0, 'not one request per task')
    assert.deepEqual(w.batches[0], { via: 'gantt', moves: [{ task_id: '510', expected: { planned_start_date: '2026-12-28', due_date: '2026-12-29' }, planned_start_date: '2026-12-31', due_date: '2027-01-01' }] })
    assert.equal(w.controller.getSnapshot().live?.text, 'Moved 1 task later')
    assert.deepEqual(w.controller.getSnapshot().shown.get('510'), { start: '2026-12-31', due: '2027-01-01' }, 'and kept: the list that follows cannot undo it either')
  })

  it('on a refusal moves nothing, says why in one notice with a line for each task the server named, and leaves no task half-moved', async () => {
    const w = await ready()
    w.batchScripted.push({
      kind: 'refused',
      status: 422,
      message: 'Nothing was moved because one of the moves was refused.',
      items: [
        { taskId: '510', reason: 'Meera Joshi changed the dates of this task while you were working on it.', code: 'schedule_changed', current: { start: '2026-12-29', due: '2026-12-30' } },
        { taskId: '506', reason: 'This move was fine, but another of the batch was not.', code: 'rolled_back', current: null },
      ],
      errors: null,
    })
    const result = await w.controller.moveDependents(proposal(w))
    assert.deepEqual(result, { ok: false, message: 'Nothing was moved because one of the moves was refused.' })
    const snapshot = w.controller.getSnapshot()
    assert.equal(snapshot.shown.size, 0, 'no bar moved')
    assert.deepEqual(Object.keys(snapshot.pending.entries), [], 'and nothing is left half-done')
    assert.equal(snapshot.notices.at(-1)?.text, 'No task was moved. Nothing was moved because one of the moves was refused.')
    assert.deepEqual(snapshot.notices.at(-1)?.details, ['Sign-off: Meera Joshi changed the dates of this task while you were working on it.'], 'the one the server named, not the one it rolled back')
  })

  it('on a network failure moves nothing and says so', async () => {
    const w = await ready()
    w.batchScripted.push({ kind: 'failed', status: null, message: 'The server could not be reached.' })
    const result = await w.controller.moveDependents(proposal(w))
    assert.equal(result.ok, false)
    assert.equal(w.controller.getSnapshot().shown.size, 0)
    assert.equal(w.controller.getSnapshot().notices.at(-1)?.text, 'No task was moved. The server could not be reached.')
  })

  it('will not start while a move of one of its tasks is still on its way, and says to wait', async () => {
    const w = await ready()
    w.scheduleGate.hold = true
    w.controller.move('510', { kind: 'move', deltaDays: 1 })
    const result = await w.controller.moveDependents(proposal(w))
    assert.deepEqual(result, { ok: false, message: 'Wait until the changes that are being saved are done, then try again.' })
    assert.equal(w.batches.length, 0)
  })

  it('refuses a proposal of more than 100 moves rather than splitting it, and refuses an empty one', async () => {
    const w = await ready()
    const move = proposal(w).moves[0]
    const long = { moves: Array.from({ length: 101 }, () => move), blocked: [] }
    assert.deepEqual(await w.controller.moveDependents(long), { ok: false, message: 'Too many tasks to move at once. Move some of them by hand.' })
    assert.deepEqual(await w.controller.moveDependents({ moves: [], blocked: [] }), { ok: false, message: 'There is nothing to move.' })
    assert.equal(w.batches.length, 0)
  })

  it('is refused in a read-only screen', async () => {
    const w = await ready()
    w.controller.setReadOnlyReason('Look only.')
    assert.deepEqual(await w.controller.moveDependents(proposal(w)), { ok: false, message: 'Look only.' })
    assert.equal(w.batches.length, 0)
  })
})
