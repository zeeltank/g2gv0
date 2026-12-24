/**
 * What the Help Guide screens decide, with no React in it, so each rule can be tested without a browser.
 *
 * The server owns what a person may READ (contract 4.3). Everything here is about how the answer is
 * presented: which guide comes first, which module a link names, what the "Open this screen" button points
 * at, and when a search that found nothing is worth telling the server about.
 */

import { platformKeyForMenuLink, isCrmPath } from '@/lib/platform/module-scope'
import type { HelpContentType, HelpEntry, HelpMatch, HelpModule } from '@/services/help-guides/types'

/** The central screen. One address, so the sheet, the Document Library and the launcher all point at the same place. */
export const HELP_GUIDE_HREF = '/platform-services/help-guide'

/** `start_here` first, because it is the one a first-time reader needs (contract 4.2). */
export const CONTENT_ORDER: Readonly<Record<HelpContentType, number>> = { start_here: 0, task: 1, reference: 2 }

const MATCH_ORDER: Readonly<Record<HelpMatch, number>> = { screen: 0, module: 1, other: 2 }

// ── Paths ─────────────────────────────────────────────────────────────────────

/** `/module/task-management` is a prefix of `/module/task-management/my-tasks`; `/module/task` is not. A query string or fragment ends a segment. */
export function isPathPrefix(prefix: string, path: string): boolean {
  if (!prefix || !path) return false

  const clean = (value: string) => value.split(/[?#]/)[0].replace(/\/+$/, '')
  const base = clean(prefix)
  const target = clean(path)

  return target === base || target.startsWith(`${base}/`)
}

/**
 * Contract 4.2, restated so the screens can tell "this screen" from "this module" when the answer did not say (an older server, a
 * fixture). When the server sends `match`, that wins and this is never asked.
 */
export function matchFor(entry: Pick<HelpEntry, 'place_link' | 'module_link'>, path: string): HelpMatch {
  if (entry.place_link) {
    return isPathPrefix(entry.place_link, path) ? 'screen' : 'other'
  }

  return isPathPrefix(entry.module_link, path) ? 'module' : 'other'
}

export function matchOf(entry: HelpEntry, path?: string): HelpMatch | undefined {
  if (entry.match) return entry.match

  return path ? matchFor(entry, path) : undefined
}

/** The module list with each count replaced by how many of `entries` it holds: the rail's numbers while a search is on, which count what was found. */
export function countByModule(modules: readonly HelpModule[], entries: readonly HelpEntry[]): HelpModule[] {
  return modules.map((module) => ({ ...module, count: entries.filter((entry) => entry.module_link === module.link).length }))
}

/** The module a screen belongs to: the longest module link that is a path-segment prefix of the address. */
export function moduleForPath(modules: readonly HelpModule[], path: string): HelpModule | null {
  let best: HelpModule | null = null

  for (const candidate of modules) {
    if (isPathPrefix(candidate.link, path) && (!best || candidate.link.length > best.link.length)) best = candidate
  }

  // Sales & Marketing also lives at /gtm, /signals and so on, which are not under its own menu link (lib/platform/module-scope.ts).
  if (!best && isCrmPath(path)) return modules.find((candidate) => candidate.link === '/module/crm') ?? null

  return best
}

// ── Ordering and grouping ─────────────────────────────────────────────────────

/**
 * The order the contract gives (4.2): this screen, then this module, then the rest; inside each, `start_here`, `task`, `reference`, then
 * `sort_order`, then title. A search is the exception: its order is the server's relevance order and is kept as it came.
 */
export function orderGuides(
  entries: readonly HelpEntry[],
  options: { path?: string; relevance?: boolean; moduleOrder?: readonly string[] } = {},
): HelpEntry[] {
  if (options.relevance) return [...entries]

  const rank = (entry: HelpEntry) => {
    const match = matchOf(entry, options.path)

    return match ? MATCH_ORDER[match] : 0
  }

  // With a module order the guides of one module sit together, in the order the server listed the modules; a module it did not list goes last.
  const place = (entry: HelpEntry) => {
    const index = options.moduleOrder?.indexOf(entry.module_link) ?? -1

    return options.moduleOrder ? (index === -1 ? options.moduleOrder.length : index) : 0
  }

  return [...entries].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      place(a) - place(b) ||
      CONTENT_ORDER[a.content_type] - CONTENT_ORDER[b.content_type] ||
      a.sort_order - b.sort_order ||
      a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }),
  )
}

export function groupByMatch(entries: readonly HelpEntry[], path?: string): Record<HelpMatch, HelpEntry[]> {
  const groups: Record<HelpMatch, HelpEntry[]> = { screen: [], module: [], other: [] }

  for (const entry of entries) groups[matchOf(entry, path) ?? 'other'].push(entry)

  return groups
}

export interface GuideGroup {
  key: string
  label: string
  entries: HelpEntry[]
}

/** Entries in the order given, split into runs that share a content type. Used when one module is open, where "Start here" is the heading a newcomer looks for. */
export function groupByContentType(entries: readonly HelpEntry[]): GuideGroup[] {
  const groups: GuideGroup[] = []

  for (const entry of entries) {
    const last = groups[groups.length - 1]

    if (last && last.key === entry.content_type) last.entries.push(entry)
    else groups.push({ key: entry.content_type, label: entry.content_type_label, entries: [entry] })
  }

  return groups
}

