/**
 * THE GANTT'S DATA OWNER: reads the feed, keeps the moves that are on their way, writes through the schedule routes, refetches by B1's policy, and says what happened (no DOM, no React).
 *
 * The view is a function of a snapshot of this object (`useSyncExternalStore`). It is a plain class so that everything that decides whether a bar stays where the person dropped it can be
 * tested without a browser, and so the latest state is always readable inside an event handler (a ref copy of React state is a stale-closure bug waiting for a slow server; SP-29).
 *
 * ── WHAT IT KEEPS RIGHT (CONTRACT D10, SP-29) ────────────────────────────────
 *
 *   OPTIMISTIC     `commit(plan)` shows the new dates at once (`snapshot.shown`) and sends the request.
 *   ONE IN FLIGHT  per task; the newest intent waits and goes out against what the first answer says is stored (lib/gantt/pending.ts).
 *   NEVER UNDONE   by a list that was requested before the write finished: `fetchFeed` reads the clock BEFORE it asks, and the reducer ignores a list for a task that has a move on its way
 *                  or whose answer is newer than the list. This is the fix for the Task Calendar's "a slow save snaps the event back" (the dev database answers a write in 3 to 4.5 s).
 *   ROLLED BACK    on a failure: the bar returns, the server's own sentence is kept for the banner, Retry sends the newest intent again.
 *   A CHOICE       on a 409: the bar shows THEIR dates until the person picks "Use mine" or "Keep theirs".
 *
 * Nothing here sends a message of any kind; it only talks to the schedule and Gantt routes.
 */

import { civilFromDays } from '@/lib/gantt/dates'
import { fitsInOneBatch, toBatchBody, type MoveDependentsProposal } from '@/lib/gantt/deps'
import { planIntent, writeFor, type DragIntent, type Plan, type PlanResult, type Refusal } from '@/lib/gantt/intents'
import { liveMessage } from '@/lib/gantt/keyboard'
import { ancestorKeys } from '@/lib/gantt/layout'
import {
  GanttFeedError,
  normalizeFeed,
  taskOf,
  taskWindows,
  windowOf,
  type DateWindow,
  type GanttFeed,
  type GanttTaskData,
  type TaskId,
} from '@/lib/gantt/model'
import {
  EMPTY_PENDING,
  canBeginMove,
  confirmedVersion,
  requestBody,
  savingTaskIds,
  shownWindows,
  step,
  type PendingAction,
  type PendingRequest,
  type PendingState,
} from '@/lib/gantt/pending'
import { getLaravelContext, isLaravelContextReady, type LaravelContext } from '@/lib/laravel-context'
import { taskService } from '@/services/task'
import { scheduleBatch, scheduleTask, type BatchOutcome, type ScheduleOutcome } from '@/services/task/schedule'
import type { GanttFeedParams, GanttFeedResponse } from '@/types/gantt'

/** Tuning that tests turn down; the screen never changes it. */
export const GANTT_TIMING = {
  /** After a saved move, how long the controller waits (so that several moves share one list) before it asks for a fresh list. */
  refetchDelayMs: 700,
}

export interface GanttNotice {
  id: number
  text: string
  details: readonly string[]
}

export interface GanttPerson {
  id: string
  name: string
}

/** A project or a workstream the feed has shown, for the filters' lists and chips. A workstream names the project it sits under. */
export interface GanttScopeOption {
  id: string
  name: string
  projectId: string | null
}

export interface GanttSnapshot {
  phase: 'loading' | 'ready' | 'error'
  feed: GanttFeed | null
  error: string | null
  /** The HTTP status of the answer that failed, where there was one (a 422 over the server's cap is told apart from a broken connection). */
  errorStatus: number | null
  /** A new query is being read while the previous frame is still on screen. */
  refreshing: boolean
  pending: PendingState
  /** The dates to draw instead of the feed's: moves on their way, conflicts, answers not yet confirmed by a later list. */
  shown: ReadonlyMap<TaskId, DateWindow>
  saving: ReadonlySet<TaskId>
  /** Everybody who has had work on this timeline since it opened, so that a filter does not shrink its own list. */
  people: readonly GanttPerson[]
  /** The projects and the workstreams the feed has shown since it opened (a filter on one of them does not take it out of its own list). */
  projects: readonly GanttScopeOption[]
  workstreams: readonly GanttScopeOption[]
  notices: readonly GanttNotice[]
  /** The newest polite announcement; `id` changes with every message so a repeated sentence is read again. */
  live: { id: number; text: string } | null
  /** Rows the feed sent that could not be drawn (not counting ongoing responsibilities, which are left out on purpose). */
  skipped: number
}

