import type {
  CapabilityHealth, CommandCenterAnalytics, CommandCenterData, CommandCenterScope, CompetencyFilterOptions,
} from '../../services/competency/command-center'

/**
 * Test data for the Dashboard, shaped exactly like CommandCenterService's answer for the real dev organisation 6 (11 people, 5 who can be assessed, 56 ratings of which 30 are
 * self-ratings; checked in-process against an independent oracle). Not a test file: the two dashboard test files import it so the same numbers are pinned in both.
 */

export const LIVE_TENANT_6: CapabilityHealth = {
  people: { in_scope: 11, with_role: 11, assessable: 5, measured: 5, with_gap: 5, meeting_all: 0 },
  requirements: { total: 16, met: 5, gap: 9, unmeasured: 2, no_target: 0 },
  roles: { in_use: 8, with_requirements: 3 },
  by_center: [],
  top_gaps: [
    { competency_id: 442, name: 'Back-End Design and Development', required: 3, mandatory: true, people_below: 2, people_unmeasured: 0, worst_gap: 2, has_course: true },
    { competency_id: 443, name: 'Secure Software Engineering', required: 3, mandatory: true, people_below: 1, people_unmeasured: 1, worst_gap: 2, has_course: false },
  ],
  evidence: { ratings: 80, self_reported: 11, assessor_rated: 69, last_rated_at: '2026-10-14 13:16:47' },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 5, requirements_without_level: 0 },
}

export const DEV_TENANT_6: CapabilityHealth = {
  people: { in_scope: 11, with_role: 11, assessable: 5, measured: 2, with_gap: 2, meeting_all: 0 },
  requirements: { total: 12, met: 3, gap: 2, unmeasured: 7, no_target: 0 },
  roles: { in_use: 8, with_requirements: 3 },
  by_center: [],
  top_gaps: [
    { competency_id: 445, name: 'Secure Software Engineering', required: 3, mandatory: true, people_below: 1, people_unmeasured: 1, worst_gap: 0.73, has_course: false },
    { competency_id: 435, name: 'Pipeline and Record Discipline', required: 3, mandatory: true, people_below: 1, people_unmeasured: 0, worst_gap: 0.6, has_course: false },
  ],
  evidence: { ratings: 56, self_reported: 30, assessor_rated: 26, last_rated_at: '2026-10-12 06:42:06.000' },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 5, requirements_without_level: 0 },
}

/** An organisation in order: every role states levels, most ratings are verified, the one gap has a course. */
export const IN_ORDER: CapabilityHealth = {
  ...DEV_TENANT_6,
  people: { in_scope: 11, with_role: 11, assessable: 11, measured: 11, with_gap: 1, meeting_all: 10 },
  requirements: { total: 20, met: 19, gap: 1, unmeasured: 0, no_target: 0 },
  roles: { in_use: 8, with_requirements: 8 },
  top_gaps: [{ competency_id: 442, name: 'Back-End Design and Development', required: 3, mandatory: true, people_below: 1, people_unmeasured: 0, worst_gap: 1, has_course: true }],
  evidence: { ratings: 56, self_reported: 10, assessor_rated: 46, last_rated_at: '2026-10-12 06:42:06.000' },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 0, requirements_without_level: 0 },
}

export const WITH_CENTERS: CapabilityHealth = {
  ...LIVE_TENANT_6,
  by_center: [
    { center_id: 54, center: 'Adajan', people: 2, assessable: 2, measured: 2, with_gap: 1, meeting_all: 1 },
    { center_id: 55, center: 'Pal', people: 2, assessable: 0, measured: 0, with_gap: 0, meeting_all: 0 },
    { center_id: null, center: 'No center', people: 3, assessable: 0, measured: 0, with_gap: 0, meeting_all: 0 },
  ],
  diagnostics: { ...LIVE_TENANT_6.diagnostics, people_without_center: 3 },
}

export const NOBODY: CapabilityHealth = {
  ...DEV_TENANT_6,
  people: { in_scope: 0, with_role: 0, assessable: 0, measured: 0, with_gap: 0, meeting_all: 0 },
  requirements: { total: 0, met: 0, gap: 0, unmeasured: 0, no_target: 0 },
  roles: { in_use: 0, with_requirements: 0 },
  top_gaps: [],
  evidence: { ratings: 0, self_reported: 0, assessor_rated: 0, last_rated_at: null },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 0, requirements_without_level: 0 },
}

/** Rajesh Rafaliya's three direct reports (users 29, 61, 63), as the server answers for scope=my_reports. */
export const RAJESH_TEAM: CapabilityHealth = {
  people: { in_scope: 3, with_role: 3, assessable: 2, measured: 1, with_gap: 1, meeting_all: 0 },
  requirements: { total: 5, met: 2, gap: 1, unmeasured: 2, no_target: 0 },
  roles: { in_use: 3, with_requirements: 2 },
  by_center: [],
  top_gaps: [{ competency_id: 445, name: 'Secure Software Engineering', required: 3, mandatory: true, people_below: 1, people_unmeasured: 0, worst_gap: 0.73, has_course: false }],
  evidence: { ratings: 34, self_reported: 20, assessor_rated: 14, last_rated_at: '2026-08-31 09:47:46.000' },
  diagnostics: { people_without_role: 0, people_without_center: null, roles_in_use_without_requirements: 1, requirements_without_level: 0 },
}

