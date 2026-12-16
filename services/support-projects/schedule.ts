/**
 * The schedule routes, answered in a way that keeps what a 409 says.
 *
 * `PUT /task-management/workspace/{id}/schedule` and `POST /task-management/schedule/batch` (CONTRACT D5). `apiClient` throws an `ApiError` for any answer that is not 2xx, and an `ApiError`
 * keeps only `message`, `errors` and `detail` of the body: the 409's `code` and `current` (the dates somebody else stored and who stored them) are gone by the time a screen could use them,
 * and without them there is no "Use mine / Keep theirs". So these two calls read the answer themselves and return what happened as a value, never a throw:
 *
 *   saved     200: the dates the server stored (what a bar is drawn from from now on)
 *   conflict  409 `schedule_changed`: somebody else's dates, who, when
 *   refused   any other 4xx: the server's own sentence (403 "You can change a task only if...", 422 "The start date cannot be after the due date.", 404...) and its field errors
 *   failed    5xx, no answer, an answer that cannot be read: nothing is known to have been written; the bar goes back
 *
 * The request is built as `updateTaskSchedule` builds it (the payload, then `token`, `sub_institute_id`, `syear`), with the bearer header `apiClient` sends. It is not a second way of
 * talking to the server: it is the same one with the answer kept. `fetch` is a parameter so a test can answer for it.
 */

import { buildApiUrl } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { parseDay } from '@/lib/gantt/dates'
import { apiId, toId, type DateWindow } from '@/lib/gantt/model'
import type {
  GanttDependencyWire,
  ScheduleBatchBody,
  ScheduleBody,
  ScheduleResource,
} from '@/types/support-projects'

export type ScheduleOutcome =
  | { kind: 'saved'; message: string; window: DateWindow; schedule: ScheduleResource; dependencies: GanttDependencyWire[] | null }
  | { kind: 'conflict'; message: string; current: DateWindow; updatedBy: string | null; updatedAt: string | null }
  | { kind: 'refused'; status: number; message: string; errors: Record<string, string[]> | null }
  | { kind: 'failed'; status: number | null; message: string }

export interface BatchItemReason {
  taskId: string
  /** The server's sentence for this move. */
  reason: string
  /** `forbidden`, `not_found`, `validation`, `refused`, `schedule_changed` (a stale version: see `current`), `rolled_back` (this move was fine, another of the batch was not). Null when the answer gave none. */
  code: string | null
  /** For a stale version: the dates that are stored now. */
  current: DateWindow | null
}

export type BatchOutcome =
  | { kind: 'saved'; message: string; batchId: string | null; results: Array<{ taskId: string; window: DateWindow | null }> }
  | { kind: 'refused'; status: number; message: string; items: BatchItemReason[]; errors: Record<string, string[]> | null }
  | { kind: 'failed'; status: number | null; message: string }

export interface TransportOptions {
  /** Defaults to the global `fetch`, looked up at the time of the call. */
  fetch?: typeof fetch
  signal?: AbortSignal
  /** Ask for the derived state of the moved task's edges in the answer, so a violation shows at once (D5). */
  includeDependencies?: boolean
}

type Rec = Record<string, unknown>

function isRecord(value: unknown): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sentence(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

/** A date from an answer: a strict day, or null for "no date". `undefined` means the answer did not carry the key at all. */
function dayOrNull(value: unknown): string | null | undefined {
  if (value === null) return null
  if (value === undefined) return undefined
  return parseDay(value) === null ? undefined : (value as string)
}

function errorsOf(body: unknown): Record<string, string[]> | null {
  if (!isRecord(body) || !isRecord(body.errors)) return null
  const out: Record<string, string[]> = {}
  for (const [key, value] of Object.entries(body.errors)) {
    if (Array.isArray(value)) out[key] = value.filter((item): item is string => typeof item === 'string')
    else if (typeof value === 'string') out[key] = [value]
  }
  return Object.keys(out).length > 0 ? out : null
}

type Reply = { ok: true; status: number; body: unknown } | { ok: false; message: string }

async function send(method: 'PUT' | 'POST', path: string, context: LaravelContext, payload: object, options: TransportOptions): Promise<Reply> {
  const doFetch = options.fetch ?? globalThis.fetch
  try {
    const response = await doFetch(buildApiUrl(path), {
      method,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(context.token ? { Authorization: `Bearer ${context.token}` } : {}),
      },
      body: JSON.stringify({ ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear }),
      signal: options.signal,
    })
    let body: unknown
    try {
      body = await response.json()
    } catch {
      body = undefined
    }
    return { ok: true, status: response.status, body }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return { ok: false, message: 'The request was cancelled.' }
    return { ok: false, message: 'The server could not be reached.' }
  }
}

function windowOfSchedule(raw: unknown): { window: DateWindow; schedule: ScheduleResource } | null {
  if (!isRecord(raw)) return null
  const start = dayOrNull(raw.planned_start_date)
  const due = dayOrNull(raw.due_date)
  if (start === undefined || due === undefined) return null
  const hours = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
  const text = (value: unknown) => (typeof value === 'string' ? value : null)
  const taskId = toId(raw.task_id)
  if (taskId === null) return null
  return {
    window: { start, due },
    schedule: {
      task_id: taskId,
      planned_start_date: start,
      due_date: due,
      time_start: text(raw.time_start),
      time_end: text(raw.time_end),
      estimated_hours: hours(raw.estimated_hours),
      actual_hours: hours(raw.actual_hours),
      remaining_hours: hours(raw.remaining_hours),
    },
  }
}

