/**
 * THE TEST KIT OF THE GANTT COMPONENT (not a test: `npm test` globs `*.test.ts(x)` only).
 *
 * `mountGantt` renders the real `GanttView` in the repo's fake browser (lib/scaffolds/dom-test-kit.ts) with only two things replaced, the way the repo's other screen tests do it:
 *
 *   - `taskService.getGanttFeed` answers with a feed written in the shape the producer writes (lib/gantt/fixtures.ts, which is typed against the wire types);
 *   - `fetch` answers the schedule routes as a small fake of the real server: it keeps the dates it has stored, checks `expected` against them (a mismatch is the 409 of CONTRACT D5), and can be
 *     told to be slow, to fail, or to hold an answer until the test lets it go (the dev database answers a write in 3 to 4.5 seconds, SP-29).
 *
 * jsdom has no layout and no `PointerEvent`: positions come from the `clientX` of the events the test sends, and `pointer()` builds a mouse event of the pointer type with the pointer fields a
 * browser would give it. Nothing here is a model of what a browser does with real pointers; that is the lead's check.
 */

import assert from 'node:assert/strict'
import { mock } from 'node:test'
import type { GanttFeedData, GanttTaskFields, GanttTaskRowWire, WireId } from '../../types/gantt'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { conflictBody } from '../gantt/fixtures'

export { disposeAll }

/** Asserts there is no element. Never `assert.equal(node, null)`: a failing equal on a DOM node prints its whole object graph and takes the test process down with it (out of memory). */
export function absent(value: unknown, message?: string): void {
  assert.ok(value === null, message ?? 'expected no element')
}
export type Kit = Awaited<ReturnType<typeof kit>>

export interface ScheduleCall {
  method: string
  url: string
  taskId: string | null
  /** The body without the three keys that say who is asking, which every request of the app carries. */
  body: Record<string, unknown>
  /** `token`, `sub_institute_id` and `syear`, as the body carried them. */
  context: Record<string, unknown>
}

export interface FakeServer {
  /** Every schedule request, in the order it was made. */
  calls: ScheduleCall[]
  /** The dates the fake server has stored, by task id. */
  stored: Map<string, { start: string | null; due: string | null }>
  /** Milliseconds every schedule answer waits (0: answered in the next tick). */
  delayMs: number
  /** While true an answer is not sent until `release()`; the request is already recorded. */
  hold: boolean
  /** Send the answers that are being held. */
  release: () => void
  /** The next schedule answer is this HTTP status and message instead of the success. */
  failNext: { status: number; message: string; body?: Record<string, unknown> } | null
  /** Stored dates somebody else wrote: the next request for this task finds them (and, with `expected`, is refused as stale). */
  changeBehindMyBack: (taskId: string, dates: { start?: string | null; due?: string | null }) => void
}

export interface GanttHarness {
  k: Kit
  server: FakeServer
  /** The params of every feed request. */
  feedRequests: Array<Record<string, unknown>>
  /** While `hold` is true a feed request is not answered; `release()` answers the ones waiting. `failWith` makes the next feed request fail with this message. */
  feedGate: { hold: boolean; failWith: string | null; /** The HTTP status the failure carries (an `ApiError` has one); null for a failure with none. */ failStatus: number | null; release: () => void }
  /** What the next feed answers with. Change it, then wait for a refetch. */
  feed: { current: GanttFeedData }
  props: Record<string, unknown>
  /** What the project list was asked (a `TimelineBody` mount that offers the Project filter). */
  projectAsks: Array<Record<string, unknown>>
  /** Every state a timeline host was asked to keep (a `TimelineBody` mount only): what the address would hold. */
  states: Array<{ scale: string; filters: Record<string, unknown> }>
  rerender: (changes?: Record<string, unknown>) => Promise<void>
  opened: string[]
  scales: string[]
  filters: Array<Record<string, unknown>>
  /** Waits for the promises of the fake server and the controller to settle. */
  settle: (ms?: number) => Promise<void>
  q: (selector: string) => HTMLElement | null
  qa: (selector: string) => HTMLElement[]
  bar: (key: string) => HTMLElement
  row: (key: string) => HTMLElement
  /** A pointer-type event with the fields React and a browser's pointer events carry; jsdom has no PointerEvent. */
  pointer: (type: string, target: Element, init?: { x?: number; y?: number; id?: number; button?: number; primary?: boolean; kind?: string }) => Promise<boolean>
  press: (target: Element, key: string, modifiers?: { shift?: boolean; alt?: boolean; ctrl?: boolean }) => Promise<boolean>
  /** A pointer let go on `target` and the click a browser sends right after it, in one step: the two arrive in the same task, not a render apart. */
  release: (target: Element, init?: { x?: number; id?: number }) => Promise<void>
}

