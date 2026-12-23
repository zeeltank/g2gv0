/**
 * Schedules: who works which week, and the switches around it.
 *
 * Talks to the endpoints of Docs/platform-services/shift-schedule/01-CONTRACT.md sections 3.2, 3.3 and 3.6
 * (all under /api/attendance/admin, admin and HR only). Every field the contract does not guarantee is
 * optional, so this client also works against a server that is a version behind: the screen then shows less
 * instead of failing.
 *
 * The employee id is always sent AFTER the spread of the Laravel params. `withLaravelParams` carries the
 * caller's own `user_id`, and the subject of these calls is somebody else.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'
import type { CompliancePack, ShiftCategory, ShiftDay } from '@/services/organization/shifts'

type StatusResponse = { status?: number | string; message?: string }

async function ensureSuccess<T extends StatusResponse>(request: Promise<T>): Promise<T> {
  const response = await request
  if (String(response.status) === '0') {
    throw new Error(response.message || 'The request was refused.')
  }
  return response
}

/** What a person's week is made of: a named shift, hours of their own, or nothing set yet. */
export type ScheduleKind = 'shift' | 'custom' | 'unset'

export type ScheduleOverviewState = 'all' | 'unset' | 'drift' | 'custom' | 'pending'

export type ScheduleOverviewRow = {
  user_id: number
  name: string
  employee_code: string | null
  department_id: number | null
  department_name: string | null
  kind: ScheduleKind
  shift_id: number | null
  shift_name: string | null
  shift_color: string | null
  category: ShiftCategory | null
  /** Seven rows, Monday first. */
  week: ShiftDay[]
  /** The person holds a shift whose hours they do not match. Shown, never auto-fixed. */
  drift: boolean
  drift_detail: { shift_week: ShiftDay[]; own_week: ShiftDay[] } | null
  source: string | null
  since: string | null
  pending_request: boolean
}

export type ScheduleOverviewCounts = {
  all: number
  unset: number
  drift: number
  custom: number
  pending: number
}

export type ScheduleOverviewMeta = {
  page: number
  per_page: number
  total: number
  total_pages: number
  counts: ScheduleOverviewCounts
}

export type ScheduleOverviewQuery = {
  departmentId?: string
  shiftId?: string
  search?: string
  state?: ScheduleOverviewState
  page?: number
  perPage?: number
}

export type ScheduleOverviewResponse = StatusResponse & {
  data: { employees: ScheduleOverviewRow[]; meta: ScheduleOverviewMeta }
}

export type ScheduleHistoryRow = {
  id: number
  kind: ScheduleKind | 'baseline'
  shift_id: number | null
  shift_name: string | null
  week: ShiftDay[]
  valid_from: string | null
  valid_to: string | null
  source: string | null
  set_by_name: string | null
  note: string | null
}

export type DriftChoice = 'use_shift' | 'keep_hours'

export type DepartmentDefault = {
  department_id: number
  department_name: string
  employee_count: number
  shift_id: number | null
  shift_name: string | null
}

export type ScheduleSettings = {
  compliance_pack: CompliancePack
  grace_enabled: boolean
  /** 'YYYY-MM'. The server refuses a month that is not after this one. */
  grace_from: string | null
}

/** The current-schedule answer the Directory and My Office Hours carry (RosterWriter::current). */
export type ScheduleSummaryData = {
  kind: ScheduleKind
  shift_id?: number | null
  shift_name?: string | null
  color?: string | null
  category?: ShiftCategory | null
  week?: ShiftDay[]
  drift?: boolean
  drift_detail?: { shift_week: ShiftDay[]; own_week: ShiftDay[] } | null
  source?: string | null
  since?: string | null
}

function overviewParams(context: LaravelContext, query: ScheduleOverviewQuery) {
  return {
    ...withLaravelParams(context),
    ...(query.departmentId && query.departmentId !== 'all' ? { department_id: query.departmentId } : {}),
    ...(query.shiftId && query.shiftId !== 'all' ? { shift_id: query.shiftId } : {}),
    ...(query.search ? { search: query.search } : {}),
    ...(query.state && query.state !== 'all' ? { state: query.state } : {}),
    ...(query.page ? { page: String(query.page) } : {}),
    ...(query.perPage ? { per_page: String(query.perPage) } : {}),
  }
}

export const scheduleService = {
  overview: (context: LaravelContext, query: ScheduleOverviewQuery = {}) =>
    apiClient.get<ScheduleOverviewResponse>('/attendance/admin/schedule-overview', overviewParams(context, query)),

  /**
   * Every person's id for a filter, page by page, for "the whole department".
   *
   * Capped at the server's own limit on one assign (2,000). `truncated` says so rather than letting a
   * big department be half-applied without anyone knowing.
   */
  async allIds(
    context: LaravelContext,
    query: ScheduleOverviewQuery,
    cap = 2000,
  ): Promise<{ ids: number[]; names: Record<number, string>; total: number; truncated: boolean }> {
    const ids: number[] = []
    const names: Record<number, string> = {}
    let page = 1
    let total = 0

    for (;;) {
      const response = await scheduleService.overview(context, { ...query, page, perPage: 200 })
      const rows = response.data?.employees ?? []
      const meta = response.data?.meta
      total = meta?.total ?? rows.length
      for (const row of rows) {
        if (ids.length >= cap) break
        ids.push(row.user_id)
        names[row.user_id] = row.name
      }
      if (ids.length >= cap || rows.length === 0 || page >= (meta?.total_pages ?? 1)) break
      page += 1
    }

    return { ids, names, total, truncated: total > ids.length }
  },

  history: (context: LaravelContext, userId: number) =>
    apiClient.get<StatusResponse & { data: ScheduleHistoryRow[] }>('/attendance/admin/schedule-history', {
      ...withLaravelParams(context),
      user_id: String(userId),
    }),

  /** Settle a drifted person: take the shift's hours, or keep their own as custom hours. */
  resolveDrift: (context: LaravelContext, userId: number, choice: DriftChoice) =>
    ensureSuccess(
      apiClient.post<StatusResponse>('/attendance/admin/schedule-drift/resolve', {
        ...withLaravelParams(context),
        user_id: userId,
        choice,
      }),
    ),

  departmentDefaults: (context: LaravelContext) =>
    apiClient.get<StatusResponse & { data: DepartmentDefault[] }>(
      '/attendance/admin/department-defaults',
      withLaravelParams(context),
    ),

  /** Saving a default rewrites nobody: a new hire uses it, and "apply to people" is the assign dialog's job. */
  saveDepartmentDefault: (context: LaravelContext, departmentId: number, shiftId: number | null) =>
    ensureSuccess(
      apiClient.put<StatusResponse>('/attendance/admin/department-defaults', {
        ...withLaravelParams(context),
        department_id: departmentId,
        shift_id: shiftId,
      }),
    ),

  settings: (context: LaravelContext) =>
    apiClient.get<StatusResponse & { data: ScheduleSettings }>(
      '/attendance/admin/schedule-settings',
      withLaravelParams(context),
    ),

  saveSettings: (context: LaravelContext, settings: ScheduleSettings) =>
    ensureSuccess(
      apiClient.put<StatusResponse & { data?: ScheduleSettings }>('/attendance/admin/schedule-settings', {
        ...withLaravelParams(context),
        compliance_pack: settings.compliance_pack,
        grace_enabled: settings.grace_enabled,
        grace_from: settings.grace_from,
      }),
    ),
}