export interface GanttControllerDeps {
  context: () => LaravelContext
  ready: (context: LaravelContext) => boolean
  getFeed: (context: LaravelContext, params: GanttFeedParams) => Promise<GanttFeedResponse>
  scheduleTask: typeof scheduleTask
  scheduleBatch: typeof scheduleBatch
  now: () => Date
}

const DEFAULT_DEPS: GanttControllerDeps = {
  context: () => getLaravelContext(),
  ready: isLaravelContextReady,
  getFeed: (context, params) => taskService.getGanttFeed(context, params),
  scheduleTask: (...args) => scheduleTask(...args),
  scheduleBatch: (...args) => scheduleBatch(...args),
  now: () => new Date(),
}

/** A move that is refused before anything is sent, for a reason `planIntent` does not know about. */
export interface GuardRefusal {
  ok: false
  code: 'read-only' | 'not-found' | 'conflict'
  message: string
}

export type MoveOutcome = Plan | Refusal | GuardRefusal

export type BatchResult = { ok: true; moved: number } | { ok: false; message: string }

const SKIPPED_CODES = new Set(['row-kind', 'row-id', 'row-duplicate', 'unscheduled'])

const TOO_MANY = 'Too many tasks to move at once. Move some of them by hand.'
const BUSY = 'Wait until the changes that are being saved are done, then try again.'

export class GanttController {
  private readonly deps: GanttControllerDeps
  private readonly listeners = new Set<() => void>()
  private snapshot: GanttSnapshot
  /** The two views of the pending state are rebuilt only when it changes, so a screen that keys a memo on them is not woken by a notice or an announcement. */
  private derivedFrom: PendingState | null = null
  private shown: ReadonlyMap<TaskId, DateWindow> = new Map()
  private saving: ReadonlySet<TaskId> = new Set()

  private feed: GanttFeed | null = null
  private phase: GanttSnapshot['phase'] = 'loading'
  private error: string | null = null
  private errorStatus: number | null = null
  private refreshing = false
  private pending: PendingState = EMPTY_PENDING
  private notices: GanttNotice[] = []
  private live: GanttSnapshot['live'] = null
  private people = new Map<string, string>()
  private peopleList: readonly GanttPerson[] = []
  private projectMap = new Map<string, GanttScopeOption>()
  private projectList: readonly GanttScopeOption[] = []
  private workstreamMap = new Map<string, GanttScopeOption>()
  private workstreamList: readonly GanttScopeOption[] = []
  private noticeCounter = 0
  private liveCounter = 0

  private params: GanttFeedParams = {}
  private queryKey: string | null = null
  private fetchToken = 0
  private connected = false
  private readOnlyReason: string | null = null
  private refetchTimer: ReturnType<typeof setTimeout> | null = null

  constructor(deps: Partial<GanttControllerDeps> = {}) {
    this.deps = { ...DEFAULT_DEPS, ...deps }
    this.snapshot = this.build()
  }

  /* ── the store ───────────────────────────────────────────────────────── */

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = (): GanttSnapshot => this.snapshot

  private build(): GanttSnapshot {
    if (this.derivedFrom !== this.pending) {
      this.derivedFrom = this.pending
      this.shown = shownWindows(this.pending)
      this.saving = savingTaskIds(this.pending)
    }
    return {
      phase: this.phase,
      feed: this.feed,
      error: this.error,
      errorStatus: this.errorStatus,
      refreshing: this.refreshing,
      pending: this.pending,
      shown: this.shown,
      saving: this.saving,
      people: this.peopleList,
      projects: this.projectList,
      workstreams: this.workstreamList,
      notices: this.notices,
      live: this.live,
      skipped: this.feed ? this.feed.problems.filter((problem) => SKIPPED_CODES.has(problem.code)).length : 0,
    }
  }

  private changed(): void {
    this.snapshot = this.build()
    for (const listener of [...this.listeners]) listener()
  }

  /** The screen is on the page: answers may be shown. */
  connect(): void {
    this.connected = true
  }

  /** The screen has left: late answers are dropped and nothing is scheduled. Requests already sent cannot be taken back, and are not meant to be. */
  disconnect(): void {
    this.connected = false
    if (this.refetchTimer !== null) clearTimeout(this.refetchTimer)
    this.refetchTimer = null
  }

