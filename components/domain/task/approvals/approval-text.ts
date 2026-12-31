import type { ApprovalView, WorkspaceTask } from '@/types/task-management'
import type { SettledKind } from './approval-types'

/** The words of the Approvals rows, kept out of the markup so they can be tested. No React, no dates formatted here (the caller passes the day already written). */

export type RowStatus = 'awaiting' | 'approved' | 'sent_back'

/** What the status cell says: a decision made on this screen wins, then the sub-tab the row is listed under. A recorded step is still awaiting. */
export function rowStatus(view: ApprovalView, settled: SettledKind | null): RowStatus {
  if (settled === 'approved') return 'approved'
  if (settled === 'sent_back') return 'sent_back'
  if (settled === 'step') return 'awaiting'
  return view === 'approved' ? 'approved' : view === 'sent_back' ? 'sent_back' : 'awaiting'
}

/** The signature of a row: "Approved by Ritu Shah, 8 Dec". `day` is empty when the back end sent no date; a row signed on this screen just now says so. */
export function signedLine(task: Partial<Pick<WorkspaceTask, 'approved_by_name' | 'approve_remarks'>>, settled: SettledKind | null, day: string): string {
  if (settled === 'approved') return 'Approved by you, just now'
  const name = task.approved_by_name?.trim()
  // The agent signs with the name of the person who switched it on; its remark says it was the agent.
  const agent = task.approve_remarks?.startsWith('AI agent:') ?? false
  const by = agent ? `AI agent${name ? ` for ${name}` : ''}` : name
  if (by && day) return `Approved by ${by}, ${day}`
  if (by) return `Approved by ${by}`
  if (day) return `Approved ${day}`
  return 'Approved'
}

/** Who a chain is waiting for: the step's name, else the role, else a plain phrase. */
export function waitingFor(task: Pick<WorkspaceTask, 'approval'>): string {
  return task.approval?.step_name || task.approval?.approver_role || 'the next approver'
}

type Chain = NonNullable<WorkspaceTask['approval']>

function stepText(chain: Chain): string {
  const who = chain.step_name || chain.approver_role
  if (chain.step && chain.of) return who ? `Step ${chain.step} of ${chain.of} · ${who}` : `Step ${chain.step} of ${chain.of}`
  return who ? `Awaiting ${who}` : 'Awaiting the next approver'
}

export interface ContextLine {
  kind: 'step' | 'recorded' | 'resubmitted' | 'reason' | 'no_reason'
  text: string
}

/**
 * The one muted line under a task that says what matters about its state, or nothing:
 *  - a step of a longer chain was just recorded here: "Step 1 of 3 recorded. Now waiting for Finance head.";
 *  - a sent-back task (listed there, or sent back just now): the reason in quotes, or that none was recorded;
 *  - an awaiting task that was sent back before and finished again: "Resubmitted after rework", with the old reason;
 *  - an awaiting task under a chain: "Step 2 of 3 · Finance head".
 */
export function contextLine(task: Pick<WorkspaceTask, 'approve_status' | 'approve_remarks' | 'approval'>, view: ApprovalView, settled: SettledKind | null): ContextLine | null {
  const reason = task.approve_remarks?.trim() ?? ''
  const chain = task.approval?.pending ? task.approval : null
  if (settled === 'approved') return null
  if (settled === 'step') {
    const done = chain?.step && chain.step > 1 ? chain.step - 1 : null
    const head = done && chain?.of ? `Step ${done} of ${chain.of} recorded.` : 'Your step is recorded.'
    const who = chain?.step_name || chain?.approver_role
    return { kind: 'recorded', text: `${head} Now waiting for ${who || 'the next approver'}.` }
  }
  if (settled === 'sent_back' || view === 'sent_back') {
    return reason ? { kind: 'reason', text: `“${reason}”` } : { kind: 'no_reason', text: 'Sent back before a reason was recorded.' }
  }
  if (view === 'pending') {
    if (task.approve_status === 'rejected') {
      return { kind: 'resubmitted', text: reason ? `Resubmitted after rework. Earlier reason: “${reason}”` : 'Resubmitted after rework.' }
    }
    if (chain) return { kind: 'step', text: stepText(chain) }
  }
  return null
}

const tasksText = (count: number) => `${count} task${count === 1 ? '' : 's'}`

/** The line under "Approve selected" once the server has answered: what was approved, what is only a step, what was already done, what was refused. */
export function bulkNotice(out: { approved: string[]; steps: string[]; already: string[]; failed: unknown[] }): string {
  const parts: string[] = []
  if (out.approved.length) parts.push(`Approved ${tasksText(out.approved.length)}.`)
  if (out.steps.length) parts.push(`${tasksText(out.steps.length)} recorded as one step of a longer approval and still ${out.steps.length === 1 ? 'waits' : 'wait'} for the next approver.`)
  if (out.already.length) parts.push(`${tasksText(out.already.length)} ${out.already.length === 1 ? 'was' : 'were'} already approved.`)
  if (out.failed.length) parts.push(`${tasksText(out.failed.length)} could not be approved.`)
  return parts.join(' ') || 'Nothing was approved.'
}

/** What a screen reader hears after a decision. `waiting` is the Awaiting count now, or null when it is not known. */
export function decisionAnnouncement(kind: SettledKind | 'already', title: string, waiting: number | null): string {
  const tail = waiting === null ? '' : ` ${waiting} waiting.`
  if (kind === 'approved') return `Approved: ${title}.${tail}`
  if (kind === 'sent_back') return `Sent back: ${title}.${tail}`
  if (kind === 'already') return `Already approved: ${title}.${tail}`
  return `Step recorded for ${title}. It still waits for the next approver.`
}
