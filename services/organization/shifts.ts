import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import type { CustomFieldsPayload } from '@/lib/fields/types'

/**
 * Shift Master's API client. Talks to /api/shifts (HRMS\ShiftController).
 *
 * Reads need a token; writes are HR/admin only on the server. Mutations throw
 * on a Laravel-level failure (status 0) so a refused save cannot look saved.
 *
 * Shapes follow Docs/platform-services/shift-schedule/01-CONTRACT.md section 3.1. Everything the
 * contract ADDS to an existing row is optional here, so this client also works against a server
 * that has not got the additions yet and the screens simply show less.
 */

export type Weekday =
  | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'

/** One weekday of a weekly pattern. Times are "HH:mm", null when the day is not worked. */
export type ShiftDay = {
  weekday: Weekday
  is_working: boolean
  in_time: string | null
  out_time: string | null
}

export type ShiftCategory = 'general' | 'morning' | 'evening' | 'night' | 'flexible' | 'custom'

/** A compliance hint. Warn only: nothing here ever blocks a save. */
export type ComplianceWarning = {
  rule_id: string
  severity?: 'warn' | string
  weekday: Weekday | string | null
  message: string
  /** The clause the message names, e.g. "Gujarat Shops and Establishments Act 2019 s.12 (as amended 2026)". */
  citation?: string
  source_url?: string
}

export type CompliancePack = 'gujarat_shops' | 'osh_code' | 'off'

export type Shift = {
  id: number
  name: string
  code: string | null
  /** "HH:mm". The headline hours: the first working weekday's times. */
  start_time: string
  end_time: string
  /** End is not after start, so the shift runs past midnight. Set by the server. */
  is_overnight: boolean | number
  break_minutes: number
  grace_minutes: number
  color: string | null
  description: string | null
  /** 1 active, 0 inactive. */
  status: number
  /** How many employees are on it. Only on the list. */
  employee_count?: number
  /** Added by the shift/schedule merge (contract 3.1). */
  category?: ShiftCategory | null
  /** Seven rows, Monday first. */
  days?: ShiftDay[]
  warnings?: ComplianceWarning[]
  /** Alias of employee_count. */
  people_count?: number
}

export type ShiftInput = {
  name: string
  code?: string
  start_time: string
  end_time: string
  break_minutes?: number
  grace_minutes?: number
  color?: string
  description?: string
  status: 0 | 1
  category?: ShiftCategory
  days?: ShiftDay[]
  custom_fields?: CustomFieldsPayload
}

/** What a preview or an apply of "put these people on this shift" says (RosterWriter::preview, contract section 2). */
export type AssignPreviewWeekday = {
  weekday: string
  is_working?: boolean
  in_time?: string | null
  out_time?: string | null
  is_weekend?: boolean
  already_match?: number
  would_change?: number
  would_set?: number
  employee_set?: number
}

export type AssignPreview = {
  employees: number
  employees_touched: number
  total_would_change: number
  employees_left_alone: number
  /** The contract says a list of {user_id, weekdays}; the older department preview answered a user_id -> name map. Both are read. */
  employees_left_alone_list?: Array<{ user_id: number; weekdays?: string[]; name?: string }> | Record<string, string>
  per_weekday?: AssignPreviewWeekday[]
  warnings?: ComplianceWarning[]
  total_would_set?: number
}

export type AssignOptions = {
  /** Only these weekdays. Omit for the whole week. */
  weekdays?: string[]
  /** Also overwrite days the employee chose for themselves. Off unless sent. */
  overrideEmployeeHours?: boolean
}

type StatusResponse = { status?: number | string; message?: string }

async function ensureSuccess<T extends StatusResponse>(request: Promise<T>): Promise<T> {
  const response = await request
  if (String(response.status) === '0') {
    throw new Error(response.message || 'The request was refused.')
  }
  return response
}

function baseParams(context: LaravelContext) {
  return {
    sub_institute_id: context.subInstituteId,
    ...(context.token ? { type: 'api', token: context.token } : {}),
  }
}

/** The body of POST /shifts/assign. Weekdays and the override are sent only when they mean something. */
export function assignBody(
  shiftId: number,
  employeeIds: number[],
  options: AssignOptions = {},
  preview = false,
) {
  return {
    shift_id: shiftId,
    employee_ids: employeeIds,
    ...(options.weekdays && options.weekdays.length > 0 && options.weekdays.length < 7 ? { weekdays: options.weekdays } : {}),
    ...(options.overrideEmployeeHours ? { override_employee_hours: true } : {}),
    ...(preview ? { preview: true } : {}),
  }
}

export const shiftService = {
  list: (context: LaravelContext) =>
    apiClient.get<{ status: number; data: Shift[] }>('/shifts', baseParams(context)),

  create: (context: LaravelContext, payload: ShiftInput) =>
    ensureSuccess(
      apiClient.post<StatusResponse & { data: Shift }>('/shifts', payload, { params: baseParams(context) }),
    ),

  update: (context: LaravelContext, id: number, payload: ShiftInput) =>
    ensureSuccess(
      apiClient.put<StatusResponse & { data: Shift }>(`/shifts/${id}`, payload, { params: baseParams(context) }),
    ),

  /**
   * Hints for a week that is being edited. Writes nothing.
   *
   * `pack` is left out unless given, so the server uses the organisation's own choice.
   */
  check: (context: LaravelContext, body: { days: ShiftDay[]; break_minutes?: number; pack?: CompliancePack }) =>
    ensureSuccess(
      apiClient.post<StatusResponse & { data: { warnings: ComplianceWarning[] } }>(
        '/shifts/check',
        body,
        { params: baseParams(context) },
      ),
    ),

  /** Put a selection of employees on one (active) shift. Admin/HR only. */
  assign: (context: LaravelContext, shiftId: number, employeeIds: number[], options: AssignOptions = {}) =>
    ensureSuccess(
      apiClient.post<StatusResponse & { updated: number; unchanged?: number; left_alone?: number }>(
        '/shifts/assign',
        assignBody(shiftId, employeeIds, options),
        { params: baseParams(context) },
      ),
    ),

  /** What an assign would do. Writes nothing. */
  assignPreview: (context: LaravelContext, shiftId: number, employeeIds: number[], options: AssignOptions = {}) =>
    ensureSuccess(
      apiClient.post<StatusResponse & { data: AssignPreview }>(
        '/shifts/assign',
        assignBody(shiftId, employeeIds, options, true),
        { params: baseParams(context) },
      ),
    ),

  remove: (context: LaravelContext, id: number) =>
    ensureSuccess(apiClient.delete<StatusResponse>(`/shifts/${id}`, baseParams(context))),
}
