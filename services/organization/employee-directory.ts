import { apiClient } from '@/services/core'
import { customFilterParams, customSortParams, type CustomListSort } from '@/lib/fields/list-params'
import type { LaravelContext } from '@/lib/laravel-context'
import type { ShiftCategory, ShiftDay } from '@/services/organization/shifts'
import type { ScheduleSummaryData } from '@/services/hrms/schedules'

/**
 * The Employee Directory's API client.
 *
 * Talks to /api/employees-management (HRMS\EmployeeDirectoryController), the
 * sibling of /api/departments-management. Deliberately NOT the legacy
 * /user/add_user web route the screen used to call directly with a raw fetch:
 * that one is session-shaped, returned all 99 tbluser columns per employee
 * (including the cleartext plain_password), and had no create path an API
 * caller could reach.
 *
 * apiClient, not webClient - these are routes/api.php routes, and apiClient
 * attaches the bearer token from the stored session on every request, so the
 * token never goes in a query string.
 */

/** One row of the directory list. */
export type DirectoryEmployee = {
  id: number
  first_name: string | null
  middle_name: string | null
  last_name: string | null
  full_name: string | null
  email: string | null
  mobile: string | null
  /** The stored FILENAME. Not servable on its own - see `image_url`. */
  image: string | null
  /**
   * The photo, as a URL the browser can actually load.
   *
   * Built server-side, because the filename alone (`41_a8Kd.jpg`) is meaningless
   * to a browser: it resolves against this app's own origin and 404s, which is
   * exactly what the directory did for every employee who had a photo. Which
   * bucket and folder avatars live in is the API's business, not a screen's.
   */
  image_url: string | null
  employee_no: string | null
  employee_id: string | null
  department_id: number | null
  allocated_standards: string | null
  jobtitle_id: number | null
  user_profile_id: number | null
  status: number
  joined_date: string | null
  /** Years of experience, as stored (a plain number such as "5" or "2.5"). Returned by the single-employee read, not by the list (QF13). */
  total_experience?: string | null
  city: string | null
  state: string | null
  /**
   * A relationship TYPE, historically - its live values are strings like
   * "Subordinate", not ids. Declared as it comes back; nothing writes it.
   */
  supervisor_opt: string | number | null
  /** Who this person reports to. The column leave and the gates read. */
  reporting_manager_id: number | null
  /** Shift Master shift (hrms_shifts.id) and its name. */
  shift_id: number | null
  shift_name: string | null
  /** The center this person works at (Centers screen). Null until one is assigned; absent on a backend that has not got centers yet. */
  location_id?: number | null
  location_name?: string | null
  profile_name: string | null
  department_name: string | null
  jobrole: string | null
  jobrole_id: number | null
  /** The days this person does not work each week, as three-letter names in week order (["Sat","Sun"]), from the one working-days service payroll uses; null when it cannot say. Absent on an older server. */
  weekly_off?: string[] | null
  /** True when this person has no schedule, so Sunday is counted for them by default, the way payroll counts it. Absent on an older server. */
  weekly_off_is_default?: boolean
  /** True for a person who has left. Sent on every row by a server that has the former-employee rule; absent on an older one. */
  is_former?: boolean
  /** The day they left (their last working day), "YYYY-MM-DD", when the server sends one. */
  last_working_day?: string | null
  /** The step of the grade ladder the person holds (a `ReferenceData.grades` code) and its words ("G2"), or null. On every row, for HR and administrators, when the organisation has a ladder; absent otherwise. */
  grade_code?: string | null
  grade?: string | null
}

/** The single-employee shape adds the fields the drawer edits. */
export type DirectoryEmployeeDetail = DirectoryEmployee & {
  name_suffix: string | null
  gender: string | null
  birthdate: string | null
  subject_ids: number | null
  address: string | null
  address_2: string | null
  pincode: string | null
  reporting_method: string | null
  bank_name: string | null
  branch_name: string | null
  qualification: string | null
  /** The step of the organisation's grade ladder this person holds (a `ReferenceData.grades` code), or null. Sent to HR and administrators only; absent on an older server. */
  grade_code?: string | null
  /** What the person's grade row says when it names no step of the ladder ("Senior"), or null. */
  grade_text?: string | null
  /** What the person is on (a shift, own hours, or not set), from the roster writer. Added by the shift/schedule merge; absent on an older server. */
  schedule_summary?: ScheduleSummaryData
} & Record<WorkingDay, number>
  & Partial<Record<`${WorkingDay}_in_date` | `${WorkingDay}_out_date`, string | null>>

export type WorkingDay =
  | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'