  setReadOnlyReason(reason: string | null): void {
    this.readOnlyReason = reason === null || reason.trim() === '' ? null : reason.trim()
  }

  /* ── reading ─────────────────────────────────────────────────────────── */

  /** A new query. The same query again does nothing. */
  setQuery(params: GanttFeedParams): void {
    const key = JSON.stringify(params)
    if (key === this.queryKey) return
    this.queryKey = key
    this.params = params
    void this.fetchFeed(this.feed ? 'params' : 'initial')
  }

  /** "Try again" after an error. */
  reload(): void {
    void this.fetchFeed('initial')
  }

  private scheduleRefetch(): void {
    if (!this.connected) return
    if (this.refetchTimer !== null) clearTimeout(this.refetchTimer)
    this.refetchTimer = setTimeout(() => {
      this.refetchTimer = null
      void this.fetchFeed('quiet')
    }, GANTT_TIMING.refetchDelayMs)
  }

  private async fetchFeed(mode: 'initial' | 'params' | 'quiet'): Promise<void> {
    const context = this.deps.context()
    if (!this.deps.ready(context)) return
    const token = ++this.fetchToken
    // The clock is read BEFORE the request goes out, not when the answer comes: a list that was requested before a write finished may carry the dates from before it (SP-29).
    const issuedAt = this.pending.clock
    if (mode === 'initial') {
      this.phase = 'loading'
      this.error = null
      this.errorStatus = null
      this.changed()
    } else if (mode === 'params') {
      this.refreshing = true
      this.changed()
    }
    try {
      const response = await this.deps.getFeed(context, this.params)
      if (!this.connected || token !== this.fetchToken) return
      const feed = normalizeFeed(response.data, { now: this.deps.now() })
      this.pending = step(this.pending, { type: 'refetch', windows: taskWindows(feed), issuedAt }).state
      this.feed = feed
      this.phase = 'ready'
      this.error = null
      this.errorStatus = null
      this.refreshing = false
      this.rememberPeople(feed)
      this.rememberScope(feed)
      this.changed()
    } catch (reason) {
      if (!this.connected || token !== this.fetchToken) return
      // A quiet refresh that fails changes nothing the person can see; the next move or reload asks again.
      if (mode === 'quiet') return
      this.phase = 'error'
      this.refreshing = false
      const status = typeof (reason as { status?: unknown } | null)?.status === 'number' ? ((reason as { status: number }).status) : null
      this.errorStatus = status
      this.error = reason instanceof GanttFeedError ? 'The answer of the server could not be read.' : reason instanceof Error && reason.message.trim() !== '' ? reason.message : 'The timeline could not be loaded.'
      this.changed()
    }
  }

  private rememberPeople(feed: GanttFeed): void {
    let grew = false
    for (const row of feed.rows) {
      const assignee = taskOf(row)?.assignee
      if (assignee && assignee.name !== '' && this.people.get(assignee.id) !== assignee.name) {
        this.people.set(assignee.id, assignee.name)
        grew = true
      }
      // A person's group is named by its key (`group:person:12`): the header of the tasks of somebody who has no project.
      const owner = row.kind === 'group' ? /^group:person:(\d+)$/.exec(row.key)?.[1] : undefined
      if (owner !== undefined && row.title !== '' && this.people.get(owner) !== row.title) {
        this.people.set(owner, row.title)
        grew = true
      }
    }
    if (grew) this.peopleList = [...this.people].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }

  /** The projects and workstreams the feed shows, kept for the filters: a list that shrank to what was chosen could not be widened again. */
  private rememberScope(feed: GanttFeed): void {
    let grewProjects = false
    let grewWorkstreams = false
    for (const row of feed.rows) {
      if (row.kind === 'project' && this.projectMap.get(row.id)?.name !== row.title) {
        this.projectMap.set(row.id, { id: row.id, name: row.title, projectId: null })
        grewProjects = true
      } else if (row.kind === 'workstream') {
        let projectId: string | null = null
        for (const above of ancestorKeys(feed, row.key)) {
          const parent = feed.byKey.get(above)
          if (parent?.kind === 'project') {
            projectId = parent.id
            break
          }
        }
        const known = this.workstreamMap.get(row.id)
        if (known?.name !== row.title || known.projectId !== projectId) {
          this.workstreamMap.set(row.id, { id: row.id, name: row.title, projectId })
          grewWorkstreams = true
        }
      }
    }
    if (grewProjects) this.projectList = [...this.projectMap.values()].sort((a, b) => a.name.localeCompare(b.name))
    if (grewWorkstreams) this.workstreamList = [...this.workstreamMap.values()].sort((a, b) => a.name.localeCompare(b.name))
  }