/** `PUT /task-management/workspace/{id}/schedule` with a Gantt body (`scheduleBody` in `lib/gantt/intents.ts`). */
export async function scheduleTask(context: LaravelContext, taskId: string, body: ScheduleBody, options: TransportOptions = {}): Promise<ScheduleOutcome> {
  const id = apiId(taskId)
  if (id === null) throw new RangeError(`taskId is not an id: ${JSON.stringify(taskId)}`)
  const payload: ScheduleBody = options.includeDependencies ? { ...body, include: 'dependencies' } : body
  const reply = await send('PUT', `/task-management/workspace/${id}/schedule`, context, payload, options)
  if (!reply.ok) return { kind: 'failed', status: null, message: reply.message }

  const { status, body: answer } = reply
  const message = isRecord(answer) ? sentence(answer.message) : null

  if (status >= 200 && status < 300) {
    const data = isRecord(answer) && isRecord(answer.data) ? answer.data : null
    const parsed = data ? windowOfSchedule(data.schedule) : null
    if (!parsed) return { kind: 'failed', status, message: 'The server saved the change but its answer could not be read. Reload to see the dates.' }
    const dependencies = Array.isArray(data?.dependencies) ? (data?.dependencies as GanttDependencyWire[]) : null
    return { kind: 'saved', message: message ?? 'Schedule updated.', window: parsed.window, schedule: parsed.schedule, dependencies }
  }

  if (status === 409 && isRecord(answer) && answer.code === 'schedule_changed' && isRecord(answer.current)) {
    const start = dayOrNull(answer.current.planned_start_date)
    const due = dayOrNull(answer.current.due_date)
    if (start !== undefined && due !== undefined) {
      return {
        kind: 'conflict',
        message: message ?? 'Someone else changed the dates of this task while you were moving it.',
        current: { start, due },
        updatedBy: sentence(answer.current.updated_by_name),
        updatedAt: sentence(answer.current.updated_at),
      }
    }
  }

  if (status >= 400 && status < 500) {
    return { kind: 'refused', status, message: message ?? `The server refused the change (HTTP ${status}).`, errors: errorsOf(answer) }
  }
  return { kind: 'failed', status, message: `The server had a problem (HTTP ${status}).` }
}

function itemReasons(answer: unknown, request: ScheduleBatchBody): BatchItemReason[] {
  const reasons: BatchItemReason[] = []
  // The producer puts `results` at the top of a refusal (and inside `data` on success); both are read.
  const results = isRecord(answer) && isRecord(answer.data) && Array.isArray(answer.data.results) ? answer.data.results : isRecord(answer) && Array.isArray(answer.results) ? answer.results : []
  for (const result of results as unknown[]) {
    if (!isRecord(result) || result.ok === true) continue
    const taskId = toId(result.task_id)
    if (taskId === null) continue
    let current: DateWindow | null = null
    if (isRecord(result.current)) {
      const start = dayOrNull(result.current.planned_start_date)
      const due = dayOrNull(result.current.due_date)
      if (start !== undefined && due !== undefined) current = { start, due }
    }
    reasons.push({
      taskId,
      // The producer's word is `message`; `reason` is what the bulk routes of the same module call it.
      reason: sentence(result.message) ?? sentence(result.reason) ?? 'This move could not be made.',
      code: typeof result.code === 'string' && result.code !== '' ? result.code : null,
      current,
    })
  }
  if (reasons.length > 0) return reasons
  // Laravel validation: `moves.2.due_date` names the third move of the request.
  const errors = errorsOf(answer)
  if (errors) {
    for (const [key, messages] of Object.entries(errors)) {
      const match = /^moves\.(\d+)\./.exec(key)
      const move = match ? request.moves[Number(match[1])] : undefined
      const taskId = move ? toId(move.task_id) : null
      if (taskId !== null && messages[0] && !reasons.some((r) => r.taskId === taskId)) reasons.push({ taskId, reason: messages[0], code: 'validation', current: null })
    }
  }
  return reasons
}

/** `POST /task-management/schedule/batch`: all moves in one transaction, all or nothing (DT-16). A refusal says why per task. */
export async function scheduleBatch(context: LaravelContext, body: ScheduleBatchBody, options: TransportOptions = {}): Promise<BatchOutcome> {
  const reply = await send('POST', '/task-management/schedule/batch', context, body, options)
  if (!reply.ok) return { kind: 'failed', status: null, message: reply.message }
  const { status, body: answer } = reply
  const message = isRecord(answer) ? sentence(answer.message) : null

  if (status >= 200 && status < 300) {
    const data = isRecord(answer) && isRecord(answer.data) ? answer.data : null
    const results: Array<{ taskId: string; window: DateWindow | null }> = []
    let ok = data !== null && Array.isArray(data.results)
    for (const result of (ok ? (data?.results as unknown[]) : [])) {
      if (!isRecord(result) || result.ok === false) {
        ok = false
        break
      }
      const taskId = toId(result.task_id)
      if (taskId === null) {
        ok = false
        break
      }
      const parsed = windowOfSchedule(result.schedule)
      results.push({ taskId, window: parsed ? parsed.window : null })
    }
    if (!ok) {
      const items = itemReasons(answer, body)
      return items.length > 0
        ? { kind: 'refused', status, message: message ?? 'Some of the moves could not be made, so none was.', items, errors: errorsOf(answer) }
        : { kind: 'failed', status, message: 'The server answered the batch in a way this screen could not read. Reload to see the dates.' }
    }
    return { kind: 'saved', message: message ?? 'Schedule updated.', batchId: data && typeof data.batch_id === 'string' ? data.batch_id : null, results }
  }

  if (status >= 400 && status < 500) {
    return { kind: 'refused', status, message: message ?? `The server refused the changes (HTTP ${status}).`, items: itemReasons(answer, body), errors: errorsOf(answer) }
  }
  return { kind: 'failed', status, message: `The server had a problem (HTTP ${status}).` }
}
