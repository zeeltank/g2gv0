/**
 * "My Talent" service: the signed-in employee's OWN onboarding, exit and summary.
 *
 * Backed by GET|POST /api/me/talent/* (hp_erp Docs/talent-management/EMPLOYEE-SCREENS-CONTRACT.md), answering `{ status: true, data }` and, on a refusal,
 * `{ status: false, message }` with 401 (sign-in), 404 (not yours, or not found) or 422 (a rule).
 *
 * NO SUBJECT IS SENT AND NONE MAY BE ADDED.
 * Unlike the HR services beside it, these calls carry no `user_id`, `employee_id`, `sub_institute_id` or the rest of withLaravelParams: the server resolves the
 * person and the organisation from the bearer token alone (apiClient adds it), and ignores anything the request says about either. A request that cannot
 * name another employee cannot be pointed at one - there is nothing here to tamper with, and nothing to forget to remove. If a screen ever needs somebody
 * else's record, that is an HR screen behind an HR gate, not a parameter on one of these.
 */

import { ApiError, apiClient } from '@/services/core'
import type {
  MyClearance,
  MyDocument,
  MyExit,
  MyJourney,
  MyOnboarding,
  MyResignationPayload,
  MyStage,
  MyTalentFailure,
  MyTalentSummary,
  MyTask,
} from '@/types/my-talent'

interface MyEnvelope<T> {
  status: boolean | number
  message?: string
  data: T
}

/* ------------------------------------------------------------------ *
 * The reasons an employee can give for resigning
 * ------------------------------------------------------------------ */

/**
 * The reasons the HR Offboarding center offers, minus the one that is not an employee's to choose.
 *
 * The HR center reads them from GET /offboarding/filters (OffboardingController::filters), which is behind `subject:hr_elevated`: an Employee is refused it, so
 * this screen cannot ask the same endpoint. The words below are therefore the same six, kept in step with that list by
 * lib/talent/my-talent-service.test.ts (it reads the controller when the back end is checked out beside this repo). "Involuntary/Termination" is left
 * out on purpose: it is what HR records when the organisation ends a contract, not something a person resigns for.
 *
 * The value IS the label, as it is in HR's list: `exit_reason` is stored as that text and HR's reports group by it.
 */
export const MY_EXIT_REASONS: ReadonlyArray<{ value: string; label: string }> = [
  'Better Opportunity',
  'Career Change',
  'Personal Reasons',
  'Relocation',
  'Health Issues',
].map((reason) => ({ value: reason, label: reason }))

/** The longest `notes` and `exit_reason` the server accepts (POST /exit/resign). */
export const MY_EXIT_NOTES_MAX = 2000
export const MY_EXIT_REASON_MAX = 191

/* ------------------------------------------------------------------ *
 * Failures, in words
 * ------------------------------------------------------------------ */

export const MY_TALENT_SESSION_ENDED = 'Your session has ended. Sign in again to continue.'
export const MY_TALENT_OFFLINE = 'The server could not be reached. Check your connection and try again.'

/** The generic sentence ApiError writes when the server sent none of its own ("API Error: 500 Internal Server Error"). */
function isGenericApiMessage(message: string) {
  return /^API Error:\s*\d{3}/.test(message.trim())
}

/**
 * Turns whatever a call threw into the sentence to print, and says what kind of failure it was (a refusal and a lost sign-in cannot be fixed by trying again;
 * a dropped connection and a 500 can). The server's own sentence is kept when it wrote one; `fallback` stands in when it did not.
 */
export function describeMyTalentFailure(error: unknown, fallback: string): MyTalentFailure {
  if (error instanceof ApiError) {
    const own = error.message && !isGenericApiMessage(error.message) ? error.message : null
    const fields: Record<string, string> = {}
    for (const [field, sentences] of Object.entries(error.errors ?? {})) {
      const first = Array.isArray(sentences) ? sentences.find((sentence) => typeof sentence === 'string' && sentence.trim() !== '') : null
      if (first) fields[field] = first
    }

    if (error.status === 401) return { kind: 'session', message: MY_TALENT_SESSION_ENDED, fields }
    if (error.status === 403) return { kind: 'refused', message: own ?? 'You do not have permission to perform this action.', fields }
    if (error.status === 404) return { kind: 'missing', message: own ?? fallback, fields }
    if (error.status === 422) {
      // Laravel's own "The given data was invalid." says nothing; the first field's sentence does.
      const generic = !own || /^the given data was invalid/i.test(own)
      return { kind: 'rule', message: generic ? (Object.values(fields)[0] ?? fallback) : own, fields }
    }
    return { kind: 'fault', message: own ?? fallback, fields }
  }

  // fetch itself rejects with a TypeError when there is no connection at all.
  if (error instanceof TypeError) return { kind: 'network', message: MY_TALENT_OFFLINE, fields: {} }
  if (error instanceof Error && error.message) return { kind: 'fault', message: error.message, fields: {} }
  return { kind: 'fault', message: fallback, fields: {} }
}

