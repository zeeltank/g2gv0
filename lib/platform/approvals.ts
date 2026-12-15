/**
 * Workflows and Schedules: the approvals inbox, the client of `GET /api/platform/automations/inbox` and `POST .../approvals/{id}/decide`.
 *
 * Mirrors `app/Http/Controllers/Platform/AutomationApprovalController.php` and `app/Domain/Automation/Approval/ApprovalInbox.php` in hp_erp (Stage B plan, step S1).
 * A workflow can ask a person (or anyone holding a role) to approve before it carries on; the people asked answer here.
 *
 * ── THINGS A SCREEN MUST NOT GET WRONG ──────────────────────────────────────
 *
 * - The list holds ONLY the questions put to the person who is signed in. There is nothing to filter and nothing to hide: whatever the server sent is theirs.
 * - A question that is not theirs, or no longer exists, is 404, never 403. A 403 means they lack the right to open this screen at all.
 * - 409 means the question moved on while the screen was open (somebody else answered, or the workflow was cancelled): read the list again.
 * - 422 carries ONE sentence per field: `comment` ("Say why, so the person who started this knows.") or `decision`.
 * - Times are `{ utc, label }`; `label` is already in the organisation's zone with the zone named. Show it, never `new Date(utc).toLocaleString()`.
 */

import { platformRequest } from './client'

const BASE = '/automations'

export type ApprovalDecision = 'approved' | 'rejected'

/** A time as the server sends it for a person to read. */
export interface ApprovalTime {
  utc: string
  label: string
}

/** One question a workflow put to the signed-in person. Title and details have their `{{words}}` filled in already. */
export interface ApprovalItem {
  id: number
  title: string
  /** Empty when the workflow gave no details. */
  body: string
  workflow: { id: number; name: string }
  run_id: number
  asked_at: ApprovalTime | null
  /** The old sweep stamped a reminder: the person has been nudged. */
  reminded: boolean
  escalated: boolean
  /** Rejecting needs a reason (the workflow asked for one). Approving never does. */
  require_comment: boolean
  /** The person the run is about, when it is about one ("Meena Iyer"). */
  about: string | null
}

export interface ApprovalInbox {
  items: ApprovalItem[]
  total: number
  zone: string
  now: string
}

export interface ApprovalAnswered {
  id: number
  decision: ApprovalDecision
  run_id: number
  /** A sentence to show as it is: "Approved. The workflow carries on." */
  message: string
}

export function getApprovalInbox(): Promise<ApprovalInbox> {
  return platformRequest<ApprovalInbox>(`${BASE}/inbox`)
}

/** Approve or reject one question. `comment` is optional unless the item says `require_comment` and the decision is a rejection. */
export function decideApproval(id: number, decision: ApprovalDecision, comment?: string): Promise<ApprovalAnswered> {
  const text = comment?.trim() ?? ''

  return platformRequest<ApprovalAnswered>(`${BASE}/approvals/${id}/decide`, undefined, {
    method: 'POST',
    body: text === '' ? { decision } : { decision, comment: text },
  })
}
