/**
 * The HR side of the OUTSIDE-GUEST DOOR (Talent interviewer programme, wave 3, 26 Dec 2026, slice S5): add a guest to an interview, read their access details, make new ones, switch them off
 * and send them again.
 *
 *   POST /interview-schedules/{id}/guests                            admin, HR, recruiter   {name, email, send_email?}   -> the guest and `email_sent` with its reason. NEVER the passcode.
 *   POST /interview-schedules/{id}/participants/{pid}/access         admin, HR ONLY         -> the Interview ID, the passcode, the end, the state, when it was last opened
 *   POST /interview-schedules/{id}/participants/{pid}/regenerate     admin, HR ONLY         -> new details (the old passcode and every session stop working at once)
 *   POST /interview-schedules/{id}/participants/{pid}/revoke         admin, HR ONLY         -> the access is switched off
 *   POST /interview-schedules/{id}/participants/{pid}/resend         admin, HR, recruiter   -> `{sent, reason}`: e-mails the details through the one place a guest's mail is built
 *
 * No subject is sent: the organisation and the person come from the bearer token apiClient adds. The screen asks for the three that touch the passcode ONLY for an administrator or HR (the call is
 * not even made for a recruiter: `canSeeGuestDetails`), and the server refuses a recruiter with 403 besides.
 *
 * Every answer is read key by key; a server that is older (no such route, or the guest columns not applied: 404 / 409) is an ApiError the dialogs turn into one plain sentence.
 */

import { apiClient } from '@/services/core'
import type { Role } from '@/types/role'
import { isHrAdmin } from '@/types/role'

export type GuestAccessState = 'active' | 'locked' | 'expired' | 'revoked'

const STATES: readonly GuestAccessState[] = ['active', 'locked', 'expired', 'revoked']

/** One guest as a chip needs them: nothing secret. */
export interface GuestParticipant {
  id: number
  name: string
  access_state: GuestAccessState
  opened: boolean
}

/** What "Access details" shows. */
export interface GuestAccessDetails {
  participant_id: number
  name: string
  email: string
  access_id: string | null
  passcode: string | null
  expires_at: string | null
  state: GuestAccessState
  last_opened_at: string | null
  locked_until: string | null
  emailed_at: string | null
}

export interface AddGuestAnswer {
  message: string
  participant: GuestParticipant
  email_sent: boolean
  email_reason: string | null
}

export interface ResendAnswer {
  message: string
  sent: boolean
  reason: string | null
}

export interface AccessAnswer {
  message: string
  access: GuestAccessDetails
}

type Loose = Record<string, unknown>

const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)
const whole = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : null)
const stateOf = (value: unknown): GuestAccessState => STATES.find((state) => state === value) ?? 'expired'

/** Only an administrator or HR may read the passcode, make new details or switch the access off. A recruiter may add a guest and send the e-mail, nothing more. */
export function canSeeGuestDetails(role: Role | null | undefined): boolean {
  return isHrAdmin(role)
}

function guestOf(raw: unknown): GuestParticipant {
  const given: Loose = isObject(raw) ? raw : {}
  const id = whole(given.id)
  if (id === null) throw new Error('The guest could not be read.')

  return { id, name: text(given.name) ?? 'A guest', access_state: stateOf(given.access_state), opened: given.opened === true }
}

function accessOf(raw: unknown): GuestAccessDetails {
  const given: Loose = isObject(raw) ? raw : {}
  const id = whole(given.participant_id)
  if (id === null) throw new Error('The access details could not be read.')

  return {
    participant_id: id,
    name: text(given.name) ?? 'A guest',
    email: text(given.email) ?? '',
    access_id: text(given.access_id),
    passcode: text(given.passcode),
    expires_at: text(given.expires_at),
    state: stateOf(given.state),
    last_opened_at: text(given.last_opened_at),
    locked_until: text(given.locked_until),
    emailed_at: text(given.emailed_at),
  }
}

function dataOf(response: unknown): Loose {
  if (!isObject(response) || response.status === false || response.status === 0) throw new Error(isObject(response) ? (text(response.message) ?? 'The server did not accept that request.') : 'The server did not accept that request.')
  return isObject(response.data) ? response.data : {}
}

const messageOf = (response: unknown, fallback: string): string => (isObject(response) ? (text(response.message) ?? fallback) : fallback)

const base = (interviewId: number) => `/interview-schedules/${interviewId}`

export const interviewGuestsService = {
  /** Add a guest. `sendEmail` false adds them without the e-mail (the details are then copied from Access details). */
  async addGuest(interviewId: number, input: { name: string; email: string; sendEmail?: boolean }): Promise<AddGuestAnswer> {
    const response = await apiClient.post<unknown>(`${base(interviewId)}/guests`, { name: input.name, email: input.email, ...(input.sendEmail === false ? { send_email: false } : {}) })
    const data = dataOf(response)

    return {
      message: messageOf(response, 'Guest added.'),
      participant: guestOf(data.participant),
      email_sent: data.email_sent === true,
      email_reason: text(data.email_reason),
    }
  },

  /** Read the details. Every call is a typed line in the audit log (who looked, when). */
  async access(interviewId: number, participantId: number): Promise<AccessAnswer> {
    const response = await apiClient.post<unknown>(`${base(interviewId)}/participants/${participantId}/access`, {})

    return { message: messageOf(response, ''), access: accessOf(dataOf(response).access) }
  },

  async regenerate(interviewId: number, participantId: number): Promise<AccessAnswer> {
    const response = await apiClient.post<unknown>(`${base(interviewId)}/participants/${participantId}/regenerate`, {})

    return { message: messageOf(response, 'New details made.'), access: accessOf(dataOf(response).access) }
  },

  async revoke(interviewId: number, participantId: number): Promise<AccessAnswer> {
    const response = await apiClient.post<unknown>(`${base(interviewId)}/participants/${participantId}/revoke`, {})

    return { message: messageOf(response, 'Switched off.'), access: accessOf(dataOf(response).access) }
  },

  async resend(interviewId: number, participantId: number): Promise<ResendAnswer> {
    const response = await apiClient.post<unknown>(`${base(interviewId)}/participants/${participantId}/resend`, {})
    const data = dataOf(response)

    return { message: messageOf(response, ''), sent: data.sent === true, reason: text(data.reason) }
  },
}
