/**
 * SMALL, PURE HELPERS THE RECRUITMENT SCREENS SHARE.
 *
 * They are separate from the components so they can be asserted against directly
 * (lib/talent-recruitment-contract.test.ts) - the behaviour worth protecting is
 * invisible in a screenshot: a numeric user id must never reach the screen as a
 * "name", and a date must not move a day because of the time zone.
 */

/** The em dash is this screen's own convention for "not known". */
export const UNKNOWN = '—'

/** Names of people, keyed by their user id as a string. */
export type PeopleById = Record<string, string>

interface NamedPerson {
  id: number | string
  name?: string | null
  first_name?: string | null
  last_name?: string | null
}

/** "First Last", whichever way the endpoint sent it. Empty when it sent neither. */
export function personDisplayName(person: Omit<NamedPerson, 'id'>): string {
  const composed = person.name?.trim()
  if (composed) return composed
  return [person.first_name, person.last_name].filter(Boolean).join(' ').trim()
}

/**
 * One lookup from every list of people the screen already loads. Later lists do
 * not overwrite an earlier name, so the order is the order of trust.
 */
export function buildPeopleById(...lists: Array<ReadonlyArray<NamedPerson> | null | undefined>): PeopleById {
  const people: PeopleById = {}
  for (const list of lists) {
    for (const person of list ?? []) {
      const key = String(person.id)
      if (people[key]) continue
      const name = personDisplayName(person)
      if (name) people[key] = name
    }
  }
  return people
}

/**
 * The NAME of a person, never their id.
 *
 * `reportmanager`, `created_by` and the interviewer list are all user ids. An id
 * that cannot be resolved is shown as an em dash: "Created by 1318" tells nobody
 * anything and looks like a name that failed to load. A non-numeric string is
 * already a name (older offers stored the manager's name) and is kept.
 */
export function resolvePerson(id: unknown, people: PeopleById): string {
  if (id == null) return UNKNOWN
  const raw = String(id).trim()
  if (!raw || raw === '0') return UNKNOWN
  if (people[raw]) return people[raw]
  return /^\d+$/.test(raw) ? UNKNOWN : raw
}

/** Interviewer ids as the API may send them: an array, a JSON array string, or a comma list. */
export function parseIdList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean)
  if (typeof value !== 'string' || !value.trim()) return []
  try {
    const parsed = JSON.parse(value) as unknown
    if (Array.isArray(parsed)) return parsed.map((item) => String(item).trim()).filter(Boolean)
  } catch {
    // Not JSON: the backend also writes comma-separated lists.
  }
  return value.split(',').map((item) => item.trim()).filter(Boolean)
}

