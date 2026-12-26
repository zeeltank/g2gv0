/**
 * The OUTSIDE GUEST INTERVIEWER's client (Talent interviewer programme, wave 3, 26 Dec 2026, slice S5). A sibling of lib/careers-api.ts and, like it, deliberately separate from services/talent/*.
 *
 * An outside interviewer has no account of ours. They hold a link, an Interview ID and a passcode, and this file is the whole of what the public page `/interview` says to the server:
 *
 *   POST /interview-guest/open               {access_id, passcode}  ->  the brief and a session
 *   POST /interview-guest/brief              {session}              ->  the brief again
 *   POST /interview-guest/resume-link        {session}              ->  a short-lived signed address of the resume
 *   POST /interview-guest/scorecard          {session, ...}         ->  save a draft (or amend inside the window)
 *   POST /interview-guest/scorecard/submit   {session, ...}         ->  submit it
 *   POST /interview-guest/attendance         {session, attended}    ->  "I did not attend" / "I did attend"
 *
 * THE RULES THIS FILE KEEPS
 *   - POST only, JSON in the body. The session travels in the BODY (field `session`), never in the address, never in a header, never in a cookie: nothing here sets `Authorization`, and `credentials`
 *     is `omit`, so a signed-in employee's own session in the same browser is neither sent nor used.
 *   - The session is held in memory and, for the life of the TAB, in sessionStorage (so a reload does not ask for the passcode again). NEVER localStorage: it would outlive the tab, and on a shared
 *     computer the next person would find it.
 *   - ONE sentence for every way the door stays shut (HTTP 403): GUEST_REFUSED_SENTENCE. The server says nothing more and neither does this client, so nothing here can tell a wrong ID from a wrong
 *     passcode from an access that has ended.
 *   - A limit (429) says how long to wait. A rule of the scorecard (409 / 422) is the server's own plain sentence. A dropped connection says so.
 *   - No third-party script, no analytics, no font from elsewhere. `referrerPolicy: no-referrer` on every call.
 */

import { resolveApiBaseUrl } from '@/lib/api-config'
import { normaliseAnswer, normaliseBrief, scorecardBody } from '@/services/talent/me'
import type { InterviewResumeLink, InterviewTransport, MyInterviewBrief, ScorecardAnswer, ScorecardInput } from '@/types/my-interviews'

/** The one thing a guest is ever told when the door does not open: the server's own words. */
export const GUEST_REFUSED_SENTENCE = 'These details did not work, or the access has ended. Ask the hiring team for new ones.'

export const GUEST_OFFLINE_SENTENCE = 'The server could not be reached. Check your connection and try again.'

export const GUEST_FAULT_SENTENCE = 'Something went wrong. Please try again in a moment.'

/** Where the tab keeps the session (sessionStorage only). */
export const GUEST_SESSION_KEY = 'gtg-interview-guest-session'

/**
 * What went wrong, in a word the screen can act on:
 *   refused  the door is shut (wrong, unknown, ended, switched off, locked, or the session ended): ask for the details again
 *   wait     too many tries: `waitMinutes` says how long
 *   rule     the scorecard's own rule (nothing rated, no comment yet, the form is locked ...): the sentence tells the person what to fix
 *   network  no connection
 *   fault    anything else
 */
export type GuestFailureKind = 'refused' | 'wait' | 'rule' | 'network' | 'fault'

export class GuestDoorError extends Error {
  constructor(
    message: string,
    readonly kind: GuestFailureKind,
    readonly status: number,
    readonly waitMinutes?: number,
    readonly code?: string,
  ) {
    super(message)
    this.name = 'GuestDoorError'
  }
}

/** What the page shows around the brief. */
export interface GuestPage {
  organisation: string | null
  guest: { name: string; access_ends_at: string | null }
  brief: MyInterviewBrief
}

/** What `open` answers: the page, and the session every later call carries. */
export interface GuestOpened extends GuestPage {
  session: string
  session_expires_at: string | null
}

type Loose = Record<string, unknown>

const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)

/** "Please try again in N minutes." from the server's own words or, failing that, from Retry-After. */
function waitFrom(body: unknown, retryAfter: string | null): { message: string; minutes: number } {
  const seconds = Number.parseInt(retryAfter ?? '', 10)
  const fromHeader = Number.isFinite(seconds) && seconds > 0 ? Math.max(1, Math.ceil(seconds / 60)) : null
  const given = isObject(body) ? text(body.message) : null
  const fromWords = given ? /in (\d+) minute/.exec(given) : null
  const minutes = fromHeader ?? (fromWords ? Number.parseInt(fromWords[1], 10) : 1)

  return { message: `You have tried this too many times. Please try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`, minutes }
}