/* ------------------------------------------------------------------ *
 * Reading the answers: a missing key is an empty list, never a crash
 * ------------------------------------------------------------------ */

function unwrap<T>(response: MyEnvelope<T> | null | undefined): T | null {
  if (!response || response.status === false || response.status === 0) {
    throw new Error(response?.message || 'The server did not accept that request.')
  }
  return response.data ?? null
}

function listOf<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : []
}

function normaliseSummary(data: MyTalentSummary | null): MyTalentSummary {
  return {
    onboarding: data?.onboarding ?? null,
    exit: data?.exit ?? null,
    internal_jobs_open: Number(data?.internal_jobs_open ?? 0) || 0,
  }
}

function normaliseOnboarding(data: MyOnboarding | null): MyOnboarding | null {
  if (!data || !data.journey) return null
  return {
    journey: data.journey as MyJourney,
    stages: listOf<MyStage>(data.stages),
    tasks: listOf<MyTask>(data.tasks),
    documents: listOf<MyDocument>(data.documents),
  }
}

function normaliseExit(data: MyExit | null): MyExit | null {
  if (!data) return null
  return { ...data, can_withdraw: data.can_withdraw === true, exit_interview_done: data.exit_interview_done === true, clearances: listOf<MyClearance>(data.clearances) }
}

/* ------------------------------------------------------------------ *
 * The calls
 * ------------------------------------------------------------------ */

export const myTalentService = {
  /** GET /me/talent/summary - the dashboard's three rows. */
  async getSummary(): Promise<MyTalentSummary> {
    return normaliseSummary(unwrap(await apiClient.get<MyEnvelope<MyTalentSummary | null>>('/me/talent/summary')))
  },

  /** GET /me/talent/onboarding - null when HR has not started a journey for this person. */
  async getOnboarding(): Promise<MyOnboarding | null> {
    return normaliseOnboarding(unwrap(await apiClient.get<MyEnvelope<MyOnboarding | null>>('/me/talent/onboarding')))
  },

  /**
   * POST /me/talent/onboarding/tasks/{id}/complete - completes ONE task, and only one that is the caller's own; anything else is a 404. Idempotent: a task that is
   * already complete answers 200 and writes nothing a second time.
   */
  async completeTask(taskId: number): Promise<{ message: string }> {
    if (!Number.isInteger(taskId) || taskId <= 0) throw new Error('That task could not be identified.')
    const response = await apiClient.post<MyEnvelope<unknown>>(`/me/talent/onboarding/tasks/${taskId}/complete`, {})
    unwrap(response)
    return { message: response?.message || 'Task marked complete.' }
  },

  /** GET /me/talent/exit - null when the person has no active or recent case. */
  async getExit(): Promise<MyExit | null> {
    return normaliseExit(unwrap(await apiClient.get<MyEnvelope<MyExit | null>>('/me/talent/exit')))
  },

  /**
   * POST /me/talent/exit/resign - opens the caller's OWN resignation. The body is exactly what the contract lists; `notes` is left out when nothing was written.
   * 422 when the person already has an active case.
   */
  async resign(payload: MyResignationPayload): Promise<MyExit | null> {
    const notes = payload.notes?.trim()
    const body: MyResignationPayload = {
      last_working_day: payload.last_working_day,
      exit_reason: payload.exit_reason,
      ...(notes ? { notes } : {}),
    }
    return normaliseExit(unwrap(await apiClient.post<MyEnvelope<MyExit | null>>('/me/talent/exit/resign', body)))
  },

  /** POST /me/talent/exit/withdraw - cancels the caller's OWN resignation while it is still `initiated` (a soft cancel, never a delete). 422 otherwise. */
  async withdraw(): Promise<MyExit | null> {
    return normaliseExit(unwrap(await apiClient.post<MyEnvelope<MyExit | null>>('/me/talent/exit/withdraw', {})))
  },
}
