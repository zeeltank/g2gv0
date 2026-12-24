/**
 * Leave encashment service
 *
 * Backed by the Laravel `/api/leave/encashments` endpoints (App\Http\Controllers\Api\Leave\LeaveEncashmentApiController): the same token, context and permission model as
 * `/api/leave/requests`, so every call carries the standard Laravel context through `withLaravelParams`, like `services/hrms/leave.ts`.
 *
 * Each function returns the server's answer as it came (a refusal is thrown as an `ApiError` carrying the server's sentence and its per-box sentences). `status: 0` inside a
 * 200 is treated as a refusal too, so a page cannot take "not done" for "done". Reading the answer into the page's shapes is `lib/leave-encashment/read.ts`.
 */

import { ApiError, apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'
import type { EncashmentRequestInput } from '@/types/leave-encashment'

/** Every `/api/leave/encashments` endpoint replies with this envelope. */
export interface EncashmentEnvelope {
  status: number
  message?: string
  data?: unknown
  errors?: Record<string, string[]>
}

export interface EncashmentListFilters {
  status?: string
  page?: number
  perPage?: number
}

/** A 200 that says `status: 0` is a refusal: it is thrown, with the sentence the server wrote. */
function ensureDone<T extends EncashmentEnvelope>(body: T): T {
  if (body && body.status === 0) throw new ApiError(body.message ?? '', 422, body.errors)

  return body
}

export const leaveEncashmentService = {
  /** What the calling person can cash in, with the numbers for the money line, or why nothing can be. */
  getOptions: async (context: LaravelContext) =>
    ensureDone(await apiClient.get<EncashmentEnvelope>('/leave/encashments/options', withLaravelParams(context))),

  /** Own requests, and for an approver those of the people in their leave scope. */
  getRequests: async (context: LaravelContext, filters: EncashmentListFilters = {}) =>
    ensureDone(
      await apiClient.get<EncashmentEnvelope>(
        '/leave/encashments',
        withLaravelParams(context, {
          ...(filters.status ? { status: filters.status } : {}),
          page: String(filters.page ?? 1),
          per_page: String(filters.perPage ?? 100),
        }),
      ),
    ),

  /** Asks to cash in days. */
  requestCashIn: async (context: LaravelContext, input: EncashmentRequestInput) =>
    ensureDone(
      await apiClient.post<EncashmentEnvelope>('/leave/encashments', {
        ...withLaravelParams(context),
        leave_type_id: input.leave_type_id,
        days: input.days,
        ...(input.reason ? { reason: input.reason } : {}),
      }),
    ),

  /** Approves or rejects a request. The server refuses an approval it cannot pay, and says why. */
  decide: async (context: LaravelContext, id: number | string, status: 'approved' | 'rejected', comment?: string) =>
    ensureDone(
      await apiClient.post<EncashmentEnvelope>(`/leave/encashments/${id}/decision`, {
        ...withLaravelParams(context),
        status,
        ...(comment ? { comment } : {}),
      }),
    ),

  /** Takes back the person's own request, while it is waiting. */
  cancel: async (context: LaravelContext, id: number | string) =>
    ensureDone(await apiClient.post<EncashmentEnvelope>(`/leave/encashments/${id}/cancel`, { ...withLaravelParams(context) })),
}
