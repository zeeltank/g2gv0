import { DEFAULT_WORDS, STAGE_KEYS } from '../master-setup/hiring-stages'
import { KAVYA, type AppRow } from './recruitment-bulk-kit'
import type { CandidateStage } from '../../components/domain/talent/recruitment/recruitment-data'
import type { HiringStageKey } from '../../types/master-setup'

/**
 * Test support for the Recruitment screens' use of the organisation's hiring stages (Master setup > Hiring stages): the server's list in the contract's shape
 * (`GET /api/talent/hiring-stages` answers `{status: 1, data: {stages: [{key, label, default_label, statuses, move_status}]}}`), and one application in each of the nine stored
 * statuses. Imported only by tests.
 */

/** The statuses each stage holds today: what the server answers for an organisation that has renamed nothing. */
export const STATUSES: Record<HiringStageKey, string[]> = {
  applied: ['Pending Review'],
  screened: ['Under Review', 'Shortlisted'],
  assessment: ['Assessment'],
  interview: ['Interview Scheduled'],
  offer: ['Offered'],
  hired: ['Hired', 'Completed'],
  rejected: ['Rejected'],
}

/** The status a move into each stage writes. */
export const MOVE: Record<HiringStageKey, string> = { applied: 'Pending Review', screened: 'Shortlisted', assessment: 'Assessment', interview: 'Interview Scheduled', offer: 'Offered', hired: 'Hired', rejected: 'Rejected' }

/** The answer of the server's list, for an organisation with these words and these statuses. */
export function stagesAnswer(words: Partial<Record<HiringStageKey, string>> = {}, statuses: Record<HiringStageKey, string[]> = STATUSES) {
  return { status: 1, data: { stages: STAGE_KEYS.map((key) => ({ key, label: words[key] ?? DEFAULT_WORDS[key], default_label: DEFAULT_WORDS[key], statuses: statuses[key], move_status: MOVE[key] })) } }
}

/** The nine stored statuses and the stage the screen has always put each in. */
export const TODAY: Array<[string, CandidateStage]> = [
  ['Pending Review', 'Applied'],
  ['Under Review', 'Screened'],
  ['Shortlisted', 'Screened'],
  ['Assessment', 'Assessment'],
  ['Interview Scheduled', 'Interview'],
  ['Offered', 'Offer'],
  ['Hired', 'Hired'],
  ['Completed', 'Hired'],
  ['Rejected', 'Rejected'],
]

/** One application in each of the nine stored statuses, named by its status ("Shortlisted Row"). */
export const ROWS: AppRow[] = TODAY.map(([status], index) => ({
  ...KAVYA,
  id: 7000 + index,
  first_name: status,
  last_name: 'Row',
  email: `row${index}@candidates.invalid`,
  mobile: `900000${index}`,
  status,
  recruiter_id: null,
  recruiter_name: null,
  tags: [],
}))

/** The board's own rows, without the stage the interview schedule would give, so that the stage is worked out from the status. */
export const kanbanOf = (rows: AppRow[], extra: Record<string, unknown> = {}) => ({
  success: true,
  data: rows.map((row) => ({
    candidate_id: row.id,
    first_name: row.first_name,
    last_name: row.last_name,
    email: row.email,
    mobile: row.mobile,
    status: row.status,
    job_id: row.job_id,
    position: 'Mathematics Teacher',
    created_at: row.created_at,
    ...extra,
  })),
  stage_counts: { Applied: 0, Screened: 0, Assessment: 0, Interview: 0, Offer: 0, Hired: 0 },
  total: rows.length,
})