export const WORKING_DAYS: WorkingDay[] = [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]

/** One row of the per-day attendance grid, as the API takes it. */
export type ScheduleEntry = {
  day: WorkingDay
  working: boolean
  /** "HH:mm". Null when the day is not worked. */
  in_time: string | null
  out_time: string | null
}

/** One step of the organisation's grade ladder (Master Setup > Designations and grades): `code` is what is sent, `grade` is what people read, `designation` goes with it. */
export type GradeStep = { code: string; grade: string; designation: string | null }

export type ReferenceData = {
  /**
   * Active Shift Master shifts, for the Shift picker. Times are "HH:mm". `color`, `category` and `days`
   * are added by the shift/schedule merge (contract 3.5) and are absent on an older server.
   */
  shifts: {
    id: number
    name: string
    start_time: string
    end_time: string
    color?: string | null
    category?: ShiftCategory | null
    days?: ShiftDay[]
  }[]
  /** department id -> the shift a new hire in it gets. Absent on an older server. */
  department_default_shifts?: Record<string, number>
  /** `location_id` is the department's center: null/absent means institute-wide. */
  departments: { id: number; name: string; parent_id: number | null; location_id?: number | null }[]
  /** Active centers of this institute, for the Center picker. Empty when it has none; absent on a backend that has not got centers yet. */
  locations?: { id: number; name: string; code: string | null }[]
  /** True once the institute has at least one active center: a NEW employee must then be given one. */
  centers_required?: boolean
  job_roles: { id: number; name: string; department_id: number | null; category: string | null }[]
  user_profiles: { id: number; name: string }[]
  levels_of_responsibility: { id: number; level: number; guiding_phrase: string | null }[]
  /** The organisation's grade ladder, for the Grade select: HR and administrators only, empty when it has none, absent on an older server. */
  grades?: GradeStep[]
  managers: { id: number; first_name: string | null; last_name: string | null; employee_no: string | null }[]
  next_employee_no: string
  default_schedule: ScheduleEntry[]
}

/**
 * The list's own answer to "why is this empty?".
 *
 * `empty_is_expected` distinguishes "this organisation has no employees" from
 * "no employee matches these filters" - two different things that the old
 * screen rendered identically, when it rendered them at all.
 */
export type ListMeta = {
  total: number
  empty_is_expected: boolean
  empty_reason: string | null
  /** True when this answer can be filtered by `grade` and its rows carry `grade_code` and `grade` (HR or an administrator, and the organisation has a ladder). Absent on an older server. */
  grade_filter?: boolean
}

export type EmployeeListResponse = {
  status: number
  message: string
  data: DirectoryEmployee[]
  meta: ListMeta
}

/** How a set-password link reached the new person — or why it did not. */
export type InviteDelivery = 'email' | 'link' | 'failed'

export type CreateEmployeeResult = {
  id: number
  email: string
  /**
   * The real outcome, replacing a boolean that was ALWAYS true.
   *
   * `invite_sent` came back `true` whenever a `password_reset_tokens` row
   * inserted — and nothing ever sent an email — so the screen reported a
   * delivery that had not happened, for every employee ever created.
   */
  invite: InviteDelivery
  /** Present only when `invite === 'link'`; withheld once it has been emailed. */
  invite_link: string | null
  invite_expires_hours: number
  invite_error: string | null
  /** Legacy key, kept for older callers. True only for a real send now. */
  invite_sent: boolean
  /** False only when a grade was sent and could not be saved (the person exists either way). Absent on an older server. */
  grade_saved?: boolean
}

export type EmployeeFilters = {
  q?: string
  departmentId?: string
  jobroleId?: string
  locationId?: string
  /** '0' | '1' | '' - kept as a string so '0' survives the truthiness check. */
  status?: string
  /** `show` lists people who have left with everybody else, `only` lists only them. Left out, the list is current employees only, as it always was. */
  former?: 'show' | 'only'
  /** A step of the grade ladder (its code) to narrow the list to, or `_none` for the people who hold none. HR and administrators only: the server refuses it for anybody else. */
  grade?: string
  /** Custom fields to narrow the list by: field id to what is asked for. Only the ones the person was offered as filters are accepted by the server. */
  custom?: Record<string, string>
  /** One list-visible custom field to order by. */
  customSort?: CustomListSort | null
}

export type EmployeeTransferRow = {
  id: number
  effective_date: string | null
  status: string | null
  remarks: string | null
  created_at: string | null
  from_department_id: number | null
  to_department_id: number | null
  from_department: string | null
  to_department: string | null
  from_location_id?: number | null
  to_location_id?: number | null
  from_location?: string | null
  to_location?: string | null
  created_by_name: string | null
}

