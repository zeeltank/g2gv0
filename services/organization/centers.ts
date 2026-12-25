import { apiClient } from '@/services/core'
import type { CustomFieldsPayload } from '@/lib/fields/types'
import type { LaravelContext } from '@/lib/laravel-context'

/**
 * Centers' API client. Talks to /api/org-locations (HRMS\OrgLocationController).
 *
 * A center is a place INSIDE one institute (Adajan, Pal...): not a tenant, so it has no login or rights of its own. Reads need a token; writes are
 * HR/admin only on the server. Mutations throw on a Laravel-level failure (status 0) so a refused save cannot look saved. The server's own sentence
 * ("A center named Adajan already exists.", "This center still has 3 departments and 12 employees...") arrives as the Error message.
 */

export type Center = {
  id: number
  name: string
  code: string | null
  address: string | null
  city: string | null
  state: string | null
  pincode: string | null
  phone: string | null
  email: string | null
  /** The center manager: an employee of the same institute. */
  head_user_id: number | null
  head_name: string | null
  /** 1 active, 0 inactive (hidden from pickers; links stay). */
  status: number
  sort_order: number
  /** Only on the list. */
  departments_count?: number
  employees_count?: number
}

export type CenterInput = {
  name: string
  code?: string | null
  address?: string | null
  city?: string | null
  state?: string | null
  pincode?: string | null
  phone?: string | null
  email?: string | null
  head_user_id?: number | null
  status: 0 | 1
  sort_order?: number
  custom_fields?: CustomFieldsPayload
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

export const centerService = {
  /** Every center of the institute, active and inactive, with department and people counts. */
  list: (context: LaravelContext) =>
    apiClient.get<{ status: number; data: Center[] }>('/org-locations', { ...baseParams(context), status: 'all' }),

  /** The ACTIVE centers only: what a picker or a filter offers (same route, `status=1`; the server orders them like every other center list). */
  listActive: (context: LaravelContext) =>
    apiClient.get<{ status: number; data: Center[] }>('/org-locations', { ...baseParams(context), status: '1' }),

  create: (context: LaravelContext, payload: CenterInput) =>
    ensureSuccess(
      apiClient.post<StatusResponse & { data: Center }>('/org-locations', payload, { params: baseParams(context) }),
    ),

  update: (context: LaravelContext, id: number, payload: CenterInput) =>
    ensureSuccess(
      apiClient.put<StatusResponse & { data: Center }>(`/org-locations/${id}`, payload, { params: baseParams(context) }),
    ),

  /** Refused with the reason when departments or employees still point at the center. */
  remove: (context: LaravelContext, id: number) =>
    ensureSuccess(apiClient.delete<StatusResponse>(`/org-locations/${id}`, baseParams(context))),
}
