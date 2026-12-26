/**
 * Hiring team + resume screening.
 *
 * Two small surfaces that share a service because they share a story: who does
 * the hiring, and what they concluded about a CV.
 *
 *   GET|POST       /talent/hiring-team          read: admin, hr, recruiter or Edit on the Administration screen; write: Add / Edit / Delete on it (or admin, hr)
 *   PUT|DELETE     /talent/hiring-team/{id}
 *   GET|POST|PUT   /talent/hiring-roles[/{id}]  the roles a member can hold (and the two options each carries); same rights
 *   GET|POST       /talent/resume-screenings    admin, hr, recruiter
 *   PUT|DELETE     /talent/resume-screenings/{id}
 *
 * Both tables held zero rows and had no code path at all until this change -
 * audit F-59 had them down for deletion. They are kept, tenant-scoped, and now
 * mean something.
 *
 * `resume_screenings` is NOT `talent-screening-results`. That one is the AI
 * verdict on a CANDIDATE (competency match, cultural fit, DeepSeek analysis);
 * this one is a person's review of one APPLICATION - their score, the keywords
 * they found, their comments, and their name against a date. The Screening tab
 * shows both, which is the point.
 */
import { apiClient, ApiError } from '@/services/core'
import { getLaravelContext, withLaravelParams } from '@/lib/laravel-context'
import { answersNotice } from '@/lib/fields/answers-notice'
import type { CustomFieldsPayload } from '@/lib/fields/types'

function contextParams(extra?: Record<string, string>) {
  const context = getLaravelContext()
  if (!context.token || !context.subInstituteId) {
    throw new Error('Your session has expired. Please sign in again.')
  }
  return withLaravelParams(context, extra)
}

/* ------------------------------------------------------------------ *
 * Vocabulary — the roles come from the server (talent_team_roles)
 * ------------------------------------------------------------------ */

/**
 * The three roles every organisation starts with. Used ONLY when the server is older than this screen (its answer carries no role objects, or it has no roles endpoint): they are
 * then drawn read-only, so the roster still reads. Never a source of truth: the list is the organisation's own, under Manage roles.
 */
export const DEFAULT_HIRING_ROLE_NAMES = ['HR Manager', 'Recruiter', 'Interviewer'] as const

/** One hiring role of the organisation, as `GET /talent/hiring-roles` answers it. */
export interface HiringRole {
  /** null = not stored on the server yet (the three built-in roles): they cannot be changed. */
  id: number | null
  role_key: string
  name: string
  /** Can be chosen in "Assign recruiter". */
  can_recruit: boolean
  /** Is listed first in the interview panel picker. */
  can_interview: boolean
  /** The system role this hiring role is linked to (Roles & Permissions), or null. */
  profile_id: number | null
  profile_name: string | null
  sort_order: number
  /** Switched off: it cannot be given to anybody, and the people who hold it stop counting for the two options above. */
  active: boolean
  member_count: number
}

/** A system role a hiring role can be linked to: only the standard roles of the organisation are offered. */
export interface HiringRoleProfile {
  id: number
  name: string
  role_key: string
}

/** What the signed-in person may do here: the server's own decision, so the screen hides what it would refuse. The server still decides. */
export interface HiringTeamPermissions {
  can_manage: boolean
  can_add: boolean
  can_edit: boolean
  can_delete: boolean
}

/** The system role a person really has (Employee Directory > Profile > Work > User profile). */
export interface HiringSystemRole {
  id: number
  name: string
  /** null = a role made on the Roles & Permissions screen. */
  key: string | null
}

export interface HiringTeamMember {
  id: number
  user_id: number
  name: string
  initials: string
  employee_no: string | null
  email: string | null
  department_id: number | null
  department: string | null
  /** The role's name. */
  role: string
  role_id: number | null
  role_key: string | null
  /** false = the role has been switched off; null = the server does not say. */
  role_active: boolean | null
  can_recruit: boolean
  can_interview: boolean
  active: boolean
  added_on: string | null
  system_role: HiringSystemRole | null
  /** false = their system role cannot open Recruitment; null = not known (say nothing). */
  can_open_recruitment: boolean | null
}