export interface MountOptions {
  feed: GanttFeedData
  props?: Record<string, unknown>
  /** No session in the browser: the screen must not ask anything. */
  session?: boolean
  /** Milliseconds a schedule answer waits. */
  delayMs?: number
  /** Time between a saved move and the quiet refetch; the screen's own is long. */
  refetchDelayMs?: number
  /** The first feed request waits until the test releases it. */
  holdFeed?: boolean
  /** Mount a timeline of Project Management (`TimelineBody`) instead of the bare `GanttView`. The answers of the option services are written here, in the shapes the services return. */
  timeline?: { mode: 'project' | 'portfolio'; projectId?: string; users?: Array<{ id: string; name: string }>; projects?: Array<{ id: string; name: string }> }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** The task fields of every row that has a task, by task id: the dates the fake server starts with. */
function storedFrom(feed: GanttFeedData): Map<string, { start: string | null; due: string | null }> {
  const stored = new Map<string, { start: string | null; due: string | null }>()
  const take = (id: WireId, fields: Pick<GanttTaskFields, 'start' | 'due'>) => stored.set(String(id), { start: fields.start, due: fields.due })
  for (const row of feed.rows) {
    if (row.kind === 'task') take(row.id, row as GanttTaskRowWire)
    else if (row.kind === 'ticket' && row.task) take(row.task.id, row.task)
  }
  for (const entry of feed.unscheduled ?? []) if (typeof entry === 'object') take(entry.id, entry)
  return stored
}

export async function mountGantt(options: MountOptions): Promise<GanttHarness> {
  const k = await kit()
  // The fake browser outlives a test, so a test that wants no session has to remove the last one's.
  if (options.session !== false) k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  else k.w.localStorage.removeItem('userData')
  const { taskService } = await import('../../services/task')
  const { GanttView, NO_GANTT_FILTERS, TimelineBody } = await import('../../components/domain/gantt')
  const { GANTT_TIMING } = await import('../../components/domain/gantt/gantt-controller')
  GANTT_TIMING.refetchDelayMs = options.refetchDelayMs ?? 5

  const feed = { current: clone(options.feed) }
  const feedRequests: Array<Record<string, unknown>> = []
  const waiting: Array<() => void> = []
  const feedGate: GanttHarness['feedGate'] = {
    hold: options.holdFeed === true,
    failWith: null,
    failStatus: null,
    release: () => {
      feedGate.hold = false
      for (const go of waiting.splice(0)) go()
    },
  }
  mock.method(taskService, 'getGanttFeed', (async (_context: unknown, params: Record<string, unknown>) => {
    feedRequests.push(clone(params))
    if (feedGate.hold) await new Promise<void>((resolve) => waiting.push(resolve))
    if (feedGate.failWith !== null) {
      const message = feedGate.failWith
      const status = feedGate.failStatus
      feedGate.failWith = null
      feedGate.failStatus = null
      throw Object.assign(new Error(message), status === null ? {} : { status })
    }
    // The answer is written when it is asked for, from what the server has stored: a list requested before a write finished carries the old dates.
    const answer = clone(feed.current)
    return { status: 1, message: 'ok', data: answer }
  }) as never)
  mock.method(taskService, 'getProjectOptions', (async () => ({ status: 1, message: 'ok', data: { departments: [{ id: '3', name: 'Team Alpha' }, { id: '4', name: 'Team Beta' }], users: options.timeline?.users ?? [] } })) as never)
  const projectAsks: Array<Record<string, unknown>> = []
  mock.method(taskService, 'getProjectRecords', (async (_context: unknown, asked: Record<string, unknown>) => {
    projectAsks.push(clone(asked))
    const list = options.timeline?.projects ?? []
    return { status: 1, message: 'ok', data: { projects: list, pagination: { current_page: 1, last_page: 1, per_page: 100, total: list.length } } }
  }) as never)

  const held: Array<() => void> = []
  const server: FakeServer = {
    calls: [],
    stored: storedFrom(options.feed),
    delayMs: options.delayMs ?? 0,
    hold: false,
    release: () => {
      for (const send of held.splice(0)) send()
    },
    failNext: null,
    changeBehindMyBack: (taskId, dates) => {
      const now = server.stored.get(taskId) ?? { start: null, due: null }
      server.stored.set(taskId, { start: dates.start === undefined ? now.start : dates.start, due: dates.due === undefined ? now.due : dates.due })
    },
  }

  mock.method(globalThis, 'fetch', (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = String(input)
    const whole = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : {}
    const { token, sub_institute_id: subInstituteId, syear, ...body } = whole
    const match = /\/task-management\/workspace\/(\d+)\/schedule/.exec(url)
    const call: ScheduleCall = { method: init?.method ?? 'GET', url, taskId: match ? match[1] : null, body, context: { token, sub_institute_id: subInstituteId, syear } }
    server.calls.push(call)
    const respond = (status: number, payload: unknown) => new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } })
    const answer = async (make: () => Response): Promise<Response> => {
      await new Promise<void>((resolve) => {
        const go = () => setTimeout(resolve, server.delayMs)
        if (server.hold) held.push(go)
        else go()
      })
      return make()
    }