/** Entries in the order given, split into runs that share a module. Used for "All guides", where the module is what tells two guides apart. */
export function groupByModule(entries: readonly HelpEntry[]): GuideGroup[] {
  const groups: GuideGroup[] = []

  for (const entry of entries) {
    const last = groups[groups.length - 1]

    if (last && last.key === entry.module_link) last.entries.push(entry)
    else groups.push({ key: entry.module_link, label: entry.module_name, entries: [entry] })
  }

  return groups
}

// ── Words ─────────────────────────────────────────────────────────────────────

/** `Task management › My Tasks`, or just the module when the guide is for the whole module. */
export function placeText(entry: Pick<HelpEntry, 'module_name' | 'place_name'>): string {
  return entry.place_name ? `${entry.module_name} › ${entry.place_name}` : entry.module_name
}

/** The size of a PDF the way a person says it: `240 KB`, `1.2 MB`. Null when the server did not say. */
export function sizeText(bytes: number | null | undefined): string | null {
  if (!bytes || bytes <= 0) return null
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** `12 Dec 2026` from `2026-12-12 10:00:00` or an ISO string. Only the date part is read, so the day cannot move with the reader's time zone. */
export function updatedText(value: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '')
  if (!match) return null

  const [, year, month, day] = match
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  if (Number.isNaN(date.getTime())) return null

  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date)
}

// ── The address ───────────────────────────────────────────────────────────────

export interface HelpParams {
  module: string | null
  guide: number | null
  q: string
}

/** `?module=&guide=&q=`. A guide that is not a whole positive number is ignored rather than guessed at. */
export function parseHelpParams(search: { get(name: string): string | null }): HelpParams {
  const rawGuide = search.get('guide')
  const guide = rawGuide && /^\d+$/.test(rawGuide) && Number(rawGuide) > 0 ? Number(rawGuide) : null

  return { module: search.get('module')?.trim() || null, guide, q: search.get('q') ?? '' }
}

export function buildHelpHref(params: { module?: string | null; guide?: number | null; q?: string | null }): string {
  const query = new URLSearchParams()

  if (params.module) query.set('module', params.module)
  if (params.guide) query.set('guide', String(params.guide))
  if (params.q?.trim()) query.set('q', params.q.trim())

  const text = query.toString()

  return text ? `${HELP_GUIDE_HREF}?${text}` : HELP_GUIDE_HREF
}

/**
 * What `?module=` names. The central screen's own address carries a module LINK (`/module/task-management`). The strip that sits above a
 * module's screens writes `?module=task` for every other Platform Services console, so that short key is understood too, and mapped
 * to the module row that belongs to it. Anything else names no module (null), which is the same as "All guides".
 */
export function resolveModuleParam(raw: string | null | undefined, modules: readonly HelpModule[]): string | null {
  if (!raw) return null

  if (raw.startsWith('/')) return modules.some((candidate) => candidate.link === raw) ? raw : null

  return modules.find((candidate) => platformKeyForMenuLink(candidate.link) === raw)?.link ?? null
}

// ── Search ────────────────────────────────────────────────────────────────────

const MIN_SEARCH_LENGTH = 2

/** Two characters is the shortest search worth asking the server about, or telling it a search found nothing. */
export function isSearchable(query: string): boolean {
  return query.trim().length >= MIN_SEARCH_LENGTH
}

const normalise = (query: string) => query.trim().toLowerCase().replace(/\s+/g, ' ')

/** A search that found nothing is reported once per wording, and never while its answer is still on the way. */
export function shouldLogSearchZero(input: { query: string; loading: boolean; count: number; already: ReadonlySet<string> }): boolean {
  return isSearchable(input.query) && !input.loading && input.count === 0 && !input.already.has(normalise(input.query))
}

export function searchKey(query: string): string {
  return normalise(query)
}

/**
 * The modules to suggest when a search finds nothing: those whose name shares a word with what was typed, best first, and otherwise the
 * ones with the most guides. A module with no guides is never suggested.
 */
export function nearestModules(modules: readonly HelpModule[], query: string, limit = 4): HelpModule[] {
  const words = normalise(query).split(' ').filter((word) => word.length >= 3)
  const withGuides = modules.filter((candidate) => candidate.count > 0)

  const scored = withGuides
    .map((candidate) => {
      const name = candidate.name.toLowerCase()

      return { candidate, score: words.filter((word) => name.includes(word)).length }
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || b.candidate.count - a.candidate.count)
    .map((row) => row.candidate)

  if (scored.length > 0) return scored.slice(0, limit)

  return [...withGuides].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit)
}

// ── "Open this screen" ────────────────────────────────────────────────────────

/** Real routes of their own, outside the menu tree: they resolve to themselves for everyone who may read the guide. */
const OWN_ROUTES = ['/platform-services', '/documents'] as const

export interface OpenTarget {
  href: string
  label: 'Open this screen' | 'Open this module'
}

/**
 * Where the reader's button goes. A screen that is not in this person's own menu has no address for them (`resolveAccessLink` answers
 * `/dashboard` for that), and a button that quietly opens the dashboard is worse than no button, so the module is tried next and then nothing.
 */
export function openTarget(
  entry: Pick<HelpEntry, 'place_link' | 'module_link'>,
  resolveAccessLink: (accessLink: string) => string,
): OpenTarget | null {
  const attempt = (link: string): string | null => {
    if (OWN_ROUTES.some((route) => isPathPrefix(route, link))) return link

    const resolved = resolveAccessLink(link)

    return resolved && resolved !== '/dashboard' ? resolved : null
  }

  if (entry.place_link) {
    const screen = attempt(entry.place_link)
    if (screen) return { href: screen, label: 'Open this screen' }
  }

  const home = attempt(entry.module_link)

  return home ? { href: home, label: 'Open this module' } : null
}
