/**
 * "Task created" on the "Needs your attention" card (30 Dec 2026).
 *
 *   GET /task-management/finding-tasks?fingerprints=a:b:c,d:e:f   (up to 10)
 *     -> { status: 1, data: { items: { "<fingerprint>": { key, task: null | { id, title, status, due_date } } }, can_create: boolean } }
 *
 * The page sends FINDINGS (a finding's key without its date) and never a key, and it names neither the person nor the organisation: both come from the bearer token the shared client sends.
 * The answer carries, for each finding, the key its "Create task" must use (the server makes it, so one manager cannot ask after another's) and the task that key already made, if any.
 * It also carries `can_create`: whether Role and Permissions lets this person create a task from a finding (Add on the Task Management Dashboard row; an administrator always). The card
 * offers "Create task" by that word. A server that does not say (an older one) gives `canCreate: null`, and a question that fails is not an error the person has to act on: the card then
 * decides from the menu the person already holds, offers "Create task" with no memory, and says so.
 */

import { apiClient } from '@/services/core'

/** The task a finding already has, as the server describes it. `status` is the server's own word (PENDING, IN-PROGRESS, ON HOLD, COMPLETED). */
export interface FindingTask {
  id: string
  title: string
  status: string
  due_date: string | null
}

export interface FindingTaskItem {
  /** The idempotency key to send with the create. */
  key: string
  task: FindingTask | null
}

export type FindingTaskItems = Record<string, FindingTaskItem>

/** What the lookup gives back: the findings' keys and tasks, and the server's word on whether this person may create a task from a finding. */
export interface FindingTasksAnswer {
  items: FindingTaskItems
  /** Role and Permissions' answer for this person (data.can_create). Null when the server did not say. */
  canCreate: boolean | null
}

/** The service as an interface, so a screen takes it as a prop and a test replaces it with a fake. */
export interface FindingTasksApi {
  lookup(fingerprints: readonly string[]): Promise<FindingTasksAnswer>
}

interface Envelope {
  status?: number
  data?: { items?: unknown; can_create?: unknown }
}

function readTask(raw: unknown): FindingTask | null {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Record<string, unknown>
  if (row.id === undefined || row.id === null || String(row.id).trim() === '') return null
  return {
    id: String(row.id),
    title: typeof row.title === 'string' ? row.title : '',
    status: typeof row.status === 'string' ? row.status : '',
    due_date: typeof row.due_date === 'string' ? row.due_date : null,
  }
}

/**
 * The answer, read defensively: an entry with no key is dropped (a create without the server's key would not be remembered), and a task the server described badly is "no task", not a
 * guess. Only the fingerprints that were asked about are kept.
 */
export function readFindingTasks(body: unknown, asked: readonly string[]): FindingTaskItems {
  const items = (body as Envelope | null)?.data?.items
  const out: FindingTaskItems = {}
  if (!items || typeof items !== 'object') return out

  for (const fingerprint of asked) {
    const entry = (items as Record<string, unknown>)[fingerprint]
    if (!entry || typeof entry !== 'object') continue
    const key = (entry as Record<string, unknown>).key
    if (typeof key !== 'string' || key.trim() === '') continue
    out[fingerprint] = { key, task: readTask((entry as Record<string, unknown>).task) }
  }

  return out
}

/** The server's word on whether this person may create a task from a finding: only a real boolean counts (not 1, not "1", not a missing field, which is an older server). */
export function readCanCreate(body: unknown): boolean | null {
  const flag = (body as Envelope | null)?.data?.can_create
  return typeof flag === 'boolean' ? flag : null
}

/** The most findings one request may ask about. The server refuses more with a 422 (FindingTasksController::MAX_FINGERPRINTS), so a longer list is asked in parts, never as one long request. */
export const MAX_FINGERPRINTS_PER_CALL = 10

export const findingTasksService: FindingTasksApi = {
  async lookup(fingerprints) {
    if (fingerprints.length === 0) return { items: {}, canCreate: null }

    const parts: string[][] = []
    for (let from = 0; from < fingerprints.length; from += MAX_FINGERPRINTS_PER_CALL) parts.push(fingerprints.slice(from, from + MAX_FINGERPRINTS_PER_CALL))

    // A part that fails fails the whole lookup: a card that knew about some findings and not others would offer "Create task" on a finding that already has a task.
    const bodies = await Promise.all(parts.map((part) => apiClient.get<Envelope>('/task-management/finding-tasks', { fingerprints: part.join(',') })))

    // Every part is the same person asking, so every part says the same; a "no" from any of them is a no, and a "yes" needs all of them.
    const says = bodies.map(readCanCreate)
    const canCreate = says.includes(false) ? false : says.every((word) => word === true) ? true : null

    return { items: Object.assign({}, ...bodies.map((body, index) => readFindingTasks(body, parts[index]))) as FindingTaskItems, canCreate }
  },
}