/** "2026-12-24" in the viewer's own calendar - not shifted a day by the UTC conversion that toISOString() applies. */
export function toDateKey(value?: Date | string | null): string {
  if (!value) return ''
  if (typeof value === 'string') return value.slice(0, 10)
  if (Number.isNaN(value.getTime())) return ''
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${value.getFullYear()}-${month}-${day}`
}

/** Keeps digits only, for a field that holds an amount in whole rupees. */
export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '')
}

/**
 * A salary the offer form may be seeded with, from the candidate's stated
 * expectation. Old applications hold free text ("₹80,000 - ₹100,000"): only a
 * single plain number is usable; a range or a sentence is NOT guessed at, because
 * a guessed salary on an offer letter is worse than an empty box.
 */
export function seedSalary(expected: string | null | undefined): string {
  const text = (expected ?? '').trim()
  if (!text || text === UNKNOWN) return ''
  const compact = text.replace(/[\s,₹]/g, '')
  return /^\d+(\.\d+)?$/.test(compact) ? compact.split('.')[0] : ''
}

/** Whole-rupee amounts for display: 80000 -> "80,000" (Indian grouping); anything that is not a plain number is left as it was. */
export function formatAmount(value: string | number | null | undefined): string {
  if (value == null || value === '') return UNKNOWN
  const number = Number(value)
  return Number.isFinite(number) ? new Intl.NumberFormat('en-IN').format(number) : String(value)
}

/** "24 Dec 2026" from a stored date or datetime; the em dash when there is none. A bare YYYY-MM-DD is read in the viewer's own calendar, so it does not slip a day. */
export function formatDay(value?: string | null): string {
  if (!value) return UNKNOWN
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  const date = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(value)
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(date)
}

/** Where the automatic screening of a saved application stands: still running, done, or not run (it failed, or there was nothing to screen it against). */
export type ScreeningState = 'running' | 'ran' | 'failed'

/**
 * What a saved application tells the person. The application IS saved whatever the screening does, so the first word is "Saved"; a screening that did not run is
 * said in plain words instead of being left in the browser console, where nobody who works here would ever see it.
 */
export function applicationNotice(saved: string, screening: ScreeningState): string {
  if (screening === 'failed') return 'Saved. The automatic screening did not run.'
  if (screening === 'running') return `${saved} The application is being screened automatically.`
  return saved
}

/**
 * Where "Start onboarding" goes for an accepted offer: the Onboarding screen with the offer in the address, or null when this profile cannot open Onboarding.
 *
 * `resolveAccessLink` answers '/dashboard' for a menu row the profile does not have (use-sidebar-navigation.ts), so an HR profile without the Onboarding row would
 * otherwise be sent to the dashboard with an offer id nobody reads. The item is left out instead of leading nowhere.
 */
export function startOnboardingHref(onboardingPath: string | null | undefined, offerId: string | number): string | null {
  const path = (onboardingPath ?? '').trim()
  if (!path || path === '/dashboard') return null
  return `${path}?offerId=${encodeURIComponent(String(offerId))}`
}

/* ------------------------------------------------------------------ *
 * Interviews: what a status means on screen (finish run D2, 24 Dec 2026)
 * ------------------------------------------------------------------ */

/** The statuses the server stores for an interview that is still on the calendar (compared lower-case): `active` is the older word the edits still accept for Scheduled. */
const ON_THE_CALENDAR = ['scheduled', 'active']

/** An interview HR called off: it keeps its row, and is never counted or drawn as scheduled or upcoming. */
export function isCancelledInterview(status: string | null | undefined): boolean {
  return (status ?? '').trim().toLowerCase() === 'cancelled'
}

/**
 * Whether "Cancel interview" is offered for an interview with this stored status: only one that is still on the calendar. Whether it has started is the server's to say (it refuses one
 * that has, with its own sentence, and the dialog shows it): the screen does not guess at the server's clock.
 */
export function isCancellableInterview(status: string | null | undefined): boolean {
  return ON_THE_CALENDAR.includes((status ?? '').trim().toLowerCase())
}

/** The badge colour of an interview: Completed is green, Cancelled is neutral grey (nothing went wrong, it was called off, so not red), anything else is still scheduled. */
export function interviewBadgeVariant(status: string | null | undefined): 'active' | 'inactive' | 'processing' {
  const key = (status ?? '').trim().toLowerCase()
  if (key === 'completed') return 'active'
  if (key === 'cancelled') return 'inactive'
  return 'processing'
}

/** "Round 2, 30 Dec 2026, 10:00" for one interview, in words: which of a candidate's interviews it is. */
export function interviewWhen(row: { round_no?: number | string | null; interview_date?: string | null; time?: string | null }): string {
  const round = Number(row.round_no)
  const day = formatDay(row.interview_date)
  return [Number.isFinite(round) && round > 0 ? `Round ${round}` : 'Interview', day === UNKNOWN ? '' : day, row.time?.trim() ?? ''].filter(Boolean).join(', ')
}

/* ------------------------------------------------------------------ *
 * Candidates: the Consent filter (finish run D7, 24 Dec 2026). READ ONLY.
 * ------------------------------------------------------------------ */

/** What the Consent box can be: nothing chosen, or one of the two states the server names. */
export type ConsentChoice = '' | 'not_recorded' | 'recorded'

/**
 * Whether a row stays in the list for the chosen consent state. A row the server did not call 'recorded' reads as NOT recorded: the screen never assumes a consent is on file, the same
 * rule the server itself keeps for a candidate it has no consent for.
 */
export function matchesConsent(choice: ConsentChoice, status: 'recorded' | 'not_recorded' | null | undefined): boolean {
  if (choice === '') return true
  return choice === 'recorded' ? status === 'recorded' : status !== 'recorded'
}

/** The one line above the list: how many people have no consent recorded. Nothing at all for none. */
export function consentNotRecordedLine(count: number | null | undefined): string | null {
  if (!count || !Number.isFinite(count) || count < 1) return null
  return count === 1 ? '1 person has no consent recorded.' : `${formatAmount(count)} people have no consent recorded.`
}
