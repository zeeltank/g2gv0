/**
 * Talent's filters on the dashboard kit's one filter row (round 2, 25 Dec 2026).
 *
 * Every Talent screen used to keep its own idea of "no filter": the empty string (Recruitment, Offboarding), "All" (Mobility, the Offboarding status) or "all" (the Dashboard, Onboarding,
 * Performance, the 9-Box). `DashboardFilters` speaks one word, `ALL_VALUE` ("all"). These helpers translate at the edge, so a screen keeps the value it already stores and sends to its server,
 * and the row still shows one design. Nothing here knows about a server or a screen.
 */
import {
  ALL_VALUE,
  type FilterField,
  type MoreFilterField,
} from '@/components/shared/dashboard/dashboard-filters'

/** The three words the Talent screens use for "no filter on this dropdown". */
export type AllSentinel = '' | 'All' | 'all'

export type Choice = { label: string; value: string }

/** True when a screen's stored value means "do not filter by this" (nothing, "", "All" or "all"). */
export function isAll(value: string | null | undefined): boolean {
  if (value === null || value === undefined) return true
  const text = String(value).trim()
  return text === '' || text.toLowerCase() === ALL_VALUE
}

/** What the filter row shows for a screen's value. */
export function toKit(value: string | null | undefined): string {
  return isAll(value) ? ALL_VALUE : String(value)
}

/** What the screen stores when the row reports a choice: `empty` is the screen's own word for "all". */
export function fromKit(value: string, empty: AllSentinel = ''): string {
  return value === ALL_VALUE ? empty : value
}

export interface ScreenSelect {
  key: string
  label: string
  /** The value the screen stores (any of the three "all" words, or a real choice). */
  value: string | null | undefined
  options: readonly Choice[]
  /** Called with the screen's own value: `empty` for "all", else the chosen option's value. */
  onChange: (value: string) => void
  /** The screen's own word for "all" (default: the empty string). */
  empty?: AllSentinel
  /** What the first option is called ("All", or "None set up" when there is nothing to choose). */
  allLabel?: string
  disabled?: boolean
  /** Said on hover, e.g. why the dropdown is switched off. */
  title?: string
}

/** One dropdown of the row. */
export function selectField(s: ScreenSelect): FilterField {
  return {
    key: s.key,
    label: s.label,
    value: toKit(s.value),
    options: [...s.options],
    onChange: (value) => s.onChange(fromKit(value, s.empty ?? '')),
    disabled: s.disabled,
    title: s.title,
    allLabel: s.allLabel,
  }
}

/** One dropdown inside "More filters". */
export function moreSelect(s: ScreenSelect): MoreFilterField {
  return {
    type: 'select',
    key: s.key,
    label: s.label,
    value: toKit(s.value),
    options: [...s.options],
    onChange: (value) => s.onChange(fromKit(value, s.empty ?? '')),
    disabled: s.disabled,
    title: s.title,
    allLabel: s.allLabel,
  }
}

/** A date inside "More filters" (`yyyy-MM-dd`, or the empty string). */
export function moreDate(key: string, label: string, value: string | null | undefined, onChange: (value: string) => void, limits?: { min?: string; max?: string }): MoreFilterField {
  return { type: 'date', key, label, value: value ?? '', onChange, min: limits?.min, max: limits?.max }
}

/** A number inside "More filters" (kept as text, like the screens keep it, so a half-typed value is not lost). */
export function moreNumber(key: string, label: string, value: string | number | null | undefined, onChange: (value: string) => void, limits?: { min?: number; max?: number; step?: number; placeholder?: string }): MoreFilterField {
  return { type: 'number', key, label, value: value === null || value === undefined ? '' : String(value), onChange, ...limits }
}

/** A yes/no switch inside "More filters" ("Overdue only"). */
export function moreToggle(key: string, label: string, value: boolean, onChange: (value: boolean) => void, description?: string): MoreFilterField {
  return { type: 'toggle', key, label, value, onChange, description }
}

/** Choices from plain strings: blanks dropped, duplicates (case-insensitively) dropped, order kept. */
export function choicesOf(values: ReadonlyArray<string | null | undefined>): Choice[] {
  const seen = new Set<string>()
  const out: Choice[] = []
  for (const raw of values) {
    const text = String(raw ?? '').trim()
    if (!text) continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ label: text, value: text })
  }
  return out
}

/** Choices from records. */
export function choicesFrom<T>(items: readonly T[], value: (item: T) => string | number, label: (item: T) => string): Choice[] {
  return items.map((item) => ({ value: String(value(item)), label: label(item) }))
}

/**
 * How many filters are on: a search text, a dropdown that is not "all", a date or number that is filled, a switch that is on. Hand it every value of the row; `canReset` is `> 0`.
 */
export function countActive(values: ReadonlyArray<string | boolean | null | undefined>): number {
  let on = 0
  for (const value of values) {
    if (typeof value === 'boolean') {
      if (value) on += 1
    } else if (!isAll(value)) {
      on += 1
    }
  }
  return on
}