  /* ── finding things ──────────────────────────────────────────────────── */

  private find(taskId: TaskId): { task: GanttTaskData; title: string } | null {
    const feed = this.feed
    if (!feed) return null
    const key = feed.keysByTaskId.get(taskId)?.[0]
    const row = key === undefined ? undefined : feed.byKey.get(key)
    const task = row ? taskOf(row) : null
    return row && task ? { task, title: row.title } : null
  }

  private referenceYear(): number | undefined {
    return this.feed ? civilFromDays(this.feed.meta.today).year : undefined
  }

  /** The dates a task is shown with now: a move on its way, else the feed's. */
  shownWindowOf(taskId: TaskId): DateWindow | null {
    const found = this.find(taskId)
    if (!found) return null
    return this.snapshot.shown.get(taskId) ?? windowOf(found.task)
  }

  /* ── announcing ──────────────────────────────────────────────────────── */

  announce(text: string | null): void {
    if (!text) return
    this.live = { id: ++this.liveCounter, text }
    this.changed()
  }

  /** A sentence for the alert banner. The same sentence again replaces the one on screen instead of stacking. */
  notify(text: string, details: readonly string[] = []): void {
    this.notices = [...this.notices.filter((notice) => notice.text !== text), { id: ++this.noticeCounter, text, details }].slice(-3)
    this.changed()
  }

  dismissNotice(id: number): void {
    this.notices = this.notices.filter((notice) => notice.id !== id)
    this.changed()
  }

  /* ── moving ──────────────────────────────────────────────────────────── */

  /** What an intent would do to a task, or why it cannot be done. Nothing is sent and nothing is kept: a drag asks this on every step. */
  plan(taskId: TaskId, intent: DragIntent): MoveOutcome {
    if (this.readOnlyReason) return { ok: false, code: 'read-only', message: this.readOnlyReason }
    const found = this.find(taskId)
    if (!found) return { ok: false, code: 'not-found', message: 'That task is not on this timeline any more.' }
    if (!canBeginMove(this.pending, taskId)) return { ok: false, code: 'conflict', message: 'Someone else changed this task. Choose Use mine or Keep theirs first.' }
    return planIntent(found.task, this.snapshot.shown.get(taskId) ?? windowOf(found.task), intent)
  }

  /** Say why a move was refused. "Unchanged" is not a refusal and is silent. */
  refuse(refusal: Refusal | GuardRefusal): void {
    if (refusal.code === 'unchanged') return
    this.notify(refusal.message)
  }

  /** Plan and, when allowed, commit: the keyboard and the date popover. Returns the outcome so a caller can keep its own state in step. */
  move(taskId: TaskId, intent: DragIntent): MoveOutcome {
    const outcome = this.plan(taskId, intent)
    if (outcome.ok) this.commit(outcome)
    else this.refuse(outcome)
    return outcome
  }

  /** A move that is allowed: it is shown at once and sent. */
  commit(plan: Plan): void {
    const found = this.find(plan.taskId)
    if (!found) return
    const expected = confirmedVersion(this.pending, plan.taskId, found.task.version)
    this.announce(liveMessage({ type: 'planned', plan }, { title: found.title, referenceYear: this.referenceYear() }))
    this.apply({ type: 'move', taskId: plan.taskId, target: plan.target, write: plan.write, expected })
  }

  private apply(action: PendingAction): void {
    const result = step(this.pending, action)
    this.pending = result.state
    this.changed()
    for (const request of result.send) void this.send(request)
  }

  private async send(request: PendingRequest): Promise<void> {
    let outcome: ScheduleOutcome
    try {
      outcome = await this.deps.scheduleTask(this.deps.context(), request.taskId, requestBody(request))
    } catch (reason) {
      outcome = { kind: 'failed', status: null, message: reason instanceof Error ? reason.message : 'The change could not be saved.' }
    }
    const title = this.find(request.taskId)?.title
    switch (outcome.kind) {
      case 'saved':
        this.apply({ type: 'ack', taskId: request.taskId, seq: request.seq, schedule: outcome.window })
        this.announce(liveMessage({ type: 'saved' }, { title }))
        this.scheduleRefetch()
        break
      case 'conflict':
        this.apply({ type: 'conflict', taskId: request.taskId, seq: request.seq, current: outcome.current, message: outcome.message, updatedBy: outcome.updatedBy, updatedAt: outcome.updatedAt })
        this.announce(liveMessage({ type: 'conflict', message: outcome.message, current: outcome.current, updatedBy: outcome.updatedBy }, { title, referenceYear: this.referenceYear() }))
        break
      case 'refused':
      case 'failed':
        // The failure banner is an alert, so it is announced by being inserted; nothing is added to the polite region.
        this.apply({ type: 'fail', taskId: request.taskId, seq: request.seq, message: outcome.message })
        break
    }
  }

