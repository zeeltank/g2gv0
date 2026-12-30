/**
 * "May I create a task?" (30 Dec 2026).
 *
 *   GET /task-management/create-right  ->  { status: 1, data: { can_create: boolean } }
 *
 * The answer is Role and Permissions' (Add on the Task Management Dashboard row, an administrator always) and is about the person the bearer token belongs to: the page names neither the person nor
 * the organisation. The Task Management Dashboard, the Task Calendar and a project's backlog hide their "Assign Task" / "Assign" buttons when it says no (components/domain/task/use-may-create-task.ts).
 * The "Needs your attention" card does not call this: its task lookup carries the same word (services/task/finding-tasks.ts).
 *
 * A question that fails, or an older server that has no such route, is not an error the person has to act on: the caller then decides from the menu the person already holds
 * (lib/task/create-right.ts).
 */

import { apiClient } from '@/services/core'

interface Envelope {
  status?: number
  data?: { can_create?: unknown }
}

/** The server's word on whether this person may create a task: only a real boolean counts (not 1, not "1", not a missing field, which is an older server). */
export function readCanCreate(body: unknown): boolean | null {
  const flag = (body as Envelope | null)?.data?.can_create
  return typeof flag === 'boolean' ? flag : null
}

/** The service as an interface, so a hook takes it as a parameter and a test replaces it with a fake. */
export interface TaskCreateRightApi {
  /** True or false when the server said, null when it answered without saying. A failed question rejects, as it came. */
  get(): Promise<boolean | null>
}

export const taskCreateRightService: TaskCreateRightApi = {
  async get() {
    return readCanCreate(await apiClient.get<Envelope>('/task-management/create-right'))
  },
}
