/**
 * What the approvals queue's rendered tests share: a small queue in the shape `GET /competency/approvals` sends, fakes for the three calls the screen makes, and a sidebar menu that lets
 * the Competency Library and the Framework screen be reached. Not a test itself; nothing here touches a network.
 */
import type { ApprovalRequest, ApprovalStatus } from '../../services/competency'

const row = (over: Partial<ApprovalRequest>): ApprovalRequest => ({
  id: 0, source: 'approval', subject_type: 'competency', subject_id: 0, subject_name: null, status: 'pending', note: null,
  submitted_by_name: 'Meera Shah', submitted_at: '8 Dec 2026', reviewer_name: null, reviewed_at: null, changes_count: null, ...over,
})

export const PENDING_COMPETENCY = row({ id: 101, subject_id: 12, subject_name: 'Secure Software Engineering', note: 'Needed for the Q1 hiring plan' })
export const PENDING_FRAMEWORK = row({ id: 102, subject_type: 'framework', subject_id: 3, subject_name: 'Engineering Framework' })
export const PENDING_MAPPING = row({ id: 9, source: 'mapping-review', subject_type: 'role-mapping', subject_id: 9, subject_name: 'Full Stack Developer', changes_count: 2 })
export const APPROVED_COMPETENCY = row({ id: 103, subject_id: 14, subject_name: 'Stakeholder Management', status: 'approved', reviewer_name: 'Asha Rao', reviewed_at: '9 Dec 2026' })
export const REJECTED_COMPETENCY = row({
  id: 104, subject_id: 15, subject_name: 'Data Storytelling', status: 'rejected', reviewer_name: 'Asha Rao', reviewed_at: '9 Dec 2026',
  note: 'Level descriptions are missing for levels 4 and 5.',
})

/** The roles the server lets decide (App\Support\SubjectAuthority::RECORD_OWNERS, read 10 Dec 2026) and the ones it lets read the queue (RECORD_READERS). */
export const RECORD_OWNERS = ['administrator', 'hr_manager', 'hr_executive']
export const RECORD_READERS = ['administrator', 'hr_manager', 'hr_executive', 'executive', 'auditor', 'reporting_manager', 'department_head']

export const LIBRARY_PATH = '/module/capability-intelligence/competency-library'
export const FRAMEWORK_PATH = '/module/capability-intelligence/competency-framework'

const node = (id: number, parent: number | null, label: string, access: string | null) => ({
  id, parent_id: parent, label, icon: null, access_link: access, page_type: null, sort_order: id,
})
/** A sidebar that shows the two screens the queue links to (a profile that cannot see them gets no link). */
export const MENU = [{ ...node(1, null, 'Capability intelligence', null), children: [node(2, 1, 'Competency library', LIBRARY_PATH), node(3, 1, 'Framework', FRAMEWORK_PATH)] }]

export function approvalWorld() {
  const state: Record<ApprovalStatus, ApprovalRequest[]> = {
    pending: [PENDING_COMPETENCY, PENDING_FRAMEWORK, PENDING_MAPPING],
    approved: [APPROVED_COMPETENCY],
    rejected: [REJECTED_COMPETENCY],
  }
  const calls = { list: [] as Array<{ status?: string; subject_type?: string }>, decided: [] as string[], bulk: [] as Array<number[] | undefined>, settings: 0 }
  /** Set to a sentence to make "Approve all" fail with it, as a refusing server would. */
  const failure = { bulk: null as string | null }
  const counts = () => ({ pending: state.pending.length, approved: state.approved.length, rejected: state.rejected.length })
  const move = (id: number, to: ApprovalStatus) => {
    const found = state.pending.find((item) => item.id === id)
    if (!found) return
    state.pending = state.pending.filter((item) => item.id !== id)
    state[to] = [...state[to], { ...found, status: to }]
  }

  return {
    state,
    calls,
    list: async (_context: unknown, params?: { status?: ApprovalStatus; subject_type?: string }) => {
      calls.list.push({ status: params?.status, subject_type: params?.subject_type })
      const rows = state[params?.status ?? 'pending'].filter((item) => !params?.subject_type || item.subject_type === params.subject_type)
      return { status: 1, message: 'ok', data: rows, counts: counts() }
    },
    decide: async (_context: unknown, id: number, decision: 'approve' | 'reject', note?: string) => {
      calls.decided.push(`${decision}:${id}${note ? `:${note}` : ''}`)
      move(id, decision === 'approve' ? 'approved' : 'rejected')
      return { status: 1, message: decision === 'approve' ? 'Approved.' : 'Rejected.', data: { id } }
    },
    bulkApprove: async (_context: unknown, ids?: number[]) => {
      calls.bulk.push(ids)
      if (failure.bulk) throw new Error(failure.bulk)
      for (const id of ids ?? []) move(id, 'approved')
      return { status: 1, message: `Approved ${ids?.length ?? 0}.`, data: { approved: ids?.length ?? 0 } }
    },
    /** The two approval switches are not what these tests are about: the back end "does not have them", so the panel is hidden. */
    settings: async () => { calls.settings += 1; throw new Error('Not found') },
    failure,
  }
}
