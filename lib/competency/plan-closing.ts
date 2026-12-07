import type { PlanClosingView } from '../../services/competency/development-career'
import { engineStateLabel } from './engine-state'
import { REASON_MAX } from './plan-approval'

/**
 * A DEVELOPMENT PLAN CLOSES ONLY WHEN THE GAP IS MET, OR A MANAGER CLOSES IT WITH A REASON (PL2b, 7 Dec 2026; owner decisions DEC15 and DEC20), from the screen's side.
 *
 * For an organisation that has switched the rule on, the last ticked action no longer completes a plan: it stays open at 100 percent, says "All actions are done. Re-measure to close this
 * plan.", and is closed by POST /competency/development-plans/{id}/close - when the capability engine shows the gap is met, or when a people manager gives a reason. The SERVER decides
 * everything: this file only shapes what it said. The plan detail carries a `closing` object (the server's own answer for THIS caller, so nothing here mirrors a role list), and a refusal
 * carries the engine's word in `errors.capability` and its sentence in `message`. Both are optional: an older back end sends neither, and then nothing new is drawn.
 *
 * Pure, so each rule is tested without mounting the screen.
 */

/** The sentence the plan detail shows while every action is done and the plan is not closed (the owner's own words). */
export const RE_MEASURE_SENTENCE = 'All actions are done. Re-measure to close this plan.'

/** One sentence for somebody who is looking at a plan waiting for a re-measure but may not close it. */
export const NOT_YOURS_TO_CLOSE = 'A manager, the approver or HR closes it.'

/** The sentence while a plan is open and not yet waiting for the re-measure. */
export const HOW_A_PLAN_CLOSES = 'This plan closes when the capability shows the gap is met, or a manager closes it with a reason.'

/** The status a closed plan holds (the server's word for "Completed"). */
const CLOSED_STATUS = 'completed'

export interface ClosingFacts {
  status: string
  closing?: PlanClosingView | null
}

export interface ClosingView {
  /** Draw the block at all: the rule is on, the plan has a competency to measure, and it is not closed. */
  visible: boolean
  /** All actions are done: say "Re-measure to close this plan." */
  awaiting: boolean
  /** Offer Close plan. */
  canClose: boolean
  /** Offer Close with a reason after a refusal that names the capability's word. */
  canOverride: boolean
}

const NOTHING: ClosingView = { visible: false, awaiting: false, canClose: false, canOverride: false }

/** What the plan detail draws about closing. An older back end (no `closing` key), a plan with no competency and a closed plan all draw nothing. */
export function closingView(plan: ClosingFacts): ClosingView {
  const closing = plan.closing
  if (!closing || closing.on !== true || closing.applies !== true || plan.status === CLOSED_STATUS) return NOTHING

  const canClose = closing.may_close === true
  return { visible: true, awaiting: closing.awaiting === true, canClose, canOverride: canClose && closing.may_override === true }
}

/**
 * The capability's word the server put on a refused close (`errors.capability[0]`: gap, unmeasured, no_target, unverified, stale), or null when the refusal was about something else
 * (the plan is waiting for approval, it is already closed, the caller may not close it). Reads an unknown error without importing the transport class.
 */
export function capabilityVerdict(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('errors' in error)) return null
  const errors = (error as { errors?: unknown }).errors
  if (typeof errors !== 'object' || errors === null) return null
  const words = (errors as { capability?: unknown }).capability
  return Array.isArray(words) && typeof words[0] === 'string' && words[0] !== '' ? words[0] : null
}

/** The short word for a capability state: the three new ones are engine-state.ts's, the rest are the plan screen's own. Never blank. */
export function verdictWord(state: string | null | undefined): string {
  const word = engineStateLabel(state)
  if (word) return word
  if (state === 'met') return 'Met'
  if (state === 'gap') return 'Still a gap'
  if (state === 'unmeasured') return 'Not measured yet'
  return (state ?? '').replace(/_/g, ' ').trim() || 'Not shown as met'
}

/** The sentence under the reason box while it is not acceptable yet, or null. Mirrors App\Support\Competency\PlanClosing::problemWithReason, and a reason is REQUIRED for an override. */
export function closeReasonProblem(text: string): string | null {
  const reason = text.trim()
  if (reason === '') return 'Say why you are closing this plan.'
  if (reason.length > REASON_MAX) return `The reason can be at most ${REASON_MAX} characters.`
  return null
}

/** What the close call carries: a reason only when there is one (a plain close sends nothing and lets the capability decide). */
export function closePayload(reason: string): { reason?: string } {
  const trimmed = reason.trim()
  return trimmed === '' ? {} : { reason: trimmed }
}

export { REASON_MAX }
