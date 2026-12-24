/**
 * Task management: the priorities a screen offers, read from what the server sent. Pure, so what is offered can be tested without a browser.
 *
 * The organisation's list is Urgent, High, Medium, Low (the order and the four levels are fixed) and whatever custom priorities it has added. The server says which are legal for a
 * task (`priority_options`: name, colour, hours, whether it is in use); a screen offers those, in the server's order, and never a list of its own. Only when the server has said
 * nothing (an older server, or a load that failed) does a screen fall back to the three the server has always had, so a form is never left without a choice.
 *
 * Every priority has two words. The KEY (`name`) is what is stored and what is ever sent to the server: in a form field, a filter, a query string, an option value, a webhook. The LABEL
 * (`label`) is the organisation's own word for it (Urgent can be called "P1"), and is only what a person reads. Colour, sort order and the Board columns key on the lower-cased key, never on
 * the label. A list from an older server has no label: the standard word (the key) is shown then.
 *
 * This file does not count hours. The hours of a priority are shown as the server sends them, and a due date is only ever filled in by the server.
 */

import type { TaskPriorityOption } from '@/types/task-management'

/** The four system levels in their fixed order, most pressing first. */
export const SYSTEM_PRIORITY_ORDER: readonly string[] = ['Urgent', 'High', 'Medium', 'Low']

/** What a screen offers when the server has said nothing: the three it has always had. */
export const FALLBACK_PRIORITY_NAMES: readonly string[] = ['High', 'Medium', 'Low']

/** The priority a new task starts with. */
export const DEFAULT_PRIORITY = 'Medium'

export interface PriorityChoice {
  /** The stored KEY: what a button or an option sends. */
  name: string
  /** The word to print: the organisation's own word, or the key when the server sent none. */
  label: string
  /** The colour the server gave it, or null. */
  color: string | null
  /** The working hours a task of this priority is meant to take, or null for none. Shown as sent. */
  hours: number | null
  system: boolean
}

const fallbackChoices = (): PriorityChoice[] => FALLBACK_PRIORITY_NAMES.map((name) => ({ name, label: name, color: null, hours: null, system: true }))

/** The word a priority row carries for a person to read: its `label`, or its name when the server sent none (an older server) or an empty one. */
export function optionLabel(option: { name: string; label?: string | null }): string {
  const label = typeof option.label === 'string' ? option.label.trim() : ''

  return label !== '' ? label : option.name
}

/** Lower-cased KEY to the word to print. The one lookup every screen uses; build it once from the list the server sent. */
export type PriorityLabels = ReadonlyMap<string, string>

/** No labels: every key is printed as it is. */
export const NO_PRIORITY_LABELS: PriorityLabels = new Map<string, string>()

/**
 * The lookup from the list the server sent (any list that has `name` and, from a current server, `label`). Every row counts, a switched-off priority too: a task made earlier may still
 * hold it. With no list, nothing is renamed.
 */
export function priorityLabelMap(options: readonly { name: string; label?: string | null }[] | null | undefined): PriorityLabels {
  if (!options || options.length === 0) return NO_PRIORITY_LABELS

  const map = new Map<string, string>()

  for (const option of options) {
    const key = option.name.trim().toLowerCase()

    if (key !== '' && !map.has(key)) map.set(key, optionLabel(option))
  }

  return map
}

/** The same lookup from the `{value, label}` pairs a filter list carries (the deadline extensions), where `value` is the key. */
export function priorityLabelMapFromPairs(pairs: readonly { value: string; label?: string | null }[] | null | undefined): PriorityLabels {
  return priorityLabelMap((pairs ?? []).map((pair) => ({ name: pair.value, label: pair.label })))
}

/**
 * The word to print for a stored KEY: the organisation's label when it has one, else the key as it was stored. Empty for no priority. This is for reading only: never send the result to the
 * server.
 */
export function priorityLabel(key: string | null | undefined, labels: PriorityLabels = NO_PRIORITY_LABELS): string {
  if (key === null || key === undefined) return ''

  return labels.get(key.trim().toLowerCase()) ?? key
}

/**
 * The choices to draw: the server's active priorities in the server's order, once each. With nothing from the server, the three it has always had.
 * A priority that is switched off is not a choice for a new task (the server refuses it), so it is left out here too.
 */
export function priorityChoices(options: readonly TaskPriorityOption[] | null | undefined): PriorityChoice[] {
  if (!options || options.length === 0) return fallbackChoices()

  const seen = new Set<string>()
  const choices: PriorityChoice[] = []

  for (const option of [...options].sort((a, b) => a.sort_order - b.sort_order)) {
    const key = option.name.trim().toLowerCase()

    if (!option.active || key === '' || seen.has(key)) continue

    seen.add(key)
    choices.push({ name: option.name, label: optionLabel(option), color: option.color, hours: option.sla_hours, system: option.is_system })
  }

  return choices.length > 0 ? choices : fallbackChoices()
}

