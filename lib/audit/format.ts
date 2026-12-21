/**
 * Pure helpers for the Audit Log screens: no React, no network, nothing that reads the clock unless it is handed one.
 *
 * Everything a person reads on the screen is decided here, so it can be tested without a browser:
 *   - which calendar day an event belongs to (in the display zone, not the browser's), and what the day is called,
 *   - the time as `5:20 pm`, the exact time as `14 Dec 2026, 5:20:11 pm IST`,
 *   - who did it, in words, including "acting for" and the actors that are not people,
 *   - what a change looks like, including a value that is hidden on purpose,
 *   - what to say about an entry that has no details,
 *   - the filters: to query parameters, to the chips under the bar, and back to empty.
 *
 * Times come from the API as ISO-8601 UTC (`2026-12-14T11:50:11.123Z`). The display zone is `Asia/Kolkata`: the same zone the server uses to read the `from` and `to`
 * days, so a day on the screen and a day in the query are the same 24 hours.
 */

import type {
  AuditActor,
  AuditActorKind,
  AuditChange,
  AuditChangeKind,
  AuditDataQuality,
  AuditEntry,
  AuditFilters,
  AuditHealth,
  AuditMode,
  AuditOutcome,
  AuditQueryParams,
  AuditTier,
} from '../../services/audit/types'

export const AUDIT_ZONE = 'Asia/Kolkata'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const ZONE_ABBREVIATION: Record<string, string> = { 'Asia/Kolkata': 'IST', UTC: 'UTC' }

const numbers = new Intl.NumberFormat('en-IN')

/** `1 event`, `3 events`, `1,204 events`. One number format across the screen. */
export function count(n: number, singular: string, plural = `${singular}s`): string {
  return `${numbers.format(n)} ${n === 1 ? singular : plural}`
}

// ── Time ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

type Shape = 'date' | 'time' | 'seconds'

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatterFor(zone: string, shape: Shape): Intl.DateTimeFormat {
  const cacheKey = `${shape}|${zone}`
  const known = formatters.get(cacheKey)

  if (known) return known

  const made = new Intl.DateTimeFormat(
    'en-US',
    shape === 'date'
      ? { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }
      : shape === 'time'
        ? { timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: true }
        : { timeZone: zone, hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true },
  )

  formatters.set(cacheKey, made)

  return made
}

/** The named parts of an instant in a zone. Built from `formatToParts`, so no locale quirk (a narrow no-break space before `PM`) ever reaches the text. */
function partsOf(date: Date, zone: string, shape: Shape): Record<string, string> {
  const out: Record<string, string> = {}

  for (const part of formatterFor(zone, shape).formatToParts(date)) {
    if (part.type !== 'literal') out[part.type] = part.value
  }

  return out
}

function parseInstant(iso: string | null | undefined): Date | null {
  if (!iso) return null

  const date = new Date(iso)

  return Number.isNaN(date.getTime()) ? null : date
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

/** The calendar day an instant falls on in `zone`, as `YYYY-MM-DD`. Null for a value that is not a time. */
export function dayKey(iso: string | null | undefined, zone: string = AUDIT_ZONE): string | null {
  const date = parseInstant(iso)

  if (!date) return null

  const parts = partsOf(date, zone, 'date')

  return `${parts.year}-${parts.month}-${parts.day}`
}

/** A day key moved by whole days. Plain calendar arithmetic, so a zone cannot move it by accident. */
export function shiftDay(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number)
  const moved = new Date(Date.UTC(year, month - 1, day + days))

  return `${moved.getUTCFullYear()}-${pad(moved.getUTCMonth() + 1)}-${pad(moved.getUTCDate())}`
}

