/**
 * Exit access service: "exit closes the doors" on an exit case.
 *
 * Backed by the Laravel /api/offboarding/cases/{id}/access*, /handover and /final-dues endpoints (contract: Docs/week-2026-12-28/evidence-s2/e-contract.md, sections 1, 2 and 5) and, for the
 * "Hand over" button, by the two bulk endpoints that already exist (tasks: /task-management/workspace/bulk/reassign; reporting lines: /reporting-line/bulk).
 *
 * Called the way services/talent/offboarding.ts calls its endpoints: the shared apiClient, and `withLaravelParams(context)` in the query of a read and in the body of a write. Every refusal
 * arrives as an ApiError whose message is the server's own sentence (a rule is 422, no permission 403, not found 404).
 */

import { apiClient } from '@/services/core'
import { taskService } from '@/services/task'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

/** What every call answers: `message` is the server's sentence for a person (on a write, what was done). */
export interface ExitAccessResponse<T> {
  status: number
  message?: string
  data: T
}

/** The three states of the first door, "Work access". `due`: the last working day has passed and the gate already refuses work routes, but the daily job has not written it yet. */
export type WorkAccessState = 'open' | 'due' | 'closed'

/** The three states of the second door, "Login". */
export type LoginState = 'on' | 'due' | 'off'

export interface WorkAccessDoor {
  state: WorkAccessState
  /** The gate is already refusing it by date. */
  enforced: boolean
  /** The last day it is open, "YYYY-MM-DD". */
  closes_after: string | null
  /** When it was written closed, "YYYY-MM-DD HH:MM:SS". */
  closed_at: string | null
  /** A person's name, or "the daily job". */
  closed_by: string | null
}

export interface LoginDoor {
  state: LoginState
  enforced: boolean
  /** The last day the login works, "YYYY-MM-DD". */
  switches_off_after: string | null
  closed_at: string | null
  closed_by: string | null
}

/** What the three buttons of the card can do, and the sentence the server wrote for a person when one cannot. */
export type AccessAction = 'close_work' | 'switch_off_login' | 'restore'

/**
 * The card on an exit case. `available: false` says this server has not got the new columns yet: nothing else can be relied on then, so every other member may be missing.
 */
export interface ExitAccess {
  case_id: number | string
  available: boolean
  person?: { id: number | string; name: string } | null
  exit_status?: string | null
  withdrawn?: boolean
  last_working_day?: string | null
  /** The days after the last working day a person can still open their own payslips and documents. */
  grace_days?: number | null
  work_access?: WorkAccessDoor | null
  login?: LoginDoor | null
  restored_at?: string | null
  can?: Partial<Record<AccessAction, boolean>>
  why_not?: Partial<Record<AccessAction, string>>
}

/** The four kinds of work that can be waiting on a person who is leaving. */
export type HandoverKey = 'tasks' | 'reports' | 'interviews' | 'approvals'

export interface HandoverItem {
  id: number | string
  title: string
  /** Tasks: when it is due, "YYYY-MM-DD". */
  due?: string | null
  /** Interviews: when it is, "YYYY-MM-DD". */
  when?: string | null
}

export interface HandoverRow {
  key: HandoverKey | string
  title: string
  /** The real total. */
  count: number
  /** The first few, for the list on screen (at most 10). */
  items: HandoverItem[]
  /** Every id the "Hand over" button needs (at most 500). Absent on a row nobody can hand over. */
  ids?: Array<number | string>
  can_reassign: boolean
  /** What to do instead, on a row nobody can hand over from here. */
  note?: string | null
}

export interface ExitHandover {
  person?: { id: number | string; name: string } | null
  rows: HandoverRow[]
}

/** The answer of the task endpoint: one line per task, so a batch can mix the tasks the caller may move and the ones they may not. */
export interface TaskHandOverResult {
  results: Array<{ task_id: number | string; ok: boolean; reason: string | null }>
  summary: { succeeded: number; failed: number }
}

/** One line of the draft final dues. `status`: `ok` (has an `amount` and its `working`) or `needs_input` (no amount, no working, and one or more sentences in `needs`). */
export interface FinalDuesLine {
  key: string
  title: string
  status: 'ok' | 'needs_input' | string
  /** SIGNED: positive = the organisation owes the person (leave cash-in), negative = the person owes ("taken off": notice not served). Null on a line that needs input. */
  amount: number | null
  /** The same with two decimals and thousands separators ("-8,710.00"). */
  amount_text: string | null
  /** How the amount was worked out, in a sentence. Null on a line that needs input. */
  working: string | null
  /** What HR has to provide before the line can be worked out. */
  needs: string[]
}

/** How one day of pay is worked out for this draft, and what payroll itself divides by. Null on the card when the exit has no last working day. */
export interface FinalDuesDayOfPay {
  basis: string
  label: string
  /** The month the day is worked out for, "YYYY-MM". */
  month: string | null
  divisor: number | null
  payroll_divisor: number | null
}

export interface FinalDuesTotal {
  /** True while a line still needs input: there is then NO total (`amount` is null). */
  open: boolean
  amount: number | null
  amount_text: string | null
  /** What the lines that could be worked out come to, shown quietly while the total is open. */
  so_far: number | null
  so_far_text: string | null
  /** Why the total is open ("1 line still needs HR input."). */
  reason: string | null
}

