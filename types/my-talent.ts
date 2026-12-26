/**
 * "My Talent": an employee's OWN onboarding, exit and summary.
 *
 * Mirrors the payloads of GET|POST /api/me/talent/* (App\Http\Controllers\Api\Me\MyTalentController), as written in
 * hp_erp Docs/talent-management/EMPLOYEE-SCREENS-CONTRACT.md. Every one of these is about the signed-in person and nobody else: the server resolves who that is
 * from the token, and nothing in a request names another employee.
 *
 * `null` is an honest answer, not a gap: "no onboarding journey" and "no exit case" come back as null, and the screens say so in words.
 * Status fields are kept as strings because the server owns the vocabulary; the screens turn the words they know into plain English
 * and print any other word readably rather than dropping it.
 */

/** A person on the screen, named. The API never sends a bare id for a colleague. */
export interface MyPerson {
  id: number
  name: string
}

/* ------------------------------------------------------------------ *
 * GET /me/talent/summary
 * ------------------------------------------------------------------ */

export interface MyOnboardingSummary {
  has_journey: boolean
  status: string | null
  stage: string | null
  progress_percent: number | null
  tasks_open: number
  tasks_total: number
  joining_date: string | null
}

export interface MyExitSummary {
  has_case: boolean
  status: string | null
  last_working_day: string | null
}

export interface MyTalentSummary {
  onboarding: MyOnboardingSummary | null
  exit: MyExitSummary | null
  internal_jobs_open: number
  /** The interviews the person is on that are still to come (My interviews). Absent from a server that has not shipped it: the screen then draws no row. */
  interviews?: { upcoming: number; feedback_due?: number }
}

/* ------------------------------------------------------------------ *
 * GET /me/talent/onboarding
 * ------------------------------------------------------------------ */

export type MyStageStatus = 'pending' | 'in-progress' | 'completed'

export interface MyJourney {
  id: number
  status: string
  stage: string | null
  joining_date: string | null
  probation_start: string | null
  probation_end: string | null
  confirmation_status: string | null
  progress_percent: number | null
  position: string | null
  department: string | null
  location: string | null
  manager: MyPerson | null
  buddy: MyPerson | null
}

export interface MyStage {
  id: number
  key: string
  label: string
  status: MyStageStatus
  due_date: string | null
  completed_on: string | null
}

export interface MyTask {
  id: number
  title: string
  workstream: string | null
  due_date: string | null
  status: string
  is_overdue: boolean
  /** The task's owner is the signed-in person. */
  mine: boolean
  /** Only a task that is mine, still open, and one the server will let the person complete. */
  can_complete: boolean
}

export interface MyDocument {
  id: number
  name: string
  type: string | null
  status: string
  required: boolean
  submitted_on: string | null
}

export interface MyOnboarding {
  journey: MyJourney
  stages: MyStage[]
  tasks: MyTask[]
  documents: MyDocument[]
}

/* ------------------------------------------------------------------ *
 * GET /me/talent/exit, POST /me/talent/exit/resign, POST /me/talent/exit/withdraw
 * ------------------------------------------------------------------ */

export interface MyClearance {
  department: string
  status: string
}

export interface MyExit {
  id: number
  status: string
  exit_type: string | null
  notice_date: string | null
  last_working_day: string | null
  exit_reason: string | null
  /** True only for the person's OWN resignation, while it is still `initiated`. */
  can_withdraw: boolean
  exit_interview_done: boolean
  clearances: MyClearance[]
}

/** What POST /exit/resign takes. `notes` is optional and sent only when something was written. */
export interface MyResignationPayload {
  last_working_day: string
  exit_reason: string
  notes?: string
}

/* ------------------------------------------------------------------ *
 * Failures
 * ------------------------------------------------------------------ */

/**
 * Why a call failed, in the words a person needs:
 *  - `session`  the sign-in has ended (401): sign in again, retrying cannot help;
 *  - `refused`  the server said no (403): an administrator grants it, retrying cannot help;
 *  - `missing`  not found or not theirs (404);
 *  - `rule`     a rule refused it (422): the message says which, and `fields` says where;
 *  - `network`  the server could not be reached;
 *  - `fault`    anything else (a 500).
 */
export type MyTalentFailureKind = 'session' | 'refused' | 'missing' | 'rule' | 'network' | 'fault'

export interface MyTalentFailure {
  kind: MyTalentFailureKind
  /** A sentence ready to print. */
  message: string
  /** Per-field sentences for a 422, keyed by the request field (`last_working_day`, `exit_reason`, `notes`). */
  fields: Record<string, string>
}