    if (match) {
      return answer(() => {
        const taskId = match[1]
        const fail = server.failNext
        if (fail) {
          server.failNext = null
          return respond(fail.status, fail.body ?? { status: 0, message: fail.message })
        }
        const now = server.stored.get(taskId) ?? { start: null, due: null }
        const expected = body.expected as { planned_start_date: string | null; due_date: string | null } | undefined
        if (expected && (expected.planned_start_date !== now.start || expected.due_date !== now.due)) {
          return respond(409, conflictBody({ planned_start_date: now.start, due_date: now.due }))
        }
        const next = {
          start: 'planned_start_date' in body ? (body.planned_start_date as string | null) : now.start,
          due: 'due_date' in body ? (body.due_date as string | null) : now.due,
        }
        server.stored.set(taskId, next)
        return respond(200, {
          status: 1,
          message: 'Schedule updated.',
          data: { schedule: { task_id: taskId, planned_start_date: next.start, due_date: next.due, time_start: null, time_end: null, estimated_hours: null, actual_hours: null, remaining_hours: null } },
        })
      })
    }

    if (url.endsWith('/task-management/schedule/batch')) {
      return answer(() => {
        const moves = (body.moves ?? []) as Array<{ task_id: string; planned_start_date?: string; due_date?: string; expected?: { planned_start_date: string | null; due_date: string | null } }>
        const fail = server.failNext
        if (fail) {
          server.failNext = null
          return respond(fail.status, fail.body ?? { status: 0, message: fail.message })
        }
        const results = moves.map((move, index) => {
          const taskId = String(move.task_id)
          const now = server.stored.get(taskId) ?? { start: null, due: null }
          const next = { start: move.planned_start_date ?? now.start, due: move.due_date ?? now.due }
          server.stored.set(taskId, next)
          return { index, task_id: taskId, ok: true, moved: true, schedule: { task_id: taskId, planned_start_date: next.start, due_date: next.due, time_start: null, time_end: null, estimated_hours: null, actual_hours: null, remaining_hours: null } }
        })
        return respond(200, { status: 1, message: 'Schedule updated.', data: { batch_id: 'b-1', results } })
      })
    }
    return respond(404, { status: 0, message: 'No such route in the fake server.' })
  }) as never)

  const opened: string[] = []
  const scales: string[] = []
  const filtersSeen: Array<Record<string, unknown>> = []
  const states: GanttHarness['states'] = []
  const props: Record<string, unknown> = options.timeline
    ? {
        mode: options.timeline.mode,
        projectId: options.timeline.projectId,
        state: { scale: 'day', filters: NO_GANTT_FILTERS },
        // What a page would do with the address: remember it. The test hands it back with `rerender({ state })`, as the router would.
        onStateChange: (next: { scale: string; filters: Record<string, unknown> }) => states.push(clone(next)),
        onOpenTask: (taskId: string) => opened.push(taskId),
        ...options.props,
      }
    : {
        params: { projectId: 31 },
        scale: 'day',
        filters: NO_GANTT_FILTERS,
        onScaleChange: (scale: string) => scales.push(scale),
        onFiltersChange: (next: Record<string, unknown>) => filtersSeen.push(next),
        onOpenTask: (taskId: string) => opened.push(taskId),
        ...options.props,
      }
  const render = async () => k.render(k.h(options.timeline ? TimelineBody : GanttView, props))
  await render()

  const settle = async (ms = 20) => {
    for (let round = 0; round < 3; round += 1) await k.tick(ms)
  }
  await settle()

  const harness: GanttHarness = {
    k,
    server,
    feedRequests,
    feedGate,
    feed,
    props,
    states,
    projectAsks,
    rerender: async (changes) => {
      Object.assign(props, changes ?? {})
      await render()
      await settle()
    },
    opened,
    scales,
    filters: filtersSeen,
    settle,
    q: (selector) => k.one(selector),
    qa: (selector) => k.all(selector),
    bar: (key) => {
      const found = k.one(`[data-gantt-bar="${key}"], [data-gantt-deadline="${key}"], [data-gantt-milestone="${key}"], [data-gantt-event="${key}"]`)
      if (!found) throw new Error(`no shape for ${key}`)
      return found
    },
    row: (key) => {
      const found = k.one(`[data-gantt-row="${key}"]`)
      if (!found) throw new Error(`no row ${key}`)
      return found
    },
    pointer: async (type, target, init = {}) => {
      let delivered = true
      await k.act(async () => {
        const event = new k.w.MouseEvent(type, { bubbles: true, cancelable: true, clientX: init.x ?? 0, clientY: init.y ?? 0, button: init.button ?? 0 })
        Object.defineProperties(event, {
          pointerId: { value: init.id ?? 1 },
          pointerType: { value: init.kind ?? 'mouse' },
          isPrimary: { value: init.primary ?? true },
          width: { value: 1 },
          height: { value: 1 },
          pressure: { value: type === 'pointerup' ? 0 : 0.5 },
        })
        delivered = target.dispatchEvent(event)
      })
      return delivered
    },
    release: async (target, init = {}) => {
      await k.act(async () => {
        const up = new k.w.MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: init.x ?? 0, clientY: 0, button: 0 })
        Object.defineProperties(up, { pointerId: { value: init.id ?? 1 }, pointerType: { value: 'mouse' }, isPrimary: { value: true }, pressure: { value: 0 } })
        target.dispatchEvent(up)
        const button = target.closest('button') ?? target
        button.dispatchEvent(new k.w.MouseEvent('click', { bubbles: true, cancelable: true }))
      })
    },
    press: async (target, key, modifiers = {}) => {
      let delivered = true
      await k.act(async () => {
        delivered = target.dispatchEvent(new k.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, shiftKey: modifiers.shift, altKey: modifiers.alt, ctrlKey: modifiers.ctrl }))
      })
      return delivered
    },
  }
  return harness
}
