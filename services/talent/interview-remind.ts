/**
 * HR's "Remind" (Talent interviewer programme, wave 3, 26 Dec 2026, slice S6): ask ONE person who still owes an interview scorecard for it, now.
 *
 *   POST /interview-schedules/{id}/participants/{pid}/remind     admin, HR, recruiter
 *
 * An employee gets an in-app notice; an outside guest gets a reminder e-mail with their details (only while e-mail is on for the organisation). The server refuses a second reminder to the same person
 * inside six hours (429) and a person who owes nothing (422), and always says in plain words what happened, so this file only reads the answer key by key:
 *
 *   200  { status: true,  message: "Reminder sent.",                 data: { sent: true,  reason: null,        code: "sent",     channel: "app" | "email" } }
 *   200  { status: true,  message: "E-mail is off for this ... ",    data: { sent: false, reason: "...",       code: "mail_off", channel: "email" } }
 *   429  { status: false, message: "A reminder was sent less than 6 hours ago.", ... }       (an ApiError: the screen shows its sentence)
 *
 * No subject is sent and nothing but the two numbers is in the address: the organisation and the person come from the bearer token apiClient adds. A server that is older (no such route: 404) is an
 * ApiError the button turns into one plain sentence, never a blank page.
 */

import { apiClient } from '@/services/core'

export type RemindChannel = 'app' | 'email' | null

export interface RemindAnswer {
  /** A notice was written, or a mail was accepted, just now. */
  sent: boolean
  /** The plain sentence for HR: the server's own message. */
  message: string
  /** Why it was not sent, when it was not. */
  reason: string | null
  code: string
  channel: RemindChannel
}

/** What HR is told when the e-mail is off, if the server did not say it itself. */
export const REMIND_MAIL_OFF = 'E-mail is off for this organisation, so the reminder was not sent. Copy the details instead.'

/** What HR is told when nothing at all came back that can be read. */
export const REMIND_UNREADABLE = 'The reminder could not be sent. Try again in a few minutes.'

type Loose = Record<string, unknown>

const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)

export const interviewRemindService = {
  async remind(interviewId: number, participantId: number): Promise<RemindAnswer> {
    const response = await apiClient.post<unknown>(`/interview-schedules/${interviewId}/participants/${participantId}/remind`, {})
    const given: Loose = isObject(response) ? response : {}
    const data: Loose = isObject(given.data) ? given.data : {}
    const sent = data.sent === true
    const code = text(data.code) ?? (sent ? 'sent' : 'not_sent')
    const reason = text(data.reason)
    const channel: RemindChannel = data.channel === 'app' || data.channel === 'email' ? data.channel : null

    // the sentence: the server's, else a plain one that fits what happened
    const message = sent ? (text(given.message) ?? 'Reminder sent.') : (reason ?? text(given.message) ?? (code === 'mail_off' ? REMIND_MAIL_OFF : REMIND_UNREADABLE))

    return { sent, message, reason: sent ? null : (reason ?? message), code, channel }
  },
}