/**
 * The DRAFT final dues of an exit case: `GET /offboarding/cases/{id}/final-dues` (contract section 5). Read only: there is no save, send or post. Administrator, HR manager and HR executive
 * only (anybody else is refused with a 403); a withdrawn exit is refused with a 422 and its own sentence; another organisation's case is a 404.
 */
export interface FinalDues {
  draft: boolean
  /** "Draft, to be checked by HR". */
  label: string
  /** An ISO code ("INR"). */
  currency: string
  person: { id: number | string; name: string } | null
  /** `voluntary` (a resignation) or the organisation's own word for an exit it ended. */
  exit_type: string | null
  notice_date: string | null
  last_working_day: string | null
  day_of_pay: FinalDuesDayOfPay | null
  lines: FinalDuesLine[]
  /** For HR to read: never added and never taken off. */
  info: Array<{ key: string; text: string }>
  /** Always shown under the lines. */
  not_included: string[]
  total: FinalDuesTotal
}

/** One person to choose from: the pick-list of current employees (people who left are no longer in it). */
export interface PickablePerson {
  value: string
  label: string
}

/**
 * The context of the signed-in person as the offboarding endpoints take it: every parameter `withLaravelParams` gives, as text (the same as services/talent/offboarding.ts). A value that
 * is not there is left out.
 */
function params(context: LaravelContext) {
  const query: Record<string, string> = {}
  Object.entries(withLaravelParams(context)).forEach(([key, value]) => {
    if (value !== undefined && value !== null) query[key] = String(value)
  })

  return query
}

function casePath(caseId: string | number) {
  return `/offboarding/cases/${encodeURIComponent(String(caseId))}`
}

/** A name as the pick-list writes it: first, middle and last name, whichever are there. */
function nameOf(user: { first_name?: string | null; middle_name?: string | null; last_name?: string | null }): string {
  return [user.first_name, user.middle_name, user.last_name].filter((part) => typeof part === 'string' && part.trim() !== '').join(' ')
}

export const exitAccessService = {
  /** The card: the two doors, who closed them and when, and which of the three buttons the signed-in person may press. */
  getExitAccess(context: LaravelContext, caseId: string | number) {
    return apiClient.get<ExitAccessResponse<ExitAccess>>(`${casePath(caseId)}/access`, params(context))
  },

  /** Closes work access now (the last working day must have passed). Answers with the fresh card and a sentence. */
  closeWorkAccess(context: LaravelContext, caseId: string | number) {
    return apiClient.post<ExitAccessResponse<ExitAccess>>(`${casePath(caseId)}/access/close-work`, { ...params(context) })
  },

  /** Switches the login off now. Nothing is deleted. */
  switchOffLogin(context: LaravelContext, caseId: string | number) {
    return apiClient.post<ExitAccessResponse<ExitAccess>>(`${casePath(caseId)}/access/switch-off-login`, { ...params(context) })
  },

  /** Gives access back. Only for an exit that was withdrawn. */
  restoreAccess(context: LaravelContext, caseId: string | number) {
    return apiClient.post<ExitAccessResponse<ExitAccess>>(`${casePath(caseId)}/access/restore`, { ...params(context) })
  },

  /** The draft final dues: one line per thing worked out, what HR still has to provide, what is not included, and the total once nothing is open. Read only. */
  getFinalDues(context: LaravelContext, caseId: string | number) {
    return apiClient.get<ExitAccessResponse<FinalDues>>(`${casePath(caseId)}/final-dues`, params(context))
  },

  /** What is waiting on the person: open tasks, the people who report to them, interviews they sit on, approvals waiting on them. */
  getExitHandover(context: LaravelContext, caseId: string | number) {
    return apiClient.get<ExitAccessResponse<ExitHandover>>(`${casePath(caseId)}/handover`, params(context))
  },

  /**
   * Hands every task in `ids` to one person, through the endpoint the task screens use. Ids go as text, as that endpoint always has them. One answer per task: the server may refuse some
   * (HR may not move every task), and says why for each.
   */
  handOverTasks(context: LaravelContext, ids: ReadonlyArray<number | string>, assigneeId: string | number) {
    return apiClient.post<ExitAccessResponse<TaskHandOverResult> & Partial<TaskHandOverResult>>('/task-management/workspace/bulk/reassign', {
      token: context.token,
      sub_institute_id: context.subInstituteId,
      syear: context.syear,
      task_ids: ids.map((id) => String(id)),
      assignee_id: String(assigneeId),
    })
  },

  /** Makes one person the manager of everybody in `ids`, through the reporting-line endpoint. */
  handOverReports(context: LaravelContext, ids: ReadonlyArray<number | string>, managerId: string | number) {
    const manager = Number.isInteger(Number(managerId)) && String(managerId).trim() !== '' ? Number(managerId) : managerId

    return apiClient.post<ExitAccessResponse<unknown>>('/reporting-line/bulk', {
      ...params(context),
      assignments: ids.map((id) => ({ user_id: Number.isInteger(Number(id)) ? Number(id) : id, manager_id: manager })),
    })
  },

  /**
   * The people a person can be handed over to: the organisation's current employees, from the same pick-list the task screens use (which no longer offers anybody who left).
   * Nothing here reads a person's status: the list is the server's.
   */
  async getPeople(context: LaravelContext): Promise<PickablePerson[]> {
    const people = await taskService.getAssignmentUsers(context)

    return (Array.isArray(people) ? people : [])
      .map((user) => ({ value: String(user.id), label: nameOf(user) }))
      .filter((person) => person.label !== '')
  },
}

export type ExitAccessService = typeof exitAccessService
