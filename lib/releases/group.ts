/**
 * What the Releases screen decides without drawing anything: the words for each kind of change, how lines are grouped and filtered, how the one-line tally reads, how docs are grouped
 * by module, how the version rail is divided, and how dates are written. Pure functions, so every rule here is tested without a browser (`group.test.ts`).
 *
 * The words are plain on purpose: a kind is "New feature" or "Fix", never a coloured pill and never a code.
 */
import { compareVersions } from './version'
import type { DocIndex, KindCounts, LineKind, ModuleOption, Release, ReleaseLine, ReleaseStatus } from '@/services/releases/types'

/** The order kinds are listed in, everywhere: new things first, removals last. */
export const KIND_ORDER: readonly LineKind[] = ['new', 'improved', 'fixed', 'security', 'deprecated', 'removed']

export const isLineKind = (value: unknown): value is LineKind => KIND_ORDER.includes(value as LineKind)

/** One change, as a word: the filter's options and a search result's label. */
export const KIND_WORD: Record<LineKind, string> = {
  new: 'New feature',
  improved: 'Improvement',
  fixed: 'Fix',
  security: 'Security',
  deprecated: 'Deprecated',
  removed: 'Removed',
}

/** The heading over a group of changes of one kind. */
export const KIND_HEADING: Record<LineKind, string> = {
  new: 'New features',
  improved: 'Improvements',
  fixed: 'Fixes',
  security: 'Security',
  deprecated: 'Deprecated',
  removed: 'Removed',
}

/** Singular and plural, for the tally line: "1 fix, 3 improvements". */
const KIND_TALLY: Record<LineKind, readonly [string, string]> = {
  new: ['new feature', 'new features'],
  improved: ['improvement', 'improvements'],
  fixed: ['fix', 'fixes'],
  security: ['security update', 'security updates'],
  deprecated: ['deprecation', 'deprecations'],
  removed: ['removal', 'removals'],
}

export const STATUS_WORD: Record<ReleaseStatus, string> = {
  draft: 'Draft',
  upcoming: 'Upcoming',
  published: 'Published',
  withdrawn: 'Withdrawn',
}

export const emptyCounts = (): KindCounts => ({ new: 0, improved: 0, fixed: 0, security: 0, deprecated: 0, removed: 0 })

export function countLines(lines: readonly ReleaseLine[]): KindCounts {
  const counts = emptyCounts()

  for (const line of lines) {
    if (isLineKind(line.kind)) counts[line.kind] += 1
  }

  return counts
}

export const totalOf = (counts: KindCounts): number => KIND_ORDER.reduce((sum, kind) => sum + (counts[kind] ?? 0), 0)

const plural = (n: number, forms: readonly [string, string]): string => `${n} ${n === 1 ? forms[0] : forms[1]}`

/** "6 new features, 9 improvements, 4 fixes": the kinds that have lines, in the fixed order. Empty text when there are none. */
export function tallyText(counts: KindCounts): string {
  return KIND_ORDER.filter((kind) => (counts[kind] ?? 0) > 0).map((kind) => plural(counts[kind], KIND_TALLY[kind])).join(', ')
}

/** "2 actions for administrators", or null when there are none (the strip says nothing then). */
export function actionsText(count: number): string | null {
  return count > 0 ? plural(count, ['action for administrators', 'actions for administrators']) : null
}

