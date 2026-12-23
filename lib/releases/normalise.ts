/**
 * Every answer of the Releases API is read through here once, so a screen draws a field the contract allows to be null, or to be missing, without a guard of its own.
 *
 * The contract (CONTRACT.md section 6) is the whole truth about the shapes, and the backend is built beside this screen by another hand, so these readers are deliberately forgiving: a
 * missing list becomes an empty list, a missing count becomes zero, an unknown status is read as the one that shows to nobody (`draft`), and an unknown kind of change is dropped. What
 * they never do is guess a value that decides what a person is told: a release with no status is not "published".
 */
import type { PlatformPage } from '@/lib/platform/client'
import { emptyCounts, isLineKind, KIND_ORDER } from './group'
import type {
  DocIndex,
  DocPage,
  DocWithBody,
  KindCounts,
  ModuleOption,
  Release,
  ReleaseDetail,
  ReleaseDetailWithDocs,
  ReleaseLine,
  ReleaseStatus,
  ReleaseSummary,
  SearchResponse,
  SearchResult,
} from '@/services/releases/types'

type Record_ = Record<string, unknown>

const record = (value: unknown): Record_ => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record_) : {})
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const number = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

/** Text, or null when it is missing or only spaces. */
const maybe = (value: unknown): string | null => {
  const found = typeof value === 'string' ? value : ''

  return found.trim() === '' ? null : found
}

const STATUSES: readonly ReleaseStatus[] = ['draft', 'upcoming', 'published', 'withdrawn']

const statusOf = (value: unknown): ReleaseStatus => (STATUSES.includes(value as ReleaseStatus) ? (value as ReleaseStatus) : 'draft')

function countsOf(value: unknown): KindCounts {
  const given = record(value)
  const counts = emptyCounts()

  for (const kind of KIND_ORDER) counts[kind] = number(given[kind])

  return counts
}

export function normaliseRelease(raw: unknown): Release {
  const row = record(raw)

  return {
    id: number(row.id),
    version: text(row.version),
    title: text(row.title),
    summary: maybe(row.summary),
    status: statusOf(row.status),
    release_date: maybe(row.release_date),
    published_at: maybe(row.published_at),
    revised_at: maybe(row.revised_at),
    is_current: row.is_current === true,
    counts: countsOf(row.counts),
    admin_actions: number(row.admin_actions),
    // On the list this is a number. A detail answer reuses the key for the list of docs, which `normaliseDetail` reads itself.
    docs: Array.isArray(row.docs) ? row.docs.length : number(row.docs),
  }
}

function lineOf(raw: unknown): ReleaseLine | null {
  const row = record(raw)

  // A kind this screen has no word for is left out rather than drawn under the wrong heading.
  if (!isLineKind(row.kind)) return null

  return {
    id: number(row.id),
    kind: row.kind,
    module_link: maybe(row.module_link),
    module_label: maybe(row.module_label),
    title: text(row.title),
    detail: maybe(row.detail),
    admin_action: maybe(row.admin_action),
    refs: maybe(row.refs),
    sort_order: number(row.sort_order),
  }
}

function docIndexOf(raw: unknown): DocIndex {
  const row = record(raw)

  return {
    id: number(row.id),
    slug: text(row.slug),
    title: text(row.title),
    module_link: maybe(row.module_link),
    module_label: maybe(row.module_label),
    sort_order: number(row.sort_order),
  }
}

const docWithBodyOf = (raw: unknown): DocWithBody => ({ ...docIndexOf(raw), body: text(record(raw).body) })

function detailBase(raw: unknown) {
  const row = record(raw)
  const release = normaliseRelease({ ...row, docs: 0 })

  return {
    ...release,
    rev: typeof row.rev === 'number' ? row.rev : null,
    withdrawn_at: maybe(row.withdrawn_at),
    withdraw_reason: maybe(row.withdraw_reason),
    items: list(row.items).flatMap((item) => lineOf(item) ?? []),
  }
}

export function normaliseDetail(raw: unknown): ReleaseDetail {
  return { ...detailBase(raw), docs: list(record(raw).docs).map(docIndexOf) }
}

export function normaliseDetailWithDocs(raw: unknown): ReleaseDetailWithDocs {
  return { ...detailBase(raw), docs: list(record(raw).docs).map(docWithBodyOf) }
}

function modulesOf(value: unknown): ModuleOption[] {
  return list(value).flatMap((item) => {
    const row = record(item)
    const link = text(row.link)

    return link ? [{ link, label: text(row.label) || link }] : []
  })
}

export const normaliseModules = (raw: unknown): ModuleOption[] => modulesOf(record(raw).modules)

export function normaliseSummary(raw: unknown): ReleaseSummary {
  const row = record(raw)

  return {
    viewer: { can_manage: record(row.viewer).can_manage === true },
    current: row.current ? normaliseRelease(row.current) : null,
    upcoming: list(row.upcoming).map(normaliseRelease),
    total_published: number(row.total_published),
    modules: modulesOf(row.modules),
  }
}

export function normalisePage(raw: unknown): PlatformPage<Release> {
  const row = record(raw)
  const rows = list(row.rows).map(normaliseRelease)

  return { rows, total: row.total === undefined ? rows.length : number(row.total), page: number(row.page) || 1, per_page: number(row.per_page) || rows.length, has_more: row.has_more === true }
}

export function normaliseDoc(raw: unknown): DocPage {
  const row = record(raw)
  const link = (value: unknown) => {
    const found = record(value)

    return text(found.slug) ? { slug: text(found.slug), title: text(found.title) } : null
  }

  return { ...docWithBodyOf(raw), version: text(row.version), prev: link(row.prev), next: link(row.next) }
}

export function normaliseSearch(raw: unknown): SearchResponse {
  const row = record(raw)

  const results = list(row.results).flatMap((item): SearchResult[] => {
    const hit = record(item)

    if (hit.type !== 'line' && hit.type !== 'doc') return []

    return [{
      type: hit.type,
      version: text(hit.version),
      title: text(hit.title),
      excerpt: text(hit.excerpt),
      module_label: maybe(hit.module_label),
      kind: isLineKind(hit.kind) ? hit.kind : null,
      slug: maybe(hit.slug),
    }]
  })

  return { query: text(row.query), results, truncated: row.truncated === true }
}