  /** "Try again" on a failed move. */
  retry(taskId: TaskId): void {
    this.apply({ type: 'retry', taskId })
  }

  /** Leave a failed move where it is: the bar is already back. */
  dismissFailure(taskId: TaskId): void {
    this.apply({ type: 'dismiss', taskId })
  }

  /** The 409 choice: "Use mine" sends my dates again against theirs; "Keep theirs" accepts theirs. */
  resolve(taskId: TaskId, choice: 'mine' | 'theirs'): void {
    const title = this.find(taskId)?.title
    this.apply({ type: 'resolve', taskId, choice })
    if (choice === 'theirs') {
      this.announce(title ? `${title}. Kept their dates` : 'Kept their dates')
      this.scheduleRefetch()
    }
  }

  /* ── "Move dependents": one batch, all or nothing ────────────────────── */

  async moveDependents(proposal: MoveDependentsProposal): Promise<BatchResult> {
    if (this.readOnlyReason) return { ok: false, message: this.readOnlyReason }
    if (proposal.moves.length === 0) return { ok: false, message: 'There is nothing to move.' }
    if (!fitsInOneBatch(proposal)) return { ok: false, message: TOO_MANY }
    for (const move of proposal.moves) {
      const entry = this.pending.entries[move.taskId]
      if (entry && (entry.phase === 'inflight' || entry.phase === 'conflict')) return { ok: false, message: BUSY }
      if (!this.find(move.taskId)) return { ok: false, message: 'A task in this list is not on the timeline any more. Close this and look again.' }
    }

    // Every task goes in flight in the pending state, so that no list can undo it while the one request is on its way. The reducer's own requests are not sent one by one: they are the
    // bookkeeping of ONE batch.
    const requests: PendingRequest[] = []
    for (const move of proposal.moves) {
      const found = this.find(move.taskId) as { task: GanttTaskData; title: string }
      const expected = confirmedVersion(this.pending, move.taskId, found.task.version)
      const result = step(this.pending, { type: 'move', taskId: move.taskId, target: move.to, write: writeFor(move.from, move.to), expected })
      this.pending = result.state
      requests.push(...result.send)
    }
    this.changed()
    const expectedOf = new Map(requests.map((request) => [request.taskId, request.expected]))

    let outcome: BatchOutcome
    try {
      outcome = await this.deps.scheduleBatch(
        this.deps.context(),
        toBatchBody(proposal, (taskId) => expectedOf.get(taskId) ?? (this.find(taskId) as { task: GanttTaskData }).task.version),
      )
    } catch (reason) {
      outcome = { kind: 'failed', status: null, message: reason instanceof Error ? reason.message : 'The changes could not be saved.' }
    }

    if (outcome.kind === 'saved') {
      const stored = new Map(outcome.results.map((result) => [result.taskId, result.window]))
      for (const request of requests) this.apply({ type: 'ack', taskId: request.taskId, seq: request.seq, schedule: stored.get(request.taskId) ?? request.target })
      const moved = requests.length
      this.announce(`Moved ${moved} ${moved === 1 ? 'task' : 'tasks'} later`)
      this.scheduleRefetch()
      return { ok: true, moved }
    }

    // All or nothing: no bar moves, one sentence says why, and the tasks the server named are listed.
    for (const request of requests) {
      this.apply({ type: 'fail', taskId: request.taskId, seq: request.seq, message: outcome.message })
      this.apply({ type: 'dismiss', taskId: request.taskId })
    }
    const details = outcome.kind === 'refused' ? outcome.items.filter((item) => item.code !== 'rolled_back').map((item) => `${this.find(item.taskId)?.title ?? 'A task'}: ${item.reason}`) : []
    const text = `No task was moved. ${outcome.message}`
    this.notify(text, details)
    if (outcome.kind === 'refused' && outcome.items.some((item) => item.code === 'schedule_changed')) this.scheduleRefetch()
    return { ok: false, message: outcome.message }
  }
}