/** How many changes are on screen out of how many there are: "19 changes", "1 change", "3 of 19 changes". */
export function shownText(shown: number, total: number): string {
  const noun = total === 1 ? 'change' : 'changes'

  return shown === total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`
}

// ── Lines ───────────────────────────────────────────────────────────────────────────────────

export interface LineGroup {
  kind: LineKind
  heading: string
  lines: ReleaseLine[]
}

/** Lines grouped by kind in the fixed order. Only kinds that have lines get a group; inside a group the lines keep the order they came in (the editor's order). */
export function groupByKind(lines: readonly ReleaseLine[]): LineGroup[] {
  return KIND_ORDER.flatMap((kind) => {
    const inKind = lines.filter((line) => line.kind === kind)

    return inKind.length > 0 ? [{ kind, heading: KIND_HEADING[kind], lines: inKind }] : []
  })
}

export interface LineFilter {
  module: string | null
  kind: LineKind | null
}

export const hasFilter = (filter: LineFilter): boolean => filter.module !== null || filter.kind !== null

export function filterLines(lines: readonly ReleaseLine[], filter: LineFilter): ReleaseLine[] {
  return lines.filter((line) => (filter.module === null || line.module_link === filter.module) && (filter.kind === null || line.kind === filter.kind))
}

/**
 * The modules the filter offers for one release: the modules its own lines belong to, so no option leads to an empty list. The order is the menu order the summary gives; a module the
 * summary does not list is added after those, by name. A module the address asks for is kept, so the select never shows a value it has no option for.
 */
export function moduleOptions(lines: readonly ReleaseLine[], summaryModules: readonly ModuleOption[], selected: string | null = null): ModuleOption[] {
  const inLines = new Map<string, string>()

  for (const line of lines) {
    if (line.module_link && !inLines.has(line.module_link)) inLines.set(line.module_link, line.module_label || line.module_link)
  }

  const options: ModuleOption[] = summaryModules.filter((module) => inLines.has(module.link))
  const listed = new Set(options.map((module) => module.link))
  const rest = [...inLines].filter(([link]) => !listed.has(link)).map(([link, label]) => ({ link, label })).sort((a, b) => a.label.localeCompare(b.label))
  const all = [...options, ...rest]

  if (selected && !all.some((module) => module.link === selected)) all.push({ link: selected, label: summaryModules.find((module) => module.link === selected)?.label ?? selected })

  return all
}

/** The kinds a release has lines of, in the fixed order, plus the one the address asks for. */
export function kindOptions(counts: KindCounts, selected: LineKind | null = null): LineKind[] {
  return KIND_ORDER.filter((kind) => (counts[kind] ?? 0) > 0 || kind === selected)
}

// ── Docs ────────────────────────────────────────────────────────────────────────────────────

/** What a doc with no module is filed under. */
export const GENERAL = 'General'

export interface DocGroup {
  label: string
  docs: DocIndex[]
}

export const docGroupLabel = (doc: Pick<DocIndex, 'module_label'>): string => doc.module_label?.trim() || GENERAL

/** Docs grouped by the name of their module, "General" first (it holds the docs that belong to no module), then the others in the order they first appear. */
export function groupDocs(docs: readonly DocIndex[]): DocGroup[] {
  const groups = new Map<string, DocIndex[]>()

  for (const doc of docs) {
    const label = docGroupLabel(doc)
    groups.set(label, [...(groups.get(label) ?? []), doc])
  }

  const general = groups.get(GENERAL)
  const others = [...groups].filter(([label]) => label !== GENERAL).map(([label, inGroup]) => ({ label, docs: inGroup }))

  return general ? [{ label: GENERAL, docs: general }, ...others] : others
}

/** The doc the address names, or the first one when it names none or one this release does not have. */
export function pickDoc<T extends { slug: string }>(docs: readonly T[], slug: string | null): T | null {
  return (slug ? docs.find((doc) => doc.slug === slug) : undefined) ?? docs[0] ?? null
}

// ── The version rail ────────────────────────────────────────────────────────────────────────

export interface RailSection {
  key: 'upcoming' | 'draft' | 'published' | 'withdrawn'
  heading: string
  rows: Release[]
}

const RAIL_ORDER: ReadonlyArray<[RailSection['key'], string]> = [
  ['upcoming', 'Upcoming'],
  ['draft', 'Drafts'],
  ['published', 'Published'],
  ['withdrawn', 'Withdrawn'],
]

/**
 * The rail's sections, each only when it has rows: Upcoming (soonest first), Drafts, Published and Withdrawn (newest version first). A reader only ever has the first and the third;
 * the other two are for platform owners. Sorted here, whatever order the server used, so the rail never depends on it.
 */
export function railSections(rows: readonly Release[]): RailSection[] {
  const byVersion = (a: Release, b: Release) => compareVersions(b.version, a.version)
  const soonest = (a: Release, b: Release) => (a.release_date ?? '9999-99-99').localeCompare(b.release_date ?? '9999-99-99') || byVersion(a, b)

  return RAIL_ORDER.flatMap(([key, heading]) => {
    const inSection = rows.filter((row) => row.status === key).sort(key === 'upcoming' ? soonest : byVersion)

    return inSection.length > 0 ? [{ key, heading, rows: inSection }] : []
  })
}

// ── Dates ───────────────────────────────────────────────────────────────────────────────────

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

interface Day {
  year: number
  month: number
  day: number
}

const written = (day: Day, now: Date): string => `${day.day} ${MONTHS[day.month - 1]}${day.year === now.getFullYear() ? '' : ` ${day.year}`}`

function dayOfDate(date: string): Day | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date)

  if (!match) return null

  const day = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }

  return day.month >= 1 && day.month <= 12 && day.day >= 1 && day.day <= 31 ? day : null
}

function dayOfInstant(iso: string, timeZone?: string): Day | null {
  const at = Date.parse(iso)

  if (Number.isNaN(at)) return null

  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(at))
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  const day = { year: pick('year'), month: pick('month'), day: pick('day') }

  return day.month >= 1 && day.year > 0 ? day : null
}

/** A date with no time, "2026-12-23", as "23 Dec" (this year) or "23 Dec 2025" (any other year). One format on the whole screen. Empty text when there is no date. */
export function formatDay(date: string | null | undefined, now: Date = new Date()): string {
  const day = date ? dayOfDate(date) : null

  return day ? written(day, now) : ''
}

/** An instant, as the day it falls on for the reader: in `timeZone` when one is given (the tests do), otherwise in the browser's own. */
export function formatInstantDay(iso: string | null | undefined, now: Date = new Date(), timeZone?: string): string {
  const day = iso ? dayOfInstant(iso, timeZone) : null

  return day ? written(day, now) : ''
}

/** The day a release belongs to: the date it was given, or else the day it was published. */
export const releaseDay = (release: Pick<Release, 'release_date' | 'published_at'>, now: Date = new Date(), timeZone?: string): string =>
  formatDay(release.release_date, now) || formatInstantDay(release.published_at, now, timeZone)

/** "Released 23 Dec", "Planned for 12 Jan", or nothing when the release has no date yet. */
export function dateLine(release: Pick<Release, 'status' | 'release_date' | 'published_at'>, now: Date = new Date(), timeZone?: string): string | null {
  const day = releaseDay(release, now, timeZone)

  if (!day) return null

  return release.status === 'upcoming' || release.status === 'draft' ? `Planned for ${day}` : `Released ${day}`
}

/** "Updated 24 Dec" when the release was edited after it was published, otherwise nothing. */
export function updatedLine(release: Pick<Release, 'revised_at'>, now: Date = new Date(), timeZone?: string): string | null {
  const day = formatInstantDay(release.revised_at, now, timeZone)

  return day ? `Updated ${day}` : null
}
