import { DEFAULT_LEVEL_NAMES } from '@/lib/competency/proficiency-scale'

/**
 * THE DEFAULT LEVEL OF EACH MEMBER OF A FRAMEWORK - the pure parts (P1, 7 Dec 2026; owner decision 4). No React, no network: the panel and its hook take their words and their "what changed" rule from here.
 *
 * A framework's members are the competencies filed under it (`competency.framework_id`); a member's DEFAULT LEVEL is the optional `required_proficiency` on its row in the framework's items, which is
 * what "Use for a role" proposes when a role adopts the framework. A level is 1 to 5, or none: "No default" is a real answer and is sent as an explicit null, so it clears a level that was there.
 */

/** The Select's value for "No default". */
export const NO_DEFAULT = ''

export interface DefaultLevelMember {
  competency_id: number
  name: string
  code?: string | null
  /** The member's saved default level, or null when it has none. */
  framework_target: number | null
}

/** What the person has chosen, by competency id. Null is "No default". */
export type LevelDraft = Record<number, number | null>

export interface LevelChange {
  competency_id: number
  level: number | null
}

/** A whole level 1 to 5, or null: anything else is "no level" and is never sent. */
function wholeLevel(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null
}

/** "No default", then "1 - Awareness" ... "5 - Strategic Leadership", in the organisation's own words when it has them. */
export function levelOptions(names: Record<number, string> = DEFAULT_LEVEL_NAMES): Array<{ label: string; value: string }> {
  const options = [{ label: 'No default', value: NO_DEFAULT }]
  for (let level = 1; level <= 5; level++) {
    options.push({ label: `${level} - ${names[level] || DEFAULT_LEVEL_NAMES[level]}`, value: String(level) })
  }
  return options
}

export const levelToValue = (level: number | null | undefined): string => (wholeLevel(level) === null ? NO_DEFAULT : String(level))

export const valueToLevel = (value: string): number | null => wholeLevel(value)

/** The draft that starts from what is saved. */
export function draftFrom(members: DefaultLevelMember[]): LevelDraft {
  const draft: LevelDraft = {}
  for (const m of members) draft[m.competency_id] = wholeLevel(m.framework_target)
  return draft
}

/** The members whose draft differs from `saved`, in the order the members are listed (the draft's key order is the id order, not the screen's). */
export function changedLevels(draft: LevelDraft, saved: LevelDraft): LevelChange[] {
  const out: LevelChange[] = []
  for (const key of Object.keys(draft)) {
    const id = Number(key)
    const now = draft[id] ?? null
    const was = saved[id] ?? null
    if (now !== was) out.push({ competency_id: id, level: now })
  }
  return out
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/** "No changes." / "2 changes not saved yet." */
export function summaryLine(changes: number): string {
  return changes === 0 ? 'No changes.' : `${changes} ${plural(changes, 'change', 'changes')} not saved yet.`
}

/** "Saved 2 default levels." */
export function savedLine(count: number): string {
  return `Saved ${count} default ${plural(count, 'level', 'levels')}.`
}

/** A save that stopped part way: how many went through, and the server's own sentence for the one that did not. */
export function partialLine(done: number, total: number, reason: string): string {
  return `Saved ${done} of ${total} default ${plural(total, 'level', 'levels')}. ${reason}`
}

export const READ_ONLY_NOTE = 'Only an administrator or HR can change the default levels.'
