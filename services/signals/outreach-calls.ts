import { apiClient } from '@/services/core'

/**
 * The 15-minute calls people booked from the Outreach e-mail (hp_erp `/api/signals/outreach/calls`). Two calls only: the calls of a period with the office hours that shaped them, and
 * the cancellation of one call. Both answer in the Outreach API's own envelope, like every other call in services/signals/outreach.ts: `{ status: 1, data }` on success, and on a
 * refusal a non-2xx answer whose `message` the shared client turns into an ApiError (so the screen shows the server's own sentence).
 */

/** `booked` is a call that will happen; `cancelled` was cancelled by the person or by the team. */
export type CallStatus = 'booked' | 'cancelled'

export interface CallContact {
  id: number | null
  name: string | null
  email: string | null
  phone: string | null
  company: string | null
}

export interface OutreachCall {
  id: number
  status: CallStatus
  /** ISO-8601 with the organisation's offset: `2027-01-05T10:15:00+05:30`. */
  starts_at: string
  ends_at: string
  minutes: number
  /** What the person wrote in the note box when they booked. */
  note: string | null
  contact: CallContact
  /** `sent` when the confirmation e-mail went out; anything else means it did not (and `confirmation_note` says why). */
  confirmation: string | null
  confirmation_note: string | null
  created_at: string | null
  cancelled_at: string | null
  cancelled_by: string | number | null
}

/** One group of weekdays with the same hours. `days_of_week` is FullCalendar's: 0 is Sunday, 6 is Saturday. */
export interface OfficeHoursGroup {
  days_of_week: number[]
  /** `HH:mm` */
  start_time: string
  end_time: string
}

export interface CallsOffice {
  /** "Monday to Saturday, 10:00 to 19:00" */
  summary: string
  /** `hr` = read from the HR setup; `default` = HR has none, so Monday to Friday 09:00 to 18:00 is used. */
  source: 'hr' | 'default'
  /** The organisation's time zone, for example `Asia/Kolkata`. Every time in the answer is in it. */
  timezone: string
  business_hours: OfficeHoursGroup[]
}

export interface CallsData {
  calls: OutreachCall[]
  office: CallsOffice
  minutes: number
  /** The first date a person can book (tomorrow, in the organisation's time zone). */
  earliest_date: string
}

/** The period asked for: `YYYY-MM-DD`, both ends inclusive, in the organisation's time zone. */
export interface CallsQuery {
  from: string
  to: string
}

export interface CallsResponse {
  status: number
  data: CallsData
  message?: string
}

export interface CancelCallResponse {
  status: number
  data: { call: OutreachCall }
  message?: string
}

/** What the Calls view needs from the server. The component takes this shape, so a test can hand it a fake. */
export interface OutreachCallsApi {
  calls(query: CallsQuery): Promise<CallsResponse>
  /** Cancels one call. The person gets a short e-mail with a new link. `reason` is optional (at most 200 characters). */
  cancelCall(id: number, reason?: string): Promise<CancelCallResponse>
}

export const CALL_REASON_MAX = 200

const BASE = '/signals/outreach/calls'
const id = (value: number) => encodeURIComponent(String(value))

/** The body of a cancellation: the reason only when there is one, trimmed and cut to the length the server accepts. */
export function cancelBody(reason: string | undefined): { reason?: string } {
  const text = (reason ?? '').trim().slice(0, CALL_REASON_MAX)
  return text ? { reason: text } : {}
}

/** The Outreach calls API. The organisation and the user come from the bearer token the shared client sends, never from a parameter. */
export const outreachCallsService: OutreachCallsApi = {
  calls: (query) => apiClient.get(BASE, { from: query.from, to: query.to }),
  cancelCall: (callId, reason) => apiClient.post(`${BASE}/${id(callId)}/cancel`, cancelBody(reason)),
}
