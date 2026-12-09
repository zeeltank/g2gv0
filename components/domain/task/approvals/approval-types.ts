import type { ApprovalOutcome, WorkspaceTask } from '@/types/task-management'

/** What one decision did: the row as it was, the row the server read back afterwards, and the server's word for it. */
export interface DecisionApplied {
  outcome: ApprovalOutcome
  before: WorkspaceTask
  after: WorkspaceTask
}

/** The answer to one Approve or Send back. A failure carries the server's own sentence, and whether it was a 409 (someone else decided first). */
export type DecisionResult =
  | ({ ok: true; message: string } & DecisionApplied)
  | { ok: false; error: string; conflict: boolean }

/**
 * How a row ended up after a decision made on this screen. Settled rows stay where they are until the page, a filter or the sub-tab changes (or "Refresh list" is pressed),
 * so the buttons under the cursor never move while a batch is being worked through.
 */
export type SettledKind = 'approved' | 'sent_back' | 'step'

/** What the viewer may do with one row: decide it, only see it (the step belongs to another role), or neither (the viewer cannot approve at all). */
export type DecisionState = 'can' | 'waiting' | 'none'
