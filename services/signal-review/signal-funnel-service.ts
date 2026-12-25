import { apiClient } from '@/services/core'
import type { SignalConvertResponse } from './signal-types'

/** What "Convert to opportunity" sends (hp_erp S20): the same choices as the Convert Lead pop-up, with the person optional. Every field is optional. */
export interface SignalConvertBody {
  /** `false` makes the opportunity with NO organization: the customer's Organization is made when it is won (27 Nov 2026). Left out, the server makes one as it always did. */
  createOrganization?: boolean
  organizationName?: string
  industry?: string
  existingOrganizationId?: number
  existingContactId?: number
  /** The person found at the company that `person` was filled from: the server keeps their opt-out. */
  signalContactId?: number
  person?: { firstName?: string; lastName?: string; email?: string; phone?: string; title?: string }
  makePrimary?: boolean
  contactRole?: string
  opportunity?: { name?: string; amount?: number; currency?: string; closeDate?: string; stage?: string }
  assignedTo?: number
}

/** A person found at the signal's company. */
export interface SignalCompanyPerson { id: number; full_name: string | null; designation: string | null; email: string | null; phone: string | null }

/** The signal action that belongs to the funnel after the signal itself. Components take this shape, so a test can hand them a fake. */
export interface SignalFunnelApi {
  convertToOpportunity(id: number, body: SignalConvertBody): Promise<SignalConvertResponse>
  convertPeople?(id: number): Promise<{ status: number; data: SignalCompanyPerson[] }>
}

const base = (id: number) => `/signals/opportunities/${encodeURIComponent(String(id))}`

/**
 * `convertToOpportunity` makes the organization, the optional person and the opportunity in one step; idempotent per signal. A refusal arrives as an ApiError
 * (403 a right is missing, 404 not found, 422 something to correct, 503 the server's database is not updated yet).
 */
export const signalFunnelService: SignalFunnelApi = {
  convertPeople(id) {
    return apiClient.get(`${base(id)}/convert-people`)
  },
  convertToOpportunity(id, body) {
    return apiClient.post(`${base(id)}/convert-to-opportunity`, body)
  },
}