export type TransferPayload = {
  to_location_id?: number | null
  to_department_id?: number | null
  effective_date?: string
  reason: string
}

export type TransferResponse = {
  status: number
  message: string
  data: {
    id: number
    location_id: number | null
    department_id: number | null
    history_id: number | null
  }
}

export type BulkCenterResponse = {
  status: number
  message: string
  data: {
    updated: number
    skipped: Array<{ id: number; reason: string }>
  }
}

/**
 * What a person was hired on, for HR: `GET /employees-management/{id}/hire-terms` (talent finish run, 24 Dec 2026, decision D6). Administrator, hr_manager and hr_executive only: any
 * other role is refused with a 403, and a person who is not in the caller's organisation is a 404.
 *
 * Written once, when the offer was accepted. `ctc: null` means the person was not hired through an offer. The CTC is salary data: `amount` is a number only when the offer said ONE
 * plain number (rupees per year); anything else ("12 LPA", "negotiable") comes with `amount: null` and the offer's own words in `text`, and is never turned into a figure.
 * `salary_structure.exists` false means payroll holds no pay heads for the person yet. Nothing here writes into payroll.
 */
export type HireTermsCtc = {
  amount: number | null
  text: string | null
  /** 'INR' today. */
  currency: string | null
  /** 'year' today. */
  period: string | null
  /** The day the offer's start date gave, "YYYY-MM-DD". */
  effective_from: string | null
  offer_id: number | null
}

export type EmployeeHireTerms = {
  employee_id: number
  employment_type: string | null
  designation: string | null
  grade: string | null
  ctc: HireTermsCtc | null
  salary_structure: { exists: boolean; latest_year: number | null }
}

/**
 * What a person is on the hiring team, for HR: `GET /employees-management/{id}/hiring-team` (Talent round 2, 25 Dec 2026). Administrator, hr_manager and hr_executive only: any other role is
 * refused with a 403, and a person who is not in the caller's organisation is a 404. Read only.
 *
 * `member: null` says the person is not on the hiring team (never added, or removed), and is also what a server that has no hiring team yet answers. The answer is built by the same reader as the
 * roster on Talent > Administration, so the two agree. `role_active: false` says the hiring role is switched off (both flags are then false); `null`, that no stored role matches the label.
 * `can_open_recruitment: null` says it cannot be known: a screen says nothing then, never "no".
 */
export type HiringTeamSystemRole = {
  id: number
  name: string
  /** The key the gates compare; null for a role made on the Roles & Permissions screen. */
  key: string | null
}

export type HiringTeamMember = {
  id: number
  role_id: number | null
  /** The hiring role's current name (or the label the row holds when no stored role matches). */
  role: string
  role_key: string | null
  role_active: boolean | null
  can_recruit: boolean
  can_interview: boolean
  /** The row is switched on. */
  active: boolean
  department_id: number | null
  department: string | null
  /** "YYYY-MM-DD". */
  added_on: string | null
  system_role: HiringTeamSystemRole | null
  can_open_recruitment: boolean | null
}

export type EmployeeHiringTeam = {
  employee_id: number
  member: HiringTeamMember | null
}

type StatusResponse = { status?: number | string; status_code?: number | string; message?: string }

/**
 * Mutations throw on a Laravel-level failure; GETs deliberately do not.
 *
 * Same split as the department service: a read that comes back empty is a
 * legitimate answer the caller has to be able to render, while a write that
 * did not happen must not look like one that did.
 */
async function ensureSuccess<T extends StatusResponse>(request: Promise<T>): Promise<T> {
  const response = await request
  const status = response.status ?? response.status_code
  if (String(status) === '0') {
    throw new Error(response.message || 'The request was refused.')
  }
  return response
}

/**
 * Only the filters that are actually set.
 *
 * Every value stays a string on purpose: the backend tests `filled('status')`,
 * and a numeric 0 would be dropped here by the truthiness check while the
 * string '0' survives - which is the difference between "show inactive
 * employees" and "show everyone".
 */
function listParams(context: LaravelContext, filters: EmployeeFilters = {}) {
  return {
    sub_institute_id: context.subInstituteId,
    ...(context.token ? { type: 'api', token: context.token } : {}),
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.departmentId ? { department_id: filters.departmentId } : {}),
    ...(filters.jobroleId ? { jobrole_id: filters.jobroleId } : {}),
    ...(filters.locationId ? { location_id: filters.locationId } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.former ? { former: filters.former } : {}),
    ...(filters.grade ? { grade: filters.grade } : {}),
    ...customFilterParams(filters.custom),
    ...customSortParams(filters.customSort),
  }
}

