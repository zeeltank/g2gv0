import type { GroupOverview, GroupOverviewEntity, GroupOverviewMetric, GroupOverviewTotal } from '@/services/group'

/**
 * HOW THE GROUP OVERVIEW SHOWS WHAT THE SERVER SENT.
 *
 * Pure functions, no React, so the rules are testable on their own and the screen is only layout.
 *
 * ── THE ONE RULE: NOTHING IS COMPUTED HERE ──────────────────────────────────────────────────
 *
 * Every number on the page is a number the server measured. A total is not a sum done in the
 * browser, a percentage is not numerator / denominator done in the browser, and a group
 * "compliance rate" is not an average of rates - the server says it cannot be added up across
 * institutes, and sends null with a note. This file formats, orders and groups; it never adds.
 *
 * `value: null` is "could not be measured", NEVER zero. It renders as an em dash with the
 * server's reason beside it, because a dash that looked like a 0 would read as "nobody was
 * late" when the truth is "we could not count".
 */

export const EM_DASH = '—'

/** Shown when a metric is simply absent for an institute (the server sent it for others, not this one). */
export const NOT_REPORTED = 'Not reported for this institute'
const NOT_MEASURED = 'Could not be measured'

/** The heading for each module key; an unknown module (one added on the server later) is headed by its raw key. */
const MODULE_HEADINGS: Record<string, string> = {
  workforce: 'People',
  tasks: 'Tasks',
  learning: 'Learning',
  organization: 'Organisation',
  competency: 'Capability',
  talent: 'Talent',
  lms: 'Courses',
  hrit: 'Leave',
}

export function moduleHeading(moduleKey: string): string {
  return MODULE_HEADINGS[moduleKey] ?? moduleKey
}

/** The totals shown as cards across the top, in this order. A key the server did not send is skipped. */
export const HEADLINE_KEYS = ['total_employees', 'attendance_today', 'overdue_tasks', 'pending_approvals', 'course_completion'] as const

const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })

/** A number as the server sent it - or a numeric string, which a PHP decimal can arrive as. Anything else is not a measurement. */
function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)
  return null
}

/** What a metric or a total has in common. `empty_reason` is on an institute's metric, `note` on a group total. */
type Measurement = Pick<GroupOverviewMetric, 'kind' | 'unit' | 'value' | 'numerator' | 'denominator'> & {
  empty_reason?: string | null
  note?: string | null
}

export interface FormattedMetric {
  /** "12", "71.4%", or an em dash. */
  text: string
  /** "5 / 7" for a ratio or a rate whose parts the server sent; null otherwise. */
  detail: string | null
  /** Why there is no number, for a tooltip and for a screen reader. Null when there is one. */
  reason: string | null
  /** The server's caption on a group total ("2 institute(s) have nothing recorded and are left out."), to show small beside the figure. */
  note: string | null
  measured: boolean
}

export function formatMetric(metric: Measurement | null | undefined): FormattedMetric {
  if (!metric) {
    return { text: EM_DASH, detail: null, reason: NOT_REPORTED, note: null, measured: false }
  }

  const note = metric.note?.trim() || null
  const value = toNumber(metric.value)

  if (value === null) {
    return { text: EM_DASH, detail: null, reason: metric.empty_reason?.trim() || note || NOT_MEASURED, note, measured: false }
  }

  // A rate is a percentage even if the server left `unit` empty; a count has no unit unless it sent one.
  const unit = metric.unit ?? (metric.kind === 'percent' ? '%' : null)
  const text = number.format(value) + (unit === '%' ? '%' : unit ? ` ${unit}` : '')

  const numerator = toNumber(metric.numerator)
  const denominator = toNumber(metric.denominator)
  const detail =
    metric.kind !== 'count' && numerator !== null && denominator !== null
      ? `${number.format(numerator)} / ${number.format(denominator)}`
      : null

  return { text, detail, reason: null, note, measured: true }
}

export interface OverviewColumn {
  key: string
  label: string
}

export interface OverviewSection {
  module: string
  heading: string
  columns: OverviewColumn[]
}

/**
 * One section per module, with a column for every metric the server sent in it - discovered from
 * the data, never listed here, so a metric added on the server later appears with no change to
 * this file. Known modules come first in the order the page has always shown them; one this file
 * has never heard of follows, in the order it appeared.
 */
export function overviewSections(data: Pick<GroupOverview['data'], 'entities' | 'totals'>): OverviewSection[] {
  const modules = new Map<string, Map<string, string>>()

  const note = (key: string, metric: { module: string; label: string }) => {
    const moduleKey = metric.module || 'other'
    const columns = modules.get(moduleKey) ?? new Map<string, string>()
    if (!columns.has(key)) columns.set(key, metric.label || key)
    modules.set(moduleKey, columns)
  }

  for (const entity of data.entities ?? []) {
    for (const [key, metric] of Object.entries(entity.metrics ?? {})) note(key, metric)
  }
  for (const [key, total] of Object.entries(data.totals ?? {})) note(key, total)

  const known = Object.keys(MODULE_HEADINGS).filter((moduleKey) => modules.has(moduleKey))
  const unknown = [...modules.keys()].filter((moduleKey) => !(moduleKey in MODULE_HEADINGS))

  return [...known, ...unknown].map((moduleKey) => ({
    module: moduleKey,
    heading: moduleHeading(moduleKey),
    columns: [...modules.get(moduleKey)!].map(([key, label]) => ({ key, label })),
  }))
}

/** The parent (group HQ) first, then the branches in the order the server sent them. */
export function orderEntities(entities: GroupOverviewEntity[] | undefined): GroupOverviewEntity[] {
  const all = entities ?? []
  return [...all.filter((entity) => entity.is_parent), ...all.filter((entity) => !entity.is_parent)]
}

export interface HeadlineCard {
  key: string
  label: string
  total: GroupOverviewTotal
}

export function headlineCards(totals: Record<string, GroupOverviewTotal> | undefined): HeadlineCard[] {
  const cards: HeadlineCard[] = []

  for (const key of HEADLINE_KEYS) {
    const total = totals?.[key]
    if (total) cards.push({ key, label: total.label || key, total })
  }

  return cards
}
