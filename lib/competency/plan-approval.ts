import type { Role } from '@/types/role'
import type { PlanDecision } from '../../services/competency/development-career'

/**
 * A DEVELOPMENT PLAN HAS A REAL APPROVAL STEP, AND THE PERSON TICKS THEIR OWN ACTIONS (PL2a, 7 Dec 2026; owner decision DEC20).
 *
 * The screen used to call the approver "Plan Owner" and drew nothing about whether the plan had been decided. The server now decides (POST /competency/development-plans/{id}/decision) and
 * enforces who may do what; this file is the screen's MIRROR of those rules, so a button is drawn only for the people the server lets use it and a person is told in one sentence why
 * something is not available. The server stays the authority: nothing here grants anything, and a wrong guess shows up as the server's own refusal, never as a silent change.
 * The rules below are App\Support\Competency\PlanApproval written out (read 7 Dec 2026), the same way lib/competency/profile-actions.ts mirrors the route gates:
 *
 *   who decides      the plan's NAMED approver, or an administrator / HR (administrator, hr_manager, hr_executive). The plan's own person never decides their own plan
 *                    unless they are administrator / HR. A manager who is merely a manager does not decide a plan they do not approve.
 *   states           none (no approver named) -> waiting -> approved | rejected; a decision can be changed to the other word later (a rejected plan is not a dead end)
 *   who ticks        a people-manager changes every field of every action (as before); the plan's own person changes only the status of an action, and only while the plan is not
 *                    waiting and was not rejected; anybody else changes nothing
 *   reason           rejecting needs one, at most 500 characters
 *
 * Pure, so each rule is tested without mounting the screen.
 */

export const REASON_MAX = 500

const HR_TIER: Role[] = ['administrator', 'hr_manager', 'hr_executive']
const PEOPLE_MANAGERS: Role[] = [...HR_TIER, 'reporting_manager', 'department_head']

export type ApprovalState = 'none' | 'waiting' | 'approved' | 'rejected' | 'unknown'

/** The facts of a plan the rules read. Every key is one the list / detail endpoints already carried, except `decision`. */
export interface PlanApprovalFacts {
  user_id: number | null
  approver_id: number | null
  owner_name: string | null
  approval_status: string | null
  decision?: PlanDecision | null
}

export interface PlanViewer {
  /** The signed-in person's id, or null when the session is not known. */
  id: number | null
  role: Role | null | undefined
}

export function approvalState(raw: string | null | undefined): ApprovalState {
  const word = (raw ?? '').trim()
  if (word === '' || word === '0' || word.toLowerCase() === 'all') return 'none'
  if (word === 'pending_approval') return 'waiting'
  if (word === 'approved') return 'approved'
  if (word === 'rejected') return 'rejected'
  return 'unknown'
}

export type ChipTone = 'default' | 'pending' | 'success' | 'error'

export interface ApprovalChip {
  tone: ChipTone
  label: string
}

/** The chip the plan detail shows: No approver named / Waiting for <name> / Approved by <name> on <date> / Rejected: <reason>. */
export function approvalChip(plan: PlanApprovalFacts): ApprovalChip {
  const state = approvalState(plan.approval_status)
  const decision = plan.decision ?? null

  switch (state) {
    case 'none':
      return { tone: 'default', label: 'No approver named' }
    case 'waiting':
      return { tone: 'pending', label: `Waiting for ${plan.owner_name?.trim() || 'the approver'}` }
    case 'approved': {
      const by = decision?.by_name?.trim()
      const on = decision?.at_label?.trim()
      return { tone: 'success', label: `Approved${by ? ` by ${by}` : ''}${on ? ` on ${on}` : ''}` }
    }
    case 'rejected': {
      const reason = decision?.reason?.trim()
      return { tone: 'error', label: reason ? `Rejected: ${reason}` : 'Rejected' }
    }
    default:
      // a word the approval step does not know (never written by the server): shown as it is, readable, never blank
      return { tone: 'default', label: `Approval: ${(plan.approval_status ?? '').replace(/_/g, ' ').trim()}` }
  }
}

export interface DecisionButtons {
  approve: boolean
  reject: boolean
}

