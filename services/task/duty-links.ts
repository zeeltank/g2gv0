/**
 * Tasks and the job-role duties they are instances of (S1, 30 Dec 2026, item B): the calls behind the Assign Task suggestions and the "Duty links" list.
 * Back end: hp_erp `routes/duty_links.php` (DutyLinksController). The organisation and the person come from the token, never from here.
 *
 *   GET  /task-management/duty-suggestions?title=&assignee_id=   up to three duties of the assignee's roles that look like the title (reads only)
 *   GET  /task-management/duty-link-proposals                    the tasks with no duty and the duty each looks like (managers and HR; reads only)
 *   POST /task-management/duty-link-proposals/approve            a person said yes: one task, one duty each (at most 50)
 *   POST /task-management/duty-link-proposals/skip               a person said no: the task leaves the list
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'

export type DutySuggestion = { id: number; duty: string; jobrole: string; score: number; exact: boolean }

export type DutyProposal = {
  task_id: number
  title: string
  status: string
  due_date: string | null
  assignee_id: number
  /** The assignee's name, as the organisation holds it. */
  assignee: string
  duty_id: number
  duty: string
  jobrole: string
  score: number
}

export type DutyProposalPage = {
  status: number
  message: string
  data: DutyProposal[]
  meta: { more: boolean; scanned: number; next_offset: number; threshold: number }
}

/** What happened to one task of an approve or a skip. `linked` and `skipped` are the two yeses; `already` means it had a duty by then; the rest are refusals. */
export type DutyDecisionStatus = 'linked' | 'already' | 'skipped' | 'not_found' | 'forbidden' | 'no_task' | 'no_duty'

export type DutyDecision = { task_id: number; duty_id: number; status: DutyDecisionStatus }

const auth = (context: LaravelContext) => ({ token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear })

export const dutyLinksService = {
  suggestions: (context: LaravelContext, title: string, assigneeId: string) =>
    apiClient.get<{ status: number; message: string; data: DutySuggestion[] }>('/task-management/duty-suggestions', {
      ...auth(context), title, assignee_id: assigneeId,
    }),

  proposals: (context: LaravelContext, page: { limit?: number; offset?: number } = {}) =>
    apiClient.get<DutyProposalPage>('/task-management/duty-link-proposals', {
      ...auth(context), limit: String(page.limit ?? 25), offset: String(page.offset ?? 0),
    }),

  approve: (context: LaravelContext, items: Array<{ task_id: number; duty_id: number }>) =>
    apiClient.post<{ status: number; message: string; data: DutyDecision[] }>('/task-management/duty-link-proposals/approve', { ...auth(context), items }),

  skip: (context: LaravelContext, items: Array<{ task_id: number }>) =>
    apiClient.post<{ status: number; message: string; data: DutyDecision[] }>('/task-management/duty-link-proposals/skip', { ...auth(context), items }),
}