function baseParams(context: LaravelContext) {
  return {
    sub_institute_id: context.subInstituteId,
    ...(context.token ? { type: 'api', token: context.token } : {}),
  }
}

/** apiClient.patch takes no options, so its params ride on the URL. */
function query(context: LaravelContext) {
  return new URLSearchParams(baseParams(context)).toString()
}

export const employeeDirectoryService = {
  list: (context: LaravelContext, filters?: EmployeeFilters) =>
    apiClient.get<EmployeeListResponse>('/employees-management', listParams(context, filters)),

  referenceData: (context: LaravelContext) =>
    apiClient.get<{ status: number; data: ReferenceData }>(
      '/employees-management/reference-data',
      baseParams(context),
    ),

  get: (context: LaravelContext, id: number | string) =>
    apiClient.get<{ status: number; data: DirectoryEmployeeDetail }>(
      `/employees-management/${id}`,
      baseParams(context),
    ),

  create: (context: LaravelContext, payload: Record<string, unknown>) =>
    ensureSuccess(
      apiClient.post<StatusResponse & { data: CreateEmployeeResult }>(
        '/employees-management',
        payload,
        { params: baseParams(context) },
      ),
    ),

  update: (context: LaravelContext, id: number | string, payload: Record<string, unknown>) =>
    ensureSuccess(
      apiClient.put<StatusResponse & { data: DirectoryEmployeeDetail }>(
        `/employees-management/${id}`,
        payload,
        { params: baseParams(context) },
      ),
    ),

  setStatus: (context: LaravelContext, id: number | string, status: 0 | 1, reason?: string) =>
    ensureSuccess(
      apiClient.patch<StatusResponse>(
        `/employees-management/${id}/status?${query(context)}`,
        { status, reason },
      ),
    ),

  /** Admin-only: recolour a DIFFERENT employee's Task Calendar cards. See `routes/api.php`'s `profile:admin` group. */
  setTaskCardColor: (context: LaravelContext, id: number | string, color: string) =>
    ensureSuccess(
      apiClient.put<StatusResponse>(
        `/employees-management/${id}/task-card-color`,
        { color },
        { params: baseParams(context) },
      ),
    ),

  invite: (context: LaravelContext, id: number | string) =>
    ensureSuccess(
      apiClient.post<StatusResponse>(
        `/employees-management/${id}/invite`,
        {},
        { params: baseParams(context) },
      ),
    ),

  transfer: (context: LaravelContext, id: number | string, payload: TransferPayload) =>
    ensureSuccess(
      apiClient.post<TransferResponse>(
        `/employees-management/${id}/transfer`,
        payload,
        { params: baseParams(context) },
      ),
    ),

  transfers: (context: LaravelContext, id: number | string) =>
    apiClient.get<{ status: number; data: EmployeeTransferRow[] }>(
      `/employees-management/${id}/transfers`,
      baseParams(context),
    ),

  /**
   * HR only, read only: what the person is on the hiring team (the role, whether they are active, the department, the day they were added, their system role and whether it can open Recruitment).
   *
   * No query string on purpose, as with the hire terms: the Authorization header that apiClient adds is the credential, and the server takes the organisation from the token. A 403 (not HR) or a 404 (not
   * in this organisation, or a server that has no such route yet) rejects with an ApiError; the panel that calls it draws nothing for those, and offers "Try again" for a server error.
   */
  hiringTeam: (id: number | string) =>
    apiClient.get<{ status: number; message?: string; data: EmployeeHiringTeam }>(`/employees-management/${id}/hiring-team`),

  /**
   * HR only, read only: what the person was hired on (employment type, designation, grade, the CTC of the offer).
   *
   * No query string on purpose: the Authorization header that apiClient adds is the credential, and the server takes the organisation from the token, so neither the token nor
   * the organisation rides in a URL that is about somebody's pay. A 403 (not HR) or a 404 (not in this organisation) rejects with an ApiError; the panel that calls it treats
   * every failure as "nothing to show".
   */
  hireTerms: (id: number | string) =>
    apiClient.get<{ status: number; message?: string; data: EmployeeHireTerms }>(`/employees-management/${id}/hire-terms`),

  bulkCenter: (context: LaravelContext, userIds: number[], locationId: number | null) =>
    ensureSuccess(
      apiClient.post<BulkCenterResponse>(
        '/employees-management/bulk-center',
        { user_ids: userIds, location_id: locationId },
        { params: baseParams(context) },
      ),
    ),
}