export interface HiringTeamSummary {
  total: number
  active: number
  /** Count per role NAME, for every role that is switched on (even at zero). */
  by_role: Record<string, number>
}

/** An employee who can be added — the endpoint excludes anyone already on the team and anyone whose account is switched off. */
export interface AssignableEmployee {
  id: number
  name: string
  /** The real employee number (never the supervisor link). */
  employee_no: string | null
  department_id: number | null
  department: string | null
}

export interface HiringTeamDepartment {
  id: number
  name: string
}

export interface HiringTeamResponse {
  members: HiringTeamMember[]
  summary: HiringTeamSummary
  /** The roles that can be given now (switched on), in list order. */
  roles: HiringRole[]
  /** True when the roles are the organisation's own stored list (they can be managed); false for the three built-in roles of an older server. */
  rolesEditable: boolean
  /** At most 50 of the people who could be added; `assignable_total` says how many there are. */
  assignable: AssignableEmployee[]
  assignable_total: number
  assignable_capped: boolean
  departments: HiringTeamDepartment[]
  permissions: HiringTeamPermissions
}

export interface HiringTeamPayload {
  user_id: number
  /** The role to give, by its id from `roles`. */
  role_id?: number | null
  /** The role's name: only for a server that has not stored the roles yet. */
  role?: string
  department_id?: number | null
  active?: boolean
  /** The organisation's own answers (Field settings): the server's guard checks them first and stores them with the member. */
  custom_fields?: CustomFieldsPayload
}

/** What `add` hands back: the new member, and the sentence to show when the member was made but its custom fields were not saved ('' when there is nothing to say). */
export type HiringTeamAdded = HiringTeamMember & { answers_notice: string }

/** The roles screen's answer: every role (switched-off ones too), the system roles they can be linked to, and what the caller may change. */
export interface HiringRolesResponse {
  roles: HiringRole[]
  profiles: HiringRoleProfile[]
  permissions: HiringTeamPermissions
  /** false = the server cannot store roles yet (older, or its update is not applied): the list is the three built-in roles, read-only. */
  ready: boolean
}

export interface HiringRolePayload {
  name: string
  can_recruit: boolean
  can_interview: boolean
  /** null = no system role. */
  profile_id: number | null
}

export type HiringRoleChange = Partial<HiringRolePayload> & { active?: boolean; sort_order?: number }

const ALL_RIGHTS: HiringTeamPermissions = { can_manage: true, can_add: true, can_edit: true, can_delete: true }
const NO_RIGHTS: HiringTeamPermissions = { can_manage: false, can_add: false, can_edit: false, can_delete: false }

/** The three built-in roles as role objects (read-only: no id). */
export function defaultHiringRoles(): HiringRole[] {
  return DEFAULT_HIRING_ROLE_NAMES.map((name, index) => ({
    id: null,
    role_key: name.toLowerCase().replace(/\s+/g, '_'),
    name,
    can_recruit: name !== 'Interviewer',
    can_interview: true,
    profile_id: null,
    profile_name: null,
    sort_order: (index + 1) * 10,
    active: true,
    member_count: 0,
  }))
}

/**
 * Roles as a server sends them: objects (this version), or plain names (a server older than this screen). A missing list is the three built-in roles; an EMPTY list is
 * exactly that: no role is switched on.
 */
export function normaliseHiringRoles(raw: unknown): HiringRole[] {
  if (!Array.isArray(raw)) return defaultHiringRoles()

  const builtIn = defaultHiringRoles()

  return raw.flatMap((item): HiringRole[] => {
    if (typeof item === 'string') {
      return [builtIn.find((role) => role.name === item) ?? { ...builtIn[0], role_key: item.toLowerCase().replace(/\s+/g, '_'), name: item, can_recruit: false, can_interview: false }]
    }
    if (!item || typeof item !== 'object' || typeof (item as { name?: unknown }).name !== 'string') return []
    const role = item as Partial<HiringRole> & { name: string }
    return [{
      id: typeof role.id === 'number' ? role.id : null,
      role_key: role.role_key ?? role.name.toLowerCase().replace(/\s+/g, '_'),
      name: role.name,
      can_recruit: role.can_recruit === true,
      can_interview: role.can_interview === true,
      profile_id: typeof role.profile_id === 'number' ? role.profile_id : null,
      profile_name: role.profile_name ?? null,
      sort_order: typeof role.sort_order === 'number' ? role.sort_order : 0,
      active: role.active !== false,
      member_count: typeof role.member_count === 'number' ? role.member_count : 0,
    }]
  })
}