/**
 * The choices for a list that comes as two members: `priorities` (the stored keys, most pressing first) and, from a current server, `priority_options` (the same priorities as rows with
 * their word, colour and order). The rows win; with only the keys each key is its own word; with neither, the three the server has always had.
 */
export function priorityChoicesFrom(source: { priorities?: readonly string[] | null; priority_options?: readonly TaskPriorityOption[] | null } | null | undefined): PriorityChoice[] {
  const rows = source?.priority_options

  if (Array.isArray(rows) && rows.length > 0) return priorityChoices(rows)

  const keys = (source?.priorities ?? []).filter((name) => typeof name === 'string' && name.trim() !== '')

  if (keys.length === 0) return fallbackChoices()

  const seen = new Set<string>()
  const choices: PriorityChoice[] = []

  for (const name of keys) {
    const key = name.trim().toLowerCase()

    if (seen.has(key)) continue

    seen.add(key)
    choices.push({ name, label: name, color: null, hours: null, system: SYSTEM_PRIORITY_ORDER.some((candidate) => candidate.toLowerCase() === key) })
  }

  return choices
}

/**
 * The KEY of the choice a typed or generated word means: the word may be the key or the organisation's label, in any capitals ("p1" and "urgent" are both Urgent when Urgent is called
 * "P1"). Null when no choice is meant, so a caller never stores a word the organisation does not use. Reads only the choices a task may be given (the active ones).
 */
export function priorityKeyForWord(word: string | null | undefined, options: readonly TaskPriorityOption[] | null | undefined): string | null {
  const wanted = (word ?? '').trim().toLowerCase()

  if (wanted === '') return null

  const choices = priorityChoices(options)

  return (choices.find((choice) => choice.name.trim().toLowerCase() === wanted) ?? choices.find((choice) => choice.label.trim().toLowerCase() === wanted))?.name ?? null
}

/** Just the KEYS, for a list that has no colour. */
export function priorityNames(options: readonly TaskPriorityOption[] | null | undefined): string[] {
  return priorityChoices(options).map((choice) => choice.name)
}

/**
 * How a priority sorts: Urgent before High before Medium before Low, then the organisation's own, in the order the server listed them. A name nobody knows sorts last.
 * `names` is the server's list, most pressing first.
 */
export function priorityWeight(name: string | null | undefined, names: readonly string[] = []): number {
  if (!name) return 99

  const key = name.trim().toLowerCase()
  const system = SYSTEM_PRIORITY_ORDER.findIndex((candidate) => candidate.toLowerCase() === key)

  if (system >= 0) return system

  const custom = names.findIndex((candidate) => candidate.trim().toLowerCase() === key)

  return custom >= 0 ? SYSTEM_PRIORITY_ORDER.length + custom : 99
}

/**
 * What a bar or a slice of a chart is coloured by: the lower-cased KEY the server sent with it, never its label (a renamed Urgent keeps Urgent's colour). An older server sends no key; its
 * label is then the standard word. "Unset" has none and matches no colour.
 */
export function priorityColourKey(slice: { key?: string | null; label: string }): string {
  return (slice.key ?? slice.label).trim().toLowerCase()
}

/** The classes that colour one priority on a button or a card edge. The four system levels use the product's own colours; a custom one has none of its own here and is neutral. */
export interface PriorityTone {
  border: string
  text: string
  selected: string
  dot: string
  /** The card's top edge in a grid. */
  edge: string
}

const TONES: Record<string, PriorityTone> = {
  urgent: { border: 'border-purple-700 dark:border-purple-400', text: 'text-purple-700 dark:text-purple-300', selected: 'bg-purple-700/10', dot: 'bg-purple-700 dark:bg-purple-400', edge: 'border-t-purple-700' },
  high: { border: 'border-destructive', text: 'text-destructive', selected: 'bg-destructive/10', dot: 'bg-destructive', edge: 'border-t-destructive' },
  medium: { border: 'border-warning', text: 'text-warning', selected: 'bg-warning/10', dot: 'bg-warning', edge: 'border-t-warning' },
  low: { border: 'border-success', text: 'text-success', selected: 'bg-success/10', dot: 'bg-success', edge: 'border-t-success' },
}

const NEUTRAL_TONE: PriorityTone = { border: 'border-border', text: 'text-foreground', selected: 'bg-muted', dot: 'bg-muted-foreground', edge: 'border-t-border' }

export function priorityTone(name: string | null | undefined): PriorityTone {
  return TONES[(name ?? '').trim().toLowerCase()] ?? NEUTRAL_TONE
}

/** The colour to draw a priority's own dot or card edge in, when it has one that is a plain hex colour; null otherwise (the product's own colours apply). */
export function ownColour(color: string | null | undefined): string | null {
  return typeof color === 'string' && /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(color.trim()) ? color.trim() : null
}
