/**
 * The FACTS a workflow can use: what a condition may test ("only if the days left is more than 30") and what a notice or a task may say ("Hello {{subject_name}}").
 *
 * Which facts exist depends on how the workflow starts, and the list here mirrors what the server really supplies at run time (RunExecutor::facts and
 * DefinitionValidator::trigger) so the builder never offers something that would come out blank:
 *
 *   - `today`, `now`, `owner_name`    always (the run always has an owner and a day);
 *   - `subject_name`                  only when the run is ABOUT a person: a personal workflow, or an event that names one. Without one the server leaves the text as it
 *                                     was typed, so "Hello {{subject_name}}" would reach people as "Hello {{subject_name}}";
 *   - `scheduled_for`                 only for a scheduled start (a run that someone pressed or an event started has no due time);
 *   - the trigger's own fields        only for an event (what the event itself carries: "days left", "course").
 *
 * The brace syntax is the server's and is shown to a person only as a chip and a short hint, never as something to type: `insertFact` puts it in.
 *
 * Pure, no React. Tested in facts.test.ts.
 */
import type { AutomationTriggerKind, RegistryTrigger } from '@/lib/platform/automations'
import type { FactType } from './labels'

export interface TriggerFacts {
  kind: AutomationTriggerKind | ''
  /** The registry's entry for the chosen event, when the workflow starts on an event. */
  trigger: RegistryTrigger | null
  /** True when the run is about one person (see `triggerHasSubject`). */
  hasSubject: boolean
}

/** A fact a condition may test. */
export interface Fact {
  key: string
  label: string
  type: FactType
  /** For an `enum` fact: the values it can take. */
  options: string[]
}

const KNOWN_TYPES: ReadonlySet<string> = new Set(['string', 'number', 'date', 'bool', 'enum'])

/** The registry says a type as free text; anything this screen does not know is drawn as text. */
export function factType(type: string | undefined): FactType {
  return type !== undefined && KNOWN_TYPES.has(type) ? (type as FactType) : 'string'
}

/** The facts a CONDITION may test, in the order they are offered: what the event carries first, then the general ones. */
export function availableFacts(t: TriggerFacts): Fact[] {
  const out: Fact[] = []
  if (t.kind === 'event' && t.trigger) {
    for (const f of t.trigger.fields) out.push({ key: f.key, label: f.label, type: factType(f.type), options: f.options ?? [] })
  }
  out.push({ key: 'today', label: 'Today’s date', type: 'date', options: [] })
  out.push({ key: 'now', label: 'The time it runs', type: 'date', options: [] })
  if (t.kind === 'schedule') out.push({ key: 'scheduled_for', label: 'The time it was due', type: 'date', options: [] })

  return out
}

/** A button that puts a fact into a text. `key` is what the server fills in when the workflow runs; `label` is what the person reads. */
export interface FactChip {
  key: string
  label: string
}

/** The chips under a text box, in the order a person is likely to reach for them: who it is about, what the event carries, then the date. */
export function factChips(t: TriggerFacts): FactChip[] {
  const out: FactChip[] = []
  if (t.hasSubject) out.push({ key: 'subject_name', label: 'The person’s name' })
  if (t.kind === 'event' && t.trigger) for (const f of t.trigger.fields) out.push({ key: f.key, label: f.label })
  out.push({ key: 'owner_name', label: 'The owner’s name' })
  out.push({ key: 'today', label: 'Today’s date' })
  if (t.kind === 'schedule') out.push({ key: 'scheduled_for', label: 'The time it was due' })

  return out
}

/**
 * Puts a fact into a text where the caret is, replacing any selected text, and says where the caret goes next (just after it).
 * A caret that is missing or outside the text puts the fact at the end.
 */
export function insertFact(text: string, key: string, selectionStart?: number | null, selectionEnd?: number | null): { text: string; caret: number } {
  const token = `{{${key}}}`
  const inside = (n: number | null | undefined): n is number => typeof n === 'number' && n >= 0 && n <= text.length
  const start = inside(selectionStart) ? selectionStart : text.length
  const end = inside(selectionEnd) && selectionEnd >= start ? selectionEnd : start

  return { text: text.slice(0, start) + token + text.slice(end), caret: start + token.length }
}

/** The brace words a text uses, so the form can tell which ones the workflow cannot fill in. */
export function factKeysIn(text: string): string[] {
  const found = new Set<string>()
  for (const m of text.matchAll(/\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/gi)) found.add(m[1].toLowerCase())

  return [...found]
}