function normaliseMember(raw: HiringTeamMember): HiringTeamMember {
  return {
    ...raw,
    role: String(raw.role ?? ''),
    role_id: typeof raw.role_id === 'number' ? raw.role_id : null,
    role_key: typeof raw.role_key === 'string' ? raw.role_key : null,
    role_active: typeof raw.role_active === 'boolean' ? raw.role_active : null,
    can_recruit: raw.can_recruit === true,
    can_interview: raw.can_interview === true,
    system_role: raw.system_role && typeof raw.system_role === 'object' ? raw.system_role : null,
    can_open_recruitment: typeof raw.can_open_recruitment === 'boolean' ? raw.can_open_recruitment : null,
  }
}

/** What the server sent for the roster, which an older server sends with fewer fields. */
type RawRoster = Partial<Omit<HiringTeamResponse, 'roles' | 'rolesEditable'>> & { roles?: unknown }

/**
 * The roster in one shape whatever the server's age. An older server sends the role NAMES, no `permissions` (every button is then drawn and the server decides, as before) and
 * members without a system role.
 */
export function normaliseRoster(raw: RawRoster): HiringTeamResponse {
  const roles = normaliseHiringRoles(raw.roles)
  const members = (raw.members ?? []).map(normaliseMember)
  const assignable = raw.assignable ?? []

  return {
    members,
    summary: {
      total: raw.summary?.total ?? members.length,
      active: raw.summary?.active ?? members.filter((member) => member.active).length,
      by_role: raw.summary?.by_role ?? {},
    },
    roles,
    rolesEditable: roles.every((role) => role.id !== null),
    assignable,
    assignable_total: typeof raw.assignable_total === 'number' ? raw.assignable_total : assignable.length,
    assignable_capped: raw.assignable_capped === true,
    departments: raw.departments ?? [],
    permissions: raw.permissions ?? ALL_RIGHTS,
  }
}

export interface ResumeScreening {
  id: number
  application_id: number
  candidate_name: string | null
  ai_score: number | null
  keywords_matched: string[]
  comments: string | null
  reviewed_by: number | null
  reviewer_name: string | null
  reviewed_at: string | null
  reviewed_on: string | null
}

export interface ResumeScreeningPayload {
  application_id: number
  ai_score: number
  keywords_matched?: string
  comments?: string
}

/** The Laravel envelope these endpoints return. */
interface Envelope<T> {
  status: number
  message?: string
  data: T
}

/* ------------------------------------------------------------------ *
 * Hiring team
 * ------------------------------------------------------------------ */

export interface HiringTeamFilters {
  role?: string
  search?: string
  active?: string
  /** What was typed in the Add dialog's picker: narrows `assignable` on the server. */
  q?: string
}

/**
 * The signed-in person's context for a write to the hiring ROLES. It carries their own `profile_id` (their role), and in these bodies `profile_id` means something else: the system
 * role a hiring role is linked to. A change that does not name one must not send one, or the server would read the caller's own role as the link.
 */
function roleWriteContext(): Record<string, unknown> {
  const context: Record<string, unknown> = { ...contextParams() }
  delete context.profile_id
  return context
}

async function fetchRoster(extra: Record<string, string>): Promise<HiringTeamResponse> {
  const res = await apiClient.get<Envelope<RawRoster>>('/talent/hiring-team', contextParams(extra))
  return normaliseRoster(res.data)
}

