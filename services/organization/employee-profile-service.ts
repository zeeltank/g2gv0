/**
 * Employee Profile Service
 * Handles REST API integrations for Employee View Profile tabs
 */

import { apiClient, webClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { getLaravelContext, withLaravelParams } from '@/lib/laravel-context'

/**
 * One skill a job role lists, as the edit payload carries it (`jobroleSkills`; tbluserController::edit).
 *
 * `skill_id` and `title` are null when the role's skill text matches nothing in the skills library: such a row can be shown but not rated. `proficiency_level` is what the ROLE needs
 * (1 to 5), written by the server as a number or as a numeric string.
 */
export interface RoleSkillRow {
  jobrole_skill_id: number | null
  jobrole: string | null
  skill: string | null
  skill_id: number | null
  title: string | null
  category: string | null
  sub_category: string | null
  description: string | null
  proficiency_level: number | string | null
  source?: string | null
}

/**
 * One skill the PERSON has a row for (`userRatedSkills`): the skill matrix row joined to the skills library. `skill_level` is the level the person was given (1 to 5), or null when the row
 * holds something else (a confirmation) and no level yet. The matrix row's own `id` is not a skill id: a skill is addressed by `skill_id`.
 */
export interface RatedSkillRow {
  id: number
  user_id: number | null
  skill_id: number
  skill_level: number | string | null
  title: string | null
  category: string | null
  sub_category: string | null
  description: string | null
}

/** One task of the person's job role (`jobroleTasks`), the first of each task name (the server groups by task). `id` is the key the readiness answer is matched on. */
export interface RoleTaskRow {
  id: number
  jobrole?: string | null
  critical_work_function: string | null
  task: string | null
}

/**
 * The job role's own row (`usersJobroleComponent`, the s_user_jobrole record). `responsibilities` is free text the organisation wrote for the ROLE: one sentence per line or a bulleted
 * paragraph. It is null, with the rest of the payload, for a person without a job role.
 */
export interface JobRoleComponent {
  id?: number
  jobrole: string | null
  department?: string | null
  sub_department?: string | null
  description?: string | null
  responsibilities?: string | null
}

export interface EmployeeProfileFullResponse {
  status_code?: number | string
  status?: number | string
  message?: string
  data?: Record<string, any>
  jobroleSkills?: RoleSkillRow[]
  skills?: any[]
  userRatedSkills?: RatedSkillRow[]
  jobroleTasks?: RoleTaskRow[]
  usersJobroleComponent?: JobRoleComponent | null
  userLevelOfResponsibility?: Record<string, any>
  user_profiles?: any[]
  employees?: any[]
  documentTypeLists?: any[]
  documentLists?: any[]
  departments?: any[]
  jobroleList?: any[]
}

export async function fetchEmployeeProfile(
  id: string | number,
  context?: LaravelContext
): Promise<EmployeeProfileFullResponse> {
  const ctx = context || getLaravelContext()
  const params = withLaravelParams(ctx)
  return webClient.get<EmployeeProfileFullResponse>(`/user/add_user/${id}/edit`, params)
}

export async function updateEmployeeProfile(
  id: string | number,
  payload: Record<string, any>,
  context?: LaravelContext
): Promise<{ status?: string | number; message?: string }> {
  const ctx = context || getLaravelContext()
  const params = withLaravelParams(ctx)
  return webClient.post(`/user/add_user/${id}`, payload, { params })
}

/*
 * `uploadEmployeeDocument` was here, posting to /user/user_document/{id}.
 *
 * REMOVED RATHER THAN LEFT UNUSED. That route writes the object PUBLIC into
 * `public/hp_staff_document/` - the same folder the self-service upload writes
 * PRIVATE - records no file_path, mime_type or file_size, and takes
 * sub_institute_id from the request body rather than the token. Two writers
 * disagreeing about visibility in one folder is why a download worked or failed
 * depending on which screen had filed the document.
 *
 * Uploads now go through accountService.uploadEmployeeDocument ->
 * POST /api/employees-management/{id}/documents, which is the same filer the
 * employee's own screen uses. An orphaned helper that still wrote files world-
 * readable is precisely what the next person would have reached for.
 *
 * The Laravel route itself stays for the Blade screens that still post to it.
 */

export async function fetchCompetencyProfile(
  id: string | number,
  context?: LaravelContext
): Promise<any> {
  const ctx = context || getLaravelContext()
  const params = withLaravelParams(ctx)
  return apiClient.get(`/competency/employee-profiles/${id}`, params)
}

/*
 * fetchJobRoleKaba() WAS REMOVED HERE.
 *
 * It read GET /get-kaba, which walks `s_library_map` - a NAME-keyed side table
 * that is not the competency model - and it had exactly one caller: the
 * employee drawer's Competency Rating tab. That tab now reads
 * fetchKasbaRatings() below, which walks the real chain, so this had no callers
 * left.
 *
 * THE ENDPOINT ITSELF IS NOT RETIRED, and that is worth being precise about.
 * lib/ai/services/hp-api.ts still calls /get-kaba directly for the AI
 * generator's job-role skill lookup. So `s_library_map` still has a reader and
 * cannot be dropped - only this client of it is gone.
 */

/**
 * THE COMPETENCY CHAIN, which is what this tab was always meant to show.
 *
 * `fetchJobRoleKaba` above reads /get-kaba, which walks `s_library_map` — a
 * NAME-keyed side table that is not the competency model. This one walks the
 * real chain:
 *
 *   jobrole_competency_map -> competency_kasba_item -> competency
 *
 * and LEFT JOINs the employee's own ratings, so an unrated item comes back with
 * `rating: null`. That distinction is the point: /get-kaba defaults
 * proficiency_level to "5", which is what made every unassessed competency
 * render as full marks.
 *
 * It is tenant-scoped on both joined tables from the token, resolves the
 * employee's role through both the id column and the legacy text one, and says
 * honestly which of the two empty states it is in.
 */
export interface KasbaRatingItem {
  kasba_item_id: number
  kasba_type: string
  item_id: number | null
  item_label: string | null
  /** Resolved from the dimension's library when item_id is set, else item_label. */
  title: string | null
  /** The id points at a library row that no longer exists. Shown, not hidden. */
  title_missing: boolean
  competency_id: number
  competency_name: string | null
  /** What the ROLE requires. Never this person's score. */
  required_proficiency: number | null
  is_mandatory: number | boolean | null
  /**
   * The atom's share of the competency's roll-up.
   *
   * `k.weight` has always been selected and returned; this type simply never
   * declared it, so the drawer could not show the one number that explains why
   * two atoms rated 3 and 2 produce a level of 2.5 rather than a plain average.
   */
  weight: number | string | null
  /** null means nobody has assessed them — not zero. */
  rating: number | null
  note: string | null
  rated_at: string | null
  /** Who made the assessment. Distinguishes a self-rating from a manager's. */
  assessor_name: string | null
  /** How the rating was recorded — `self`, `manual`, a seed, an import. */
  source: string | null
}

export interface KasbaRatingResponse {
  status: number
  data: {
    user_id: number
    jobrole_id: number | null
    items: KasbaRatingItem[]
    rated: number
    total: number
  }
  empty_is_expected: boolean
  empty_reason: string | null
  rating_range: { min: number; max: number }
}

export async function fetchKasbaRatings(
  userId: string | number,
  context?: LaravelContext,
): Promise<KasbaRatingResponse> {
  const ctx = context || getLaravelContext()
  return apiClient.get<KasbaRatingResponse>(
    '/competency/kasba-rating',
    withLaravelParams(ctx, { user_id: String(userId) }),
  )
}

/*
 * JobRoleNotMappedError WAS REMOVED HERE, with fetchJobRoleKaba that threw it.
 *
 * It existed to turn /get-kaba's 404 into "not mapped yet" rather than an error
 * card. The replacement endpoint does not need it: it answers 200 with
 * `empty_is_expected` and a reason naming WHICH empty it is - no job role, or a
 * role with no competencies mapped. An expected state is better as a field than
 * as an exception, because there are two of them and an exception only carries
 * one.
 */

export async function updateSkillRating(
  id: string | number,
  matrixId: number | string,
  level: number,
  context?: LaravelContext
): Promise<any> {
  const ctx = context || getLaravelContext()
  const params = withLaravelParams(ctx)
  return apiClient.put(`/competency/employee-profiles/${id}/skills/${matrixId}`, { proficiency_level: level }, { params })
}

/**
 * Saves the level (1 to 5) a person has reached in one skill: PUT /competency/employee-profiles/{userId}/skills/by-skill/{skillId}.
 *
 * The body is `{ skill_level }` and nothing else. The route also accepts lists of confirmed knowledge, ability, attitude and behaviour items; sending none of them leaves what is
 * stored as it is, so this call can never overwrite them. It cannot CLEAR a level either: the route writes `skill_level` only when it is filled in, so a null is ignored and
 * a screen offers no way to remove a level.
 *
 * `skillId` is the skills library id (`RoleSkillRow.skill_id`, `RatedSkillRow.skill_id`), never the matrix row's `id`. The route is for HR, administrators and managers; it
 * answers 403 to anybody else and the server's own sentence is thrown as the message. The token goes in the Authorization header (apiClient), not in the address; the organisation
 * is the one the token belongs to.
 */
export async function saveSkillLevel(
  userId: string | number,
  skillId: string | number,
  level: number,
): Promise<{ matrix_id: number; skill_id: number; title: string }> {
  const response = await apiClient.put<{
    status: number | string
    message?: string
    data: { matrix_id: number; skill_id: number; title: string }
  }>(`/competency/employee-profiles/${userId}/skills/by-skill/${skillId}`, { skill_level: level })

  if (String(response?.status) === '0') {
    throw new Error(response?.message || 'The level was refused.')
  }

  return response.data
}

/**
 * THE EMPLOYEE LIST — GET /competency/employee-profiles.
 *
 * Added because Employee Profiles took a `userId` prop and NOTHING COULD SUPPLY
 * ONE: the backend had show/{id} and no index, so HR always saw their own record.
 * Same shape of gap as the AI generator's job-role list.
 *
 * Tenant-scoped server-side from the token; guarded profile:admin,hr. An HR user
 * cannot list another organization's people, and an employee cannot call it.
 */
export interface EmployeeListItem {
  id: number
  first_name: string | null
  last_name: string | null
  email: string | null
  jobtitle_id: number | null
  jobrole: string | null
}

export async function fetchEmployeeList(
  context: LaravelContext,
  q?: string,
): Promise<{
  employees: EmployeeListItem[]
  shown: number
  total: number
  truncated: boolean
  empty_reason: string | null
}> {
  const res = await apiClient.get<{
    status: number
    data: { employees: EmployeeListItem[]; shown: number; total: number }
    truncated: boolean
    empty_reason: string | null
  }>(
    '/competency/employee-profiles',
    withLaravelParams(context, q ? { q } : {}),
  )

  return {
    ...res.data,
    truncated: res.truncated,
    empty_reason: res.empty_reason,
  }
}