export const WHOLE_ORGANISATION: CapabilityHealth = {
  ...DEV_TENANT_6,
  top_gaps: [DEV_TENANT_6.top_gaps[0]],
}

export const ORG_SCOPE: CommandCenterScope = { centers_ready: true, location_id: null, center: null, people_in_scope: 11, filter_applied: false, view: 'organisation', my_reports_count: 3 }
export const TEAM_SCOPE: CommandCenterScope = { ...ORG_SCOPE, people_in_scope: 3, view: 'my_reports' }

export const NO_CENTERS: CompetencyFilterOptions = {
  departments: [], jobroles: [],
  centers: [], centers_available: false, centers_reason: 'No centers are set up for this organisation yet. Add them under Organization Setup > Centers.',
}
export const TWO_CENTERS: CompetencyFilterOptions = {
  ...NO_CENTERS,
  centers: [{ value: '54', label: 'Adajan' }, { value: '55', label: 'Pal' }],
  centers_available: true,
  centers_reason: null,
}

/** The dashboard's payload. `scope` and `capability` are the two things the tests vary most. */
export function payload(over: Partial<CommandCenterData> = {}): CommandCenterData {
  return {
    scope: { centers_ready: true, location_id: null, center: null, people_in_scope: 11, filter_applied: false },
    summary: [
      { key: 'competencies', label: 'Total Competencies', value: 30, desc: 'Published', scope: 'institute' },
      { key: 'frameworks', label: 'Active Frameworks', value: 10, desc: 'Active', scope: 'institute' },
      { key: 'roles_mapped', label: 'Job Roles Mapped', value: 3, total: 8, desc: 'Of 8 roles in use', scope: 'center' },
      { key: 'assessments', label: 'Active Assessments', value: 0, desc: 'In progress', scope: 'center' },
      { key: 'certifications', label: 'Certifications', value: 0, desc: 'Valid', scope: 'center' },
      { key: 'development_plans', label: 'Development Plans', value: 1, desc: 'Active', scope: 'center' },
    ],
    progress: [
      { key: 'role_mapping', title: 'Role Mapping Completion', percent: 38, current: 3, total: 8, sub: 'Roles in use mapped', scope: 'center' },
      { key: 'assessment', title: 'Assessment Completion', percent: null, current: 0, total: 0, sub: 'Completed Assessments', scope: 'center' },
      { key: 'certification', title: 'Certification Compliance', percent: null, current: 0, total: 0, sub: 'Valid Certifications', scope: 'center' },
      { key: 'development', title: 'Development Plan Completion', percent: 0, current: 0, total: 1, sub: 'Completed Plans', scope: 'center' },
    ],
    capability: DEV_TENANT_6,
    work_queues: [
      { key: 'my_approvals', label: 'Pending My Approvals', count: 0, scope: 'you' },
      { key: 'pending_reviews', label: 'Pending Reviews', count: 0, scope: 'center' },
      { key: 'open_assessments', label: 'Open Assessments', count: 0, scope: 'center' },
      { key: 'expiring_certifications', label: 'Expiring Certifications (90 Days)', count: 0, scope: 'center' },
      { key: 'overdue_plans', label: 'Overdue Development Plans', count: 1, scope: 'center' },
      { key: 'capability_gaps', label: 'Capability Gaps Needing a Course', count: 0, scope: 'institute' },
    ],
    recent_activity: [],
    ...over,
  }
}

/** Every queue at zero: nothing waits on anybody. */
export const QUIET_QUEUES: CommandCenterData['work_queues'] = payload().work_queues.map((q) => ({ ...q, count: 0 }))

/**
 * The chart feed, shaped like the server's answer on 8 Dec 2026 for dev organisation 6: six months back ending December, six months ahead starting December. 98 usable ratings in all
 * (the real tenant has 98 rows, 20 of them self); here a small round set is used so every figure on the page can be read off by hand.
 */
export const ANALYTICS: CommandCenterAnalytics = {
  months_back: ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'],
  months_ahead: ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05'],
  ratings_by_month: [
    { month: '2026-07', checked: 0, self: 0 },
    { month: '2026-08', checked: 40, self: 20 },
    { month: '2026-09', checked: 10, self: 5 },
    { month: '2026-10', checked: 1, self: 0 },
    { month: '2026-11', checked: 4, self: 2 },
    { month: '2026-12', checked: 6, self: 3 },
  ],
  assessments_by_month: [
    { month: '2026-07', completed: 0 }, { month: '2026-08', completed: 3 }, { month: '2026-09', completed: 1 },
    { month: '2026-10', completed: 0 }, { month: '2026-11', completed: 0 }, { month: '2026-12', completed: 1 },
  ],
  levels: [{ level: 1, count: 4 }, { level: 2, count: 20 }, { level: 3, count: 40 }, { level: 4, count: 20 }, { level: 5, count: 5 }],
  due_by_month: [
    { month: '2026-12', assessments: 2, credentials: 1, plans: 1, learning: 3 },
    { month: '2027-01', assessments: 0, credentials: 2, plans: 0, learning: 0 },
    { month: '2027-02', assessments: 0, credentials: 0, plans: 0, learning: 0 },
    { month: '2027-03', assessments: 1, credentials: 0, plans: 0, learning: 0 },
    { month: '2027-04', assessments: 0, credentials: 0, plans: 0, learning: 0 },
    { month: '2027-05', assessments: 0, credentials: 0, plans: 1, learning: 0 },
  ],
}
