/**
 * Task management: the priorities a screen offers, read from what the server sent. Pure, so what is offered can be tested without a browser.
 *
 * The organisation's list is Urgent, High, Medium, Low (the order and the four levels are fixed) and whatever custom priorities it has added. The server says which are legal for a
 * task (`priority_options`: name, colour, hours, whether it is in use); a screen offers those, in the server's order, and never a list of its own. Only when the server has said
 * nothing (an older server, or a load that failed) does a screen fall back to the three the server has always had, so a form is never left without a choice.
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
  name: string
  /** The colour the server gave it, or null. */
  color: string | null
  /** The working hours a task of this priority is meant to take, or null for none. Shown as sent. */
  hours: number | null
  system: boolean
}

const fallbackChoices = (): PriorityChoice[] => FALLBACK_PRIORITY_NAMES.map((name) => ({ name, color: null, hours: null, system: true }))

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
    choices.push({ name: option.name, color: option.color, hours: option.sla_hours, system: option.is_system })
  }

  return choices.length > 0 ? choices : fallbackChoices()
}

/** Just the names, for a list that has no colour. */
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