export const hiringTeamService = {
  async list(filters: HiringTeamFilters = {}): Promise<HiringTeamResponse> {
    const extra: Record<string, string> = {}
    if (filters.role && filters.role !== 'all') extra.role = filters.role
    if (filters.search) extra.search = filters.search
    if (filters.active && filters.active !== 'all') extra.active = filters.active
    if (filters.q) extra.q = filters.q

    return fetchRoster(extra)
  },

  /** The people who could be added, narrowed by what was typed (name, employee number or e-mail): the first 50, and how many there are in all. */
  async searchAssignable(q: string): Promise<Pick<HiringTeamResponse, 'assignable' | 'assignable_total' | 'assignable_capped'>> {
    const { assignable, assignable_total, assignable_capped } = await fetchRoster(q.trim() ? { q: q.trim() } : {})
    return { assignable, assignable_total, assignable_capped }
  },

  // Context goes in the body on writes, matching every other talent service here, BUT UNDER the payload: the context carries the signed-in person's own `user_id` and
  // `profile_id`, and a payload that names somebody else (the employee being added, the system role being linked) must win over it. The controller still takes the tenant and
  // the actor from the token.
  async add(payload: HiringTeamPayload): Promise<HiringTeamAdded> {
    const res = await apiClient.post<Envelope<HiringTeamMember>>('/talent/hiring-team', {
      ...contextParams(), ...payload,
    })
    return { ...normaliseMember(res.data), answers_notice: answersNotice(res) }
  },

  async update(id: number, payload: Partial<HiringTeamPayload>): Promise<HiringTeamMember> {
    const res = await apiClient.put<Envelope<HiringTeamMember>>(`/talent/hiring-team/${id}`, {
      ...contextParams(), ...payload,
    })
    return normaliseMember(res.data)
  },

  async remove(id: number): Promise<void> {
    await apiClient.delete<Envelope<null>>(`/talent/hiring-team/${id}`, contextParams())
  },

  /** Every hiring role (switched-off ones too), the system roles they can be linked to, and what the caller may change. A server with no roles endpoint gives the three built-in roles, read-only. */
  async roles(): Promise<HiringRolesResponse> {
    try {
      const res = await apiClient.get<Envelope<Partial<HiringRolesResponse> & { roles?: unknown }>>('/talent/hiring-roles', contextParams())
      const roles = normaliseHiringRoles(res.data?.roles)

      return {
        roles,
        profiles: Array.isArray(res.data?.profiles) ? res.data.profiles : [],
        permissions: res.data?.permissions ?? NO_RIGHTS,
        ready: res.data?.ready !== false && roles.every((role) => role.id !== null),
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return { roles: defaultHiringRoles(), profiles: [], permissions: NO_RIGHTS, ready: false }
      }
      throw error
    }
  },

  async createRole(payload: HiringRolePayload): Promise<HiringRole> {
    const res = await apiClient.post<Envelope<HiringRole>>('/talent/hiring-roles', { ...roleWriteContext(), ...payload })
    return normaliseHiringRoles([res.data])[0] as HiringRole
  },

  async updateRole(id: number, change: HiringRoleChange): Promise<HiringRole> {
    const res = await apiClient.put<Envelope<HiringRole>>(`/talent/hiring-roles/${id}`, { ...roleWriteContext(), ...change })
    return normaliseHiringRoles([res.data])[0] as HiringRole
  },
}

/* ------------------------------------------------------------------ *
 * Resume screening
 * ------------------------------------------------------------------ */

export interface ResumeScreeningResponse {
  screenings: ResumeScreening[]
  latest: ResumeScreening | null
}

export const resumeScreeningService = {
  async forApplication(applicationId: number): Promise<ResumeScreeningResponse> {
    const res = await apiClient.get<Envelope<ResumeScreeningResponse>>(
      '/talent/resume-screenings',
      contextParams({ application_id: String(applicationId) }),
    )
    return res.data
  },

  // `reviewed_by` is never sent: the controller stamps it from the token, so a
  // sign-off cannot be recorded under somebody else's name.
  async record(payload: ResumeScreeningPayload): Promise<ResumeScreening> {
    const res = await apiClient.post<Envelope<ResumeScreening>>('/talent/resume-screenings', {
      ...payload, ...contextParams(),
    })
    return res.data
  },
}
