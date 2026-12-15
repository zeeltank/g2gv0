/**
 * What the approvals queue's tests share for the ROLE REQUIREMENT CHANGES (15 Dec 2026): fakes, in the shape the back end sends, for the three calls the queue now makes to
 * `/competency/mapping-reviews` (the list that adds the department and the approval chain to a card, one decision, and "approve all"). They act on the same `approvalWorld()` the queue's own
 * list reads, so a decision moves the card between the Waiting, Approved and Sent back lists exactly as the server's one table does (`s_competency_mapping_reviews` is read by both routes).
 *
 * Not a test itself; nothing here touches a network. Used by cmA-role-changes.test.tsx, approval-queue-screen.test.tsx and approval-queue-tab.test.tsx.
 */
import { mock } from 'node:test'
import type { ApprovalRequest, ApprovalStatus } from '../../services/competency'
import type { MappingReview } from '../../services/competency/studio'
import type { approvalWorld } from './approval-queue-fixtures'

type World = ReturnType<typeof approvalWorld>

export interface RoleChangeCalls {
  /** The status asked for on each read of the mapping-reviews list. */
  list: string[]
  /** `approve:9` / `reject:9:the note`, one per decision sent. */
  decided: string[]
  /** The ids sent to bulk-approve, one entry per call. */
  bulk: Array<number[] | undefined>
}

export async function installRoleChangeWorld(world: World, options: { chain?: boolean; department?: string; /** A decision only completes a step of the chain: the card stays waiting and the server says which step is next. */ stepOnly?: boolean } = {}) {
  const { competencyStudioService } = await import('../../services/competency')
  const calls: RoleChangeCalls = { list: [], decided: [], bulk: [] }
  /** Set to a sentence to make the next decision fail with it, as a refusing server would (the chain check, a missing right). */
  const failure = { decide: null as string | null, bulk: null as string | null }

  const move = (id: number, to: ApprovalStatus, note?: string) => {
    const found = world.state.pending.find((item: ApprovalRequest) => item.id === id && item.source === 'mapping-review')
    if (!found) return
    world.state.pending = world.state.pending.filter((item: ApprovalRequest) => !(item.id === id && item.source === 'mapping-review'))
    world.state[to] = [...world.state[to], { ...found, status: to, note: note ?? null }]
  }

  mock.method(competencyStudioService, 'listReviews', (async (_context: unknown, status: string) => {
    calls.list.push(status)
    const rows = world.state[status as ApprovalStatus].filter((item: ApprovalRequest) => item.source === 'mapping-review')
    const data: MappingReview[] = rows.map((item: ApprovalRequest) => ({
      id: item.id,
      jobrole: item.subject_name ?? '',
      department: options.department ?? 'Engineering',
      framework_id: null,
      submitted_by_name: item.submitted_by_name,
      status: item.status,
      changes_count: item.changes_count ?? 0,
      changes: null,
      note: item.note,
      submitted_at: item.submitted_at,
      reviewed_at: item.reviewed_at,
      approval: options.chain && item.status === 'pending' ? { pending: true, step_name: 'HR review', approver_role: 'hr_manager', step: 1, of: 2 } : null,
    }))
    return { status: 1, message: 'ok', data, counts: { pending: world.state.pending.length, approved: world.state.approved.length, rejected: world.state.rejected.length } }
  }) as never)

  mock.method(competencyStudioService, 'reviewAction', (async (_context: unknown, id: number, action: 'approve' | 'reject', note?: string) => {
    calls.decided.push(`${action}:${id}${note ? `:${note}` : ''}`)
    if (failure.decide) throw new Error(failure.decide)
    if (options.stepOnly) return { status: 1, message: 'Step 1 of 2 decided. Now awaiting HR manager.', data: null }
    move(id, action === 'approve' ? 'approved' : 'rejected', action === 'reject' ? note : undefined)
    return { status: 1, message: action === 'approve' ? 'Review approved successfully' : 'Review rejected successfully', data: null }
  }) as never)

  mock.method(competencyStudioService, 'bulkApprove', (async (_context: unknown, ids?: number[]) => {
    calls.bulk.push(ids)
    if (failure.bulk) throw new Error(failure.bulk)
    for (const id of ids ?? []) move(id, 'approved')
    return { status: 1, message: `${ids?.length ?? 0} review(s) approved`, data: { approved: ids?.length ?? 0 } }
  }) as never)

  return { calls, failure }
}