async function post(path: string, body: Record<string, unknown>): Promise<Loose> {
  let response: Response

  try {
    response = await fetch(`${resolveApiBaseUrl()}/interview-guest/${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  } catch {
    throw new GuestDoorError(GUEST_OFFLINE_SENTENCE, 'network', 0)
  }

  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (response.ok) {
    if (!isObject(payload) || payload.status === false) throw new GuestDoorError(GUEST_FAULT_SENTENCE, 'fault', response.status)
    return payload
  }

  if (response.status === 403) throw new GuestDoorError(GUEST_REFUSED_SENTENCE, 'refused', 403)

  if (response.status === 429) {
    const wait = waitFrom(payload, response.headers.get('Retry-After'))
    throw new GuestDoorError(wait.message, 'wait', 429, wait.minutes)
  }

  const own = isObject(payload) ? text(payload.message) : null
  const code = isObject(payload) ? (text(payload.code) ?? undefined) : undefined

  if ((response.status === 409 || response.status === 422 || response.status === 404) && own) throw new GuestDoorError(own, 'rule', response.status, undefined, code)

  throw new GuestDoorError(GUEST_FAULT_SENTENCE, 'fault', response.status)
}

function pageOf(data: unknown): GuestPage {
  if (!isObject(data)) throw new GuestDoorError(GUEST_FAULT_SENTENCE, 'fault', 200)
  const guest: Loose = isObject(data.guest) ? data.guest : {}
  const brief = normaliseBrief(data.brief, 0)

  return {
    organisation: text(data.organisation),
    guest: { name: text(guest.name) ?? 'Guest interviewer', access_ends_at: text(guest.access_ends_at) },
    brief,
  }
}

export const interviewGuestApi = {
  /** The ID and the passcode, as typed (the server forgives case, spaces and hyphens). */
  async open(accessId: string, passcode: string): Promise<GuestOpened> {
    const payload = await post('open', { access_id: accessId, passcode })
    const data = isObject(payload.data) ? payload.data : {}
    const session = text(data.session)
    if (!session) throw new GuestDoorError(GUEST_FAULT_SENTENCE, 'fault', 200)

    return { ...pageOf(data), session, session_expires_at: text(data.session_expires_at) }
  },

  async brief(session: string): Promise<GuestPage> {
    return pageOf((await post('brief', { session })).data)
  },

  /** A signed address that works for a few minutes; asked for only when the person presses the button, never kept. */
  async resumeLink(session: string): Promise<InterviewResumeLink> {
    const data = (await post('resume-link', { session })).data
    const url = isObject(data) ? text(data.url) : null
    // only a web address is ever opened
    if (!url || !/^https?:\/\//i.test(url)) throw new GuestDoorError('The resume could not be opened. Ask the hiring team for it.', 'rule', 200)

    return { url, expires_at: isObject(data) ? (text(data.expires_at) ?? '') : '' }
  },

  /** The shared scorecard form's transport, through the guest's own door. `onEnded` is told when the session no longer works (the page then asks for the details again). */
  transport(session: string, onEnded?: () => void): InterviewTransport {
    const through = async (path: string, body: Record<string, unknown>): Promise<ScorecardAnswer> => {
      try {
        return normaliseAnswer((await post(path, { session, ...body })) as never)
      } catch (error) {
        if (error instanceof GuestDoorError && error.kind === 'refused') onEnded?.()
        throw error
      }
    }

    return {
      save: (input: ScorecardInput) => through('scorecard', scorecardBody(input)),
      submit: (input: ScorecardInput) => through('scorecard/submit', scorecardBody(input)),
      attendance: (attended: boolean) => through('attendance', { attended }),
    }
  },
}

/**
 * Where the tab keeps the session: sessionStorage, and memory when the browser will not give it (a private window, blocked storage). NEVER localStorage. Every access is guarded: a browser that
 * refuses storage makes the page ask for the details again after a reload, never fail.
 */
export const guestSessionStore = (() => {
  let memory: string | null = null

  return {
    read(): string | null {
      try {
        const storage = globalThis.sessionStorage

        // a tab that CAN keep it is asked and nobody else: what was held in memory is only for a browser that refuses storage
        if (storage) return storage.getItem(GUEST_SESSION_KEY)
      } catch {
        /* storage refused: memory */
      }

      return memory
    },
    write(session: string): void {
      memory = session
      try {
        globalThis.sessionStorage?.setItem(GUEST_SESSION_KEY, session)
      } catch {
        /* memory only */
      }
    },
    clear(): void {
      memory = null
      try {
        globalThis.sessionStorage?.removeItem(GUEST_SESSION_KEY)
      } catch {
        /* nothing to clear */
      }
    },
  }
})()