/** `2026-12-14` becomes `14 Dec 2026`. */
export function formatDay(key: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)

  if (!match) return key

  return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1] ?? match[2]} ${match[1]}`
}

/** What a day's heading says: Today, Yesterday, or `12 Dec 2026`. */
export function dayHeading(key: string, now: Date = new Date(), zone: string = AUDIT_ZONE): string {
  const today = dayKey(now.toISOString(), zone)

  if (key === today) return 'Today'
  if (today && key === shiftDay(today, -1)) return 'Yesterday'

  return formatDay(key)
}

/** `5:20 pm`. */
export function formatTime(iso: string | null | undefined, zone: string = AUDIT_ZONE): string {
  const date = parseInstant(iso)

  if (!date) return 'Not recorded'

  const parts = partsOf(date, zone, 'time')

  return `${parts.hour}:${parts.minute} ${(parts.dayPeriod ?? '').toLowerCase()}`.trim()
}

export function zoneAbbreviation(zone: string = AUDIT_ZONE): string {
  return ZONE_ABBREVIATION[zone] ?? zone
}

/** The exact moment, for the drawer: `14 Dec 2026, 5:20:11 pm IST`. */
export function formatExact(iso: string | null | undefined, zone: string = AUDIT_ZONE): string {
  const date = parseInstant(iso)
  const key = dayKey(iso, zone)

  if (!date || !key) return 'Not recorded'

  const parts = partsOf(date, zone, 'seconds')

  return `${formatDay(key)}, ${parts.hour}:${parts.minute}:${parts.second} ${(parts.dayPeriod ?? '').toLowerCase()} ${zoneAbbreviation(zone)}`
}

/** `14 Dec 2026, 5:20 pm`. */
export function formatWhen(iso: string | null | undefined, zone: string = AUDIT_ZONE): string {
  const key = dayKey(iso, zone)

  return key ? `${formatDay(key)}, ${formatTime(iso, zone)}` : 'Not recorded'
}

export interface AuditDayGroup {
  /** `YYYY-MM-DD` in the display zone, or `unknown`. */
  key: string
  heading: string
  entries: AuditEntry[]
}

/** Entries under the day they happened, in the order the days first appear. The list arrives newest first, so the days run newest first too. */
export function groupByDay(
  entries: readonly AuditEntry[],
  now: Date = new Date(),
  zone: string = AUDIT_ZONE,
): AuditDayGroup[] {
  const groups = new Map<string, AuditDayGroup>()

  for (const entry of entries) {
    const key = dayKey(entry.occurred_at, zone) ?? 'unknown'
    const known = groups.get(key)

    if (known) {
      known.entries.push(entry)
      continue
    }

    groups.set(key, {
      key,
      heading: key === 'unknown' ? 'Date not recorded' : dayHeading(key, now, zone),
      entries: [entry],
    })
  }

  return [...groups.values()]
}

/** A date from the date picker as `YYYY-MM-DD`, read from the day the person clicked (their own calendar), never shifted through UTC. */
export function dateToDayString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// ── Words ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

const OUTCOME_LABEL: Record<AuditOutcome, string> = { success: 'Succeeded', failure: 'Failed', denied: 'Denied' }

export function outcomeLabel(outcome: AuditOutcome | string | null | undefined): string {
  return OUTCOME_LABEL[(outcome ?? 'success') as AuditOutcome] ?? 'Succeeded'
}

const CHANGE_KIND_LABEL: Record<AuditChangeKind, string> = {
  added: 'Added',
  changed: 'Changed',
  removed: 'Removed',
  status: 'Status',
  relationship: 'Relationship',
  assignment: 'Assignment',
}

export function changeKindLabel(kind: AuditChangeKind | string): string {
  return CHANGE_KIND_LABEL[kind as AuditChangeKind] ?? 'Changed'
}

const TIER_LABEL: Record<AuditTier, string> = { security: 'Security', business: 'Business change', activity: 'Activity' }

export function tierLabel(tier: AuditTier | string): string {
  return TIER_LABEL[tier as AuditTier] ?? 'Activity'
}

export const MODE_OPTIONS: { value: '' | AuditMode; label: string }[] = [
  { value: '', label: 'Anyone or anything' },
  { value: 'manual', label: 'A person' },
  { value: 'automatic', label: 'Automatically' },
]

export const OUTCOME_OPTIONS: { value: '' | AuditOutcome; label: string }[] = [
  { value: '', label: 'Any outcome' },
  { value: 'success', label: OUTCOME_LABEL.success },
  { value: 'failure', label: OUTCOME_LABEL.failure },
  { value: 'denied', label: OUTCOME_LABEL.denied },
]

const ACTOR_KIND_NAME: Record<AuditActorKind, string> = {
  user: 'A person whose account no longer exists',
  delegate: 'A delegate whose account no longer exists',
  system: 'System',
  workflow: 'A workflow',
  schedule: 'A schedule',
  import: 'An import',
  api: 'An API client',
  anonymous: 'Someone who was not signed in',
}

// The server's own split (`AuditQuery::MANUAL_KINDS`): an import is started by a person, so it counts as manual there, and so must it here.
const AUTOMATIC_KINDS: readonly AuditActorKind[] = ['system', 'workflow', 'schedule', 'api']

/** True when no person acted: the system, a workflow, a schedule or an API client. */
export function isAutomatic(actor: Pick<AuditActor, 'kind'>): boolean {
  return AUTOMATIC_KINDS.includes(actor.kind)
}

/** Who did it, in words. A person whose account is gone still reads as a sentence, never as a blank or an id. */
export function actorName(actor: Pick<AuditActor, 'name' | 'kind'>): string {
  const name = actor.name?.trim()

  return name ? name : (ACTOR_KIND_NAME[actor.kind] ?? ACTOR_KIND_NAME.system)
}

/** The real person behind a delegate, or null. */
export function actingForName(actor: Pick<AuditActor, 'acting_for'>): string | null {
  if (!actor.acting_for) return null

  return actor.acting_for.name?.trim() || 'a person whose account no longer exists'
}

/** The quiet second line under the actor in the list: whom they acted for, or that no person acted. */
export function actorSecondary(actor: AuditActor): string | null {
  const behind = actingForName(actor)

  if (behind) return `Acting for ${behind}`
  if (isAutomatic(actor) && actor.name?.trim() && actor.name.trim().toLowerCase() !== 'system') return 'Automatic'

  return null
}

/** What the drawer says about an entry's details. `full` says nothing: there is nothing to apologise for. */
export function dataQualityNote(quality: AuditDataQuality | string | null | undefined): string | null {
  return quality === 'partial' || quality === 'legacy' ? 'Details not recorded' : null
}

export function dataQualityExplanation(quality: AuditDataQuality | string | null | undefined): string | null {
  if (quality === 'partial') return 'Details of what changed were not recorded for this kind of event.'
  if (quality === 'legacy') return 'The old log did not keep before and after values, so none are shown.'

  return null
}

/**
 * May a control that opens the history of a record that is NOT a person (a role, a department) be shown? Only to someone who holds the Audit right AND is in the full tier
 * (the server says so on `/facets` as `can_export`): the server answers anyone else "not found", and a button must not lead there. Unknown (still loading, failed) is no.
 */
export function canReadRecordHistory(hasAuditRight: boolean, canExport: boolean | null | undefined): boolean {
  return hasAuditRight === true && canExport === true
}

/** The quiet marker beside the module name of an entry that comes from an older log. */
export const OLD_LOG_MARK = 'Old log'

/** True for an entry copied from an older log, or written before readable details existed. */
export function isOldLog(entry: Pick<AuditEntry, 'data_quality'>): boolean {
  return entry.data_quality === 'legacy'
}

/** Shown beside a name the server looked up today because the old event did not store it (`name_is_current`). */
export const CURRENT_NAME_MARK = '(current name)'

/** The drawer's one line about that mark. */
export const CURRENT_NAME_EXPLANATION = 'Looked up now: this old event did not store the name.'

/** What the list says when a person may read little or nothing yet, and what a record's own history says when nobody has changed it. */
export const EMPTY_COPY = {
  central: {
    title: 'Nothing to show here yet',
    description: 'You see what you did, what was done about you, and what your role may read.',
  },
  history: {
    title: 'Nothing recorded yet',
    description: 'Changes made to this record are listed here, newest first.',
  },
} as const

export interface ChangeDisplay {
  /** True when the value is withheld on purpose: the screen says so instead of showing a blank. */
  hidden: boolean
  before: string | null
  after: string | null
}

export const HIDDEN_VALUE_TEXT = 'Changed, value hidden'

/** What the before and after cells of one change show. Never a guess: a hidden value stays hidden and an empty value stays empty. */
export function describeChange(change: Pick<AuditChange, 'classification' | 'before' | 'after'>): ChangeDisplay {
  if (change.classification === 'changed_only' || change.classification === 'never_store') {
    return { hidden: true, before: null, after: null }
  }

  const clean = (value: string | null | undefined) => (value === null || value === undefined || value === '' ? null : value)

  return { hidden: false, before: clean(change.before), after: clean(change.after) }
}

// ── Errors ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A sentence for a failed request. The server's own words are kept for a refusal it explained; a crash or a dropped connection gets the plain fallback. */
export function describeAuditError(
  cause: unknown,
  fallback = 'The audit log could not be read. Try again in a moment.',
  notFound = 'That entry is not available to you.',
): string {
  const status = typeof (cause as { status?: unknown } | null)?.status === 'number' ? (cause as { status: number }).status : null
  const message = cause instanceof Error ? cause.message.trim() : ''

  if (status === 401) return 'Your session has ended. Sign in again to read the audit log.'
  if (status === 403) return 'You do not have the Audit right. An administrator can give it in Roles and Permissions.'
  if (status === 404) return notFound
  if (message && status !== null && status < 500) return message

  return fallback
}

// ── Filters ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const EMPTY_FILTERS: AuditFilters = {
  from: '',
  to: '',
  scope: '',
  section: '',
  module: '',
  action: '',
  person: null,
  mode: '',
  outcome: '',
  q: '',
}

export function hasActiveFilters(filters: AuditFilters): boolean {
  return activeFilterChips(filters).length > 0
}

/**
 * The filters as the query string of `/events`, `/mine` and `/history`: only what is set, trimmed.
 *
 * A module view sends `scope=<module>` and, for one section of it, `module=<section>`: the server ANDs the two. Without a `scope`, `module` is the central log's own module
 * filter, as it always was, and a `section` means nothing.
 */
export function filtersToParams(filters: AuditFilters): AuditQueryParams {
  const params: AuditQueryParams = {}
  const q = filters.q.trim()

  if (filters.from) params.from = filters.from
  if (filters.to) params.to = filters.to
  if (filters.scope) {
    params.scope = filters.scope
    if (filters.section) params.module = filters.section
  } else if (filters.module) {
    params.module = filters.module
  }
  if (filters.action) params.action = filters.action
  if (filters.person) params.person_id = String(filters.person.id)
  if (filters.mode) params.mode = filters.mode
  if (filters.outcome) params.outcome = filters.outcome
  if (q) params.q = q

  return params
}

export interface FilterChip {
  id: string
  label: string
  /** The fields that go back to empty when the chip is removed. */
  clears: (keyof AuditFilters)[]
}

export interface FilterNames {
  modules?: readonly { key: string; name: string }[]
  actions?: readonly { type: string; label: string }[]
  /** The sections of the module view in force, by the server's own names. */
  sections?: readonly { key: string; name: string }[]
}

/** The chips under the filter bar, one per thing that is filtered. The two dates share one chip. */
export function activeFilterChips(filters: AuditFilters, names: FilterNames = {}): FilterChip[] {
  const chips: FilterChip[] = []

  if (filters.from && filters.to) {
    chips.push({ id: 'dates', label: `${formatDay(filters.from)} to ${formatDay(filters.to)}`, clears: ['from', 'to'] })
  } else if (filters.from) {
    chips.push({ id: 'dates', label: `From ${formatDay(filters.from)}`, clears: ['from'] })
  } else if (filters.to) {
    chips.push({ id: 'dates', label: `Until ${formatDay(filters.to)}`, clears: ['to'] })
  }

  // In a module view the scope itself is shown as the chip beside the filters (with its "All modules"); what is left to filter by is the section.
  if (filters.scope) {
    if (filters.section) {
      const name = names.sections?.find((section) => section.key === filters.section)?.name ?? filters.section
      chips.push({ id: 'section', label: `Section: ${name}`, clears: ['section', 'action'] })
    }
  } else if (filters.module) {
    const name = names.modules?.find((module) => module.key === filters.module)?.name ?? filters.module
    chips.push({ id: 'module', label: `Module: ${name}`, clears: ['module', 'action'] })
  }

  if (filters.action) {
    const label = names.actions?.find((action) => action.type === filters.action)?.label ?? filters.action
    chips.push({ id: 'action', label: `Action: ${label}`, clears: ['action'] })
  }

  if (filters.person) chips.push({ id: 'person', label: `Person: ${filters.person.name}`, clears: ['person'] })

  if (filters.mode) {
    chips.push({
      id: 'mode',
      label: filters.mode === 'manual' ? 'Done by a person' : 'Done automatically',
      clears: ['mode'],
    })
  }

  if (filters.outcome) chips.push({ id: 'outcome', label: `Outcome: ${outcomeLabel(filters.outcome)}`, clears: ['outcome'] })

  if (filters.q.trim()) chips.push({ id: 'q', label: `Search: "${filters.q.trim()}"`, clears: ['q'] })

  return chips
}

/** The filters with some fields put back to empty. */
export function clearFilters(filters: AuditFilters, keys: readonly (keyof AuditFilters)[]): AuditFilters {
  const next: Record<string, unknown> = { ...filters }

  for (const key of keys) next[key] = EMPTY_FILTERS[key]

  return next as unknown as AuditFilters
}

/**
 * Setting one end of the date range. If it would leave the range upside down, the other end follows, so the person is never left with "from" after "to" and an empty
 * list they cannot explain.
 */
export function setDateFilter(filters: AuditFilters, which: 'from' | 'to', value: string): AuditFilters {
  const next: AuditFilters = { ...filters, [which]: value }

  if (next.from && next.to && next.from > next.to) {
    if (which === 'from') next.to = next.from
    else next.from = next.to
  }

  return next
}

// ── Health ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface HealthSummary {
  tone: 'ok' | 'attention'
  headline: string
  facts: string[]
}

/** The status strip's words. "Needs attention" only for something a person could act on; a quiet day is not a problem. */
export function describeHealth(health: AuditHealth, zone: string = AUDIT_ZONE): HealthSummary {
  const problems: string[] = []

  if (!health.facts_installed) {
    problems.push('Readable details are not switched on for this database, so older entries show only what they held')
  }
  if (health.write_failures_24h > 0) {
    problems.push(`${count(health.write_failures_24h, 'audit write')} failed in the last 24 hours`)
  }
  if (health.spool_depth > 0) {
    problems.push(`${count(health.spool_depth, 'event')} waiting to be written`)
  }
  if (health.last_verify && health.last_verify.ok === false) {
    problems.push('The last integrity check failed')
  }

  const facts: string[] = [
    health.last_event_at ? `Last event ${formatWhen(health.last_event_at, zone)}` : 'No events recorded yet',
    `${count(health.events_24h, 'event')} in the last 24 hours`,
  ]

  if (health.unsealed !== null && health.unsealed !== undefined) {
    facts.push(`${count(health.unsealed, 'event')} not yet sealed`)
  }

  if (health.last_verify) {
    facts.push(`Integrity check ${health.last_verify.ok ? 'passed' : 'failed'}${health.last_verify.at ? ` ${formatWhen(health.last_verify.at, zone)}` : ''}`)
  } else if (health.unsealed !== null && health.unsealed !== undefined) {
    facts.push('Integrity check has not run yet')
  }

  return problems.length > 0
    ? { tone: 'attention', headline: 'Needs attention', facts: [...problems, ...facts] }
    : { tone: 'ok', headline: 'Recording normally', facts }
}
