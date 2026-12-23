/**
 * Platform Services > Releases: the shapes of `/api/platform/releases/*`.
 *
 * Mirrors section 6 of `Docs/platform-services/releases/CONTRACT.md` in hp_erp, field for field. If the contract changes, it changes THERE first and this file follows; a field added here
 * that the contract does not name is a field the server may never send.
 *
 * Rules from the contract that the screen depends on:
 * - What a reader may see is decided on the server. A line or doc the reader may not open is not in any answer, and is not in a count, a filter list or a search result either, so there is
 *   nothing to hide on this side.
 * - `rev`, `withdrawn_at`, `withdraw_reason` and `refs` are for platform owners. For a reader they are null.
 * - `ReleaseDetail.docs` is the list of docs. On a `Release` (a row of the list) the same key is a number: how many docs the reader can open.
 */

export type ReleaseStatus = 'draft' | 'upcoming' | 'published' | 'withdrawn'

/** What a line says happened. The screen writes each one as a plain word (`lib/releases/group.ts`). */
export type LineKind = 'new' | 'improved' | 'fixed' | 'security' | 'deprecated' | 'removed'

/** How many visible lines there are of each kind. */
export type KindCounts = Record<LineKind, number>

/** A module the filter and the editor can name: `link` is the module's menu link, `label` its name. */
export interface ModuleOption {
  link: string
  label: string
}

/** One row of the list, and `current` and `upcoming` in the summary. */
export interface Release {
  id: number
  version: string
  title: string
  summary: string | null
  status: ReleaseStatus
  /** `YYYY-MM-DD`, no time, no zone. */
  release_date: string | null
  /** An ISO-8601 instant in UTC. */
  published_at: string | null
  revised_at: string | null
  is_current: boolean
  /** Visible lines only. */
  counts: KindCounts
  /** How many visible lines carry an action for administrators. */
  admin_actions: number
  /** How many docs the reader can open. */
  docs: number
}

/** One change inside a release. `refs` is for platform owners: "hp_erp#677 g2gv0#472". */
export interface ReleaseLine {
  id: number
  kind: LineKind
  module_link: string | null
  module_label: string | null
  title: string
  detail: string | null
  admin_action: string | null
  refs: string | null
  sort_order: number
}

/** A doc in the list of a release. It carries no body. */
export interface DocIndex {
  id: number
  slug: string
  title: string
  module_link: string | null
  module_label: string | null
  sort_order: number
}

/** A doc with its body: what a platform owner gets with `?include=docs` and from a save. */
export interface DocWithBody extends DocIndex {
  body: string
}

export interface DocLink {
  slug: string
  title: string
}

/** One doc, read on its own: the body, and the doc before and after it among the docs the reader can open. */
export interface DocPage extends DocIndex {
  body: string
  version: string
  prev: DocLink | null
  next: DocLink | null
}

/** One release with its lines and docs. The fields after `docs` are null for a reader. */
export interface ReleaseDetail extends Omit<Release, 'docs'> {
  rev: number | null
  withdrawn_at: string | null
  withdraw_reason: string | null
  items: ReleaseLine[]
  docs: DocIndex[]
}

/** The same, with the body of every doc: only for a platform owner who asked for it, and what a save answers with. */
export interface ReleaseDetailWithDocs extends Omit<ReleaseDetail, 'docs'> {
  docs: DocWithBody[]
}

export interface ReleaseSummary {
  viewer: { can_manage: boolean }
  current: Release | null
  /** At most three, soonest first. */
  upcoming: Release[]
  total_published: number
  /** The modules that have at least one visible line in a visible release: what the module filter offers. */
  modules: ModuleOption[]
}

export interface ReleaseListParams {
  /** Owners only: `all` (the default), `draft`, `upcoming`, `published` or `withdrawn`. Readers always get published and upcoming. */
  status?: ReleaseStatus | 'all'
  page?: number
  per_page?: number
}

export interface SearchResult {
  type: 'line' | 'doc'
  version: string
  title: string
  excerpt: string
  module_label: string | null
  /** The kind of a line, null for a doc. */
  kind: LineKind | null
  /** The slug of a doc, null for a line. */
  slug: string | null
}

export interface SearchResponse {
  query: string
  results: SearchResult[]
  /** True when there were more than the twenty the server returns. */
  truncated: boolean
}

export interface LineInput {
  id?: number
  kind: LineKind
  module_link?: string | null
  title: string
  detail?: string | null
  admin_action?: string | null
  refs?: string | null
}

export interface DocInput {
  id?: number
  slug?: string
  title: string
  module_link?: string | null
  body: string
}

export interface CreateReleaseInput {
  version: string
  title: string
  summary?: string | null
  release_date?: string | null
  copy_docs_from?: string
}

/**
 * What a status change sends. `reason` is for withdrawing. `rev` is the revision the editor holds: when it is given and is no longer the server's, the server answers 409 and changes
 * nothing, so a status change from a stale form never lands; when it is left out the server behaves as it did before.
 */
export interface StatusInput {
  to: ReleaseStatus
  reason?: string
  rev?: number
}

/** `rev` is the revision the form was read at: a different one on the server answers 409. `items` and `docs` absent means unchanged, present means the full new list in order. */
export interface UpdateReleaseInput {
  rev: number
  version?: string
  title?: string
  summary?: string | null
  release_date?: string | null
  items?: LineInput[]
  docs?: DocInput[]
}