/** Which of Approve / Reject the viewer is offered. Mirrors PlanApproval::refusalToDecide and ::conflict. */
export function decisionButtons(plan: PlanApprovalFacts, viewer: PlanViewer): DecisionButtons {
  const state = approvalState(plan.approval_status)
  if (state === 'none') return { approve: false, reject: false } // nothing to decide: no approver was named

  const isHr = !!viewer.role && HR_TIER.includes(viewer.role)
  const isPerson = viewer.id !== null && plan.user_id !== null && viewer.id === plan.user_id
  const isApprover = viewer.id !== null && plan.approver_id !== null && viewer.id === plan.approver_id
  const may = isHr || (isApprover && !isPerson)
  if (!may) return { approve: false, reject: false }

  return { approve: state !== 'approved', reject: state !== 'rejected' }
}

export type TickMode = 'manager' | 'own' | 'none'

export interface TickRule {
  /** Who is looking: a manager (every control, as before), the plan's own person (status only) or somebody who may change nothing. */
  mode: TickMode
  /** Is the status control enabled right now? */
  allowed: boolean
  /** One sentence, only when the control is NOT available: why. */
  reason: string | null
}

export const TICK_WAITING = 'This plan is waiting for approval.'
export const TICK_REJECTED = 'This plan was not approved.'
export const TICK_NOT_YOURS = 'Only the person this plan is for, or a manager, can change its actions.'

/** Can the viewer change an action's status, and if not, why. Mirrors PlanApproval::actionStatusBlock and the route / controller gate of PUT .../actions/{id}. */
export function tickRule(plan: PlanApprovalFacts, viewer: PlanViewer): TickRule {
  if (viewer.role && PEOPLE_MANAGERS.includes(viewer.role)) return { mode: 'manager', allowed: true, reason: null }

  const isPerson = viewer.id !== null && plan.user_id !== null && viewer.id === plan.user_id
  if (!isPerson) return { mode: 'none', allowed: false, reason: TICK_NOT_YOURS }

  const state = approvalState(plan.approval_status)
  if (state === 'waiting') return { mode: 'own', allowed: false, reason: TICK_WAITING }
  if (state === 'rejected') return { mode: 'own', allowed: false, reason: TICK_REJECTED }

  return { mode: 'own', allowed: true, reason: null }
}

export interface ApproverOption {
  label: string
  value: string
}

/**
 * The approver picker's options. The list used to be "people who already approve a plan" (GET .../owners), so in an organisation where nobody had been named yet - tenant 6 - it was
 * empty and an approver could not be chosen at all. It is now everybody the form already lists by name, plus any current approver the employee list did not carry (it holds the first
 * 500 people). "No approver named" comes first, because a plan with no approver is a valid plan.
 */
export function approverChoices(employees: { id: number; name: string }[], owners: ApproverOption[]): ApproverOption[] {
  const seen = new Set<string>()
  const options: ApproverOption[] = [{ label: 'No approver named', value: '' }]

  for (const employee of employees) {
    const value = String(employee.id)
    if (seen.has(value)) continue
    seen.add(value)
    options.push({ label: employee.name, value })
  }
  for (const owner of owners) {
    if (seen.has(owner.value)) continue
    seen.add(owner.value)
    options.push(owner)
  }

  return options
}

/**
 * What a save says about the approver. A chosen person is sent (the server treats the one the plan already has as no change). Nothing chosen says nothing - EXCEPT when the plan had an
 * approver and the person cleared the choice on purpose, which is sent as '' so the server removes it. An untouched save of a plan that never had one stays silent.
 */
export function approverForSave(initial: { approver_id: number | null } | null, chosen: string): { approver_id?: string } {
  if (chosen !== '') return { approver_id: chosen }
  return initial?.approver_id ? { approver_id: '' } : {}
}

/** The sentence under the reject box while it is not acceptable yet, or null. Mirrors PlanApproval::problemWithDecision for a rejection. */
export function reasonProblem(text: string): string | null {
  const reason = text.trim()
  if (reason === '') return 'Say why you are rejecting this plan.'
  if (reason.length > REASON_MAX) return `The reason can be at most ${REASON_MAX} characters.`
  return null
}

/** What the decision call carries: a reason only when there is one (the server stores nothing for an empty one). */
export function decisionPayload(decision: 'approve' | 'reject', reason: string): { decision: 'approve' | 'reject'; reason?: string } {
  const trimmed = reason.trim()
  return trimmed === '' ? { decision } : { decision, reason: trimmed }
}
