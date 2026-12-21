/**
 * The Audit Log API, as the contract describes it (`hp_erp/docs/platform-services/audit-log/CONTRACT.md`, sections 4 and 5).
 *
 * Every name below was read off the contract and off the back end's own domain classes (`app/Domain/Audit/AuditQuery.php`), not guessed. Two places where the
 * contract is silent and the domain class answers are marked `@source`, so the next reader knows which side to change when they drift.
 */

export type AuditOutcome = 'success' | 'failure' | 'denied'
export type AuditTier = 'security' | 'business' | 'activity'

/** `full` has before and after values; `partial` has a sentence only; `legacy` was copied from the older trail. The screen never guesses a value for the last two. */
export type AuditDataQuality = 'full' | 'partial' | 'legacy'

/** `anonymous` is a person who was not signed in (a failed sign-in); the contract's list does not name it, `AuditEntry::anonymous()` writes it. */
export type AuditActorKind = 'user' | 'delegate' | 'system' | 'workflow' | 'schedule' | 'import' | 'api' | 'anonymous'

export type AuditChangeKind = 'added' | 'changed' | 'removed' | 'status' | 'relationship' | 'assignment'

/** `changed_only` and `never_store` arrive with no value at all: the screen says "changed, value hidden". */
export type AuditClassification = 'full' | 'masked' | 'changed_only' | 'never_store'

/** `manual` = a person did it; `automatic` = the system, a workflow, a schedule, an import or an API client. */
export type AuditMode = 'manual' | 'automatic'

export interface AuditActor {
  id: number | null
  name: string | null
  /** @source AuditQuery::entries: true on an older row whose name was looked up today, not stored when it happened. */
  name_is_current?: boolean
  kind: AuditActorKind
  /** @source AuditQuery::entries: the real human behind a delegate, `{id, name}`, or null. */
  acting_for: { id: number | null; name: string | null } | null
}

export interface AuditSubject {
  type: string | null
  id: number | null
  name: string | null
  /** @source AuditQuery::entries: true when the record's name was looked up today because the event did not store it. */
  name_is_current?: boolean
}

/** One row of the list, and the head of the detail. */
export interface AuditEntry {
  id: number
  /** ISO-8601 UTC, for example `2026-12-14T11:50:11.123Z`. */
  occurred_at: string
  module: { key: string; name: string }
  sub_module: string | null
  tier: AuditTier
  outcome: AuditOutcome
  data_quality: AuditDataQuality
  action: { type: string; label: string }
  actor: AuditActor
  subject: AuditSubject | null
  /** The one sentence a person reads. */
  summary: string
  change_count: number
}

/** Display values only. A hidden value is `null` with `classification` `changed_only` or `never_store`. */
export interface AuditChange {
  field: string
  label: string
  kind: AuditChangeKind
  type: string
  classification: AuditClassification
  before: string | null
  after: string | null
  /** @source AuditQuery::find: the full tier gets the stored values beside each change; the contract lists them under `technical`. Both places are read. */
  before_raw?: unknown
  after_raw?: unknown
}

export interface AuditTechnical {
  event_uuid: string | null
  type: string | null
  entity_type: string | null
  entity_id: number | null
  correlation_id: string | null
  ip: string | null
  user_agent: string | null
  route: string | null
  method: string | null
  request_id: string | null
  before_raw?: unknown
  after_raw?: unknown
  /** An entry copied from an older log (competency, performance, onboarding): where it came from. Full tier only, null for an ordinary event. */
  source_table?: string | null
  source_id?: number | string | null
  batch_id?: string | null
  imported_at?: string | null
}

/** A labelled paragraph the server adds to an entry that needs one: "Old log entry", and why it has no values. Null for an ordinary event. */
export interface AuditNote {
  label: string
  text: string
}

export interface AuditEntryDetail extends AuditEntry {
  /** @source AuditQuery::find. Set for the rows copied from an older log; they also have `data_quality` `legacy` and no changes. */
  note?: AuditNote | null
  changes: AuditChange[]
  /** Only the full tier gets it; everybody else gets null. */
  technical: AuditTechnical | null
}

/**
 * One page of a list. NO total count: the contract refuses one because it would scan the table on every call. `next_cursor` is null on the last page.
 *
 * @source The contract does not name the list's key. `AuditQuery::page()` calls it `entries`; the service also accepts `events`.
 */
export interface AuditPage {
  entries: AuditEntry[]
  next_cursor: string | null
  as_of?: string | null
}

/** One section of a module view: an audit module key and the name it has INSIDE that module (`recruitment` -> "Recruitment"). */
export interface AuditScopeSection {
  key: string
  name: string
}

/**
 * A module view the server offers (`facets.scopes`, CONTRACT-MODULE-VIEWS section 1): the platform module a person works in, and the audit modules that make it up.
 * The server is the only source of these names and of which section belongs to which module; the screen never keeps a copy.
 */
export interface AuditScope {
  key: string
  name: string
  sections: AuditScopeSection[]
}

export interface AuditFacets {
  modules: { key: string; name: string }[]
  actions: { type: string; label: string; module: string | null }[]
  outcomes?: string[]
  tiers?: string[]
  /** True for the full tier. The screen shows Export only when this is exactly true. */
  can_export?: boolean
  /** The module views this server knows. Absent on a server that has not been deployed with them: only a key listed here may be asked for as `scope`. */
  scopes?: AuditScope[]
}

export interface AuditHealth {
  facts_installed: boolean
  last_event_at: string | null
  events_24h: number
  /** Null when the seal table is not there. */
  unsealed: number | null
  last_seal_at: string | null
  last_verify: { at: string | null; ok: boolean } | null
  spool_depth: number
  write_failures_24h: number
}

/** The query string of `/events`, `/mine` and `/history`, after the screen's filters were turned into plain words. All optional. */
export type AuditQueryParams = Record<string, string>

/** Which endpoint a list reads. History is the one record's own trail. */
export type AuditSource =
  | { kind: 'events' }
  | { kind: 'mine' }
  | { kind: 'history'; subjectType: string; subjectId: number | string }

/** The person filter: the server filters on the id, the chip shows the name. */
export interface AuditPerson {
  id: number
  name: string
}

/**
 * What the filter bar holds. Dates are `YYYY-MM-DD` days in the display zone. `''` means "not filtered".
 *
 * `scope` is the module view (`talent`) and `section` the part of it (`recruitment`); they travel as `scope` and `module`. With a `scope` set the filter bar offers
 * the section and not the central `module` list, so the two never both narrow one request.
 */
export interface AuditFilters {
  from: string
  to: string
  scope: string
  section: string
  module: string
  action: string
  person: AuditPerson | null
  mode: '' | AuditMode
  outcome: '' | AuditOutcome
  q: string
}
