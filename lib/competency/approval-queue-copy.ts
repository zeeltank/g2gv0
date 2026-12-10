import type { AskFirst } from './ask-first-copy'

/**
 * THE WORDS OF THE APPROVALS TAB THAT ARE NEW IN THE 10 DEC 2026 PASS (the "Approve all" question, the sentences for people who may not decide or not read the queue, the tab's waiting number).
 *
 * What the "Approve all" question says is what the server does (read in source, 10 Dec 2026; App\Http\Controllers\Api\Competency\ApprovalController::bulkApprove): every request it is given is marked
 * approved with the caller named as the reviewer, a competency's approval status becomes Approved and a framework's status becomes active. Whether an approved competency can then be USED depends on the
 * organisation's approval switch (off by default: every competency is usable already), so the question says "where your organisation requires approval". When self-approval is switched off, the caller's
 * own submissions are left for somebody else and the answer says so. The shape is the one `useConfirm` takes (lib/competency/ask-first-copy.ts).
 */
const requests = (n: number) => `${n} ${n === 1 ? 'request' : 'requests'}`

export function approveAllQuestion(count: number): AskFirst {
  return {
    title: `Approve ${requests(count)}?`,
    description: `${count === 1 ? 'It is' : 'Each one is'} marked approved, with your name as the reviewer, and an approved framework becomes active. Where your organisation requires approval, a competency can be used once it is approved. If your organisation does not let people approve their own requests, yours are left for somebody else.`,
    confirmLabel: count === 1 ? 'Approve request' : `Approve ${count} requests`,
  }
}

/** Said once, quietly, to people who may read the queue but not decide: the server answers a decision from anybody outside the HR and administrator tier with a 403. */
export const READ_ONLY_QUEUE_NOTE = 'You can see the queue; only HR managers, HR executives and administrators decide.'

/** Said in place of the queue to people who may not read it at all (the server answers the queue with a 403 for them, so it is not even asked). */
export const QUEUE_NOT_FOR_YOU = {
  title: 'Approvals are for reviewers',
  description: 'The approval queue is for people who review competencies. Ask an administrator if you need it.',
}

/** The Approvals tab with the number of requests waiting; no number at zero (or when it is not known). */
export function approvalsTabLabel(label: string, waiting: number | null | undefined): { text: string; name: string | undefined } {
  if (!waiting || waiting < 1) return { text: label, name: undefined }
  return { text: `${label} (${waiting})`, name: `${label}, ${waiting} waiting` }
}
