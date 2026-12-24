/**
 * "WHAT FINISHING THIS TASK SHOWS" - the draft a person edits on the task form (Track EV-C, 7 Dec 2026).
 *
 * Pure, so the rules are tested without mounting a screen. The server holds the truth (the view); the form holds a DRAFT of the whole set, because saving is a sync: whatever is
 * not sent back is removed. Everything here keeps that in mind: a draft is always the COMPLETE list, a competency is never in it twice, and a level is 1 to 4 or empty. Level 5 does
 * not exist on this form: a task is never a reason to rate anybody at the top level, and the server refuses it too.
 */
import { DEFAULT_LEVEL_NAMES } from '@/lib/competency/proficiency-scale'
import type { TaskCompetencyChoice, TaskCompetencyInput, TaskCompetencyLink, TaskCompetencySuggestion, TaskCompetencyView } from '@/services/task/competency-links'

export const MAX_TASK_LEVEL = 4

/** The levels a task can be evidence for. */
export const TASK_LEVELS = [1, 2, 3, 4] as const

export type DraftLink = TaskCompetencyLink

/** "1 - Awareness" ... "4 - Advanced Practice", or "No level". */
export function levelWord(level: number | null | undefined, names: Record<number, string> = DEFAULT_LEVEL_NAMES): string {
  if (level === null || level === undefined) return 'No level'
  return `${level} - ${names[level] || DEFAULT_LEVEL_NAMES[level] || `Level ${level}`}`
}

/** The draft starts as what the server holds. */
export function toDraft(view: Pick<TaskCompetencyView, 'links'> | null | undefined): DraftLink[] {
  return (view?.links ?? []).map((link) => ({ ...link }))
}

/** What a save sends: the complete list, one entry per competency. */
export function toPayload(draft: DraftLink[]): TaskCompetencyInput[] {
  return draft.map((link) => ({ competency_id: link.competency_id, level: link.level }))
}

/** Has the person changed anything the server does not hold yet? The order of the list does not matter; the set and the levels do. */
export function isDirty(view: Pick<TaskCompetencyView, 'links'> | null | undefined, draft: DraftLink[]): boolean {
  const held = new Map((view?.links ?? []).map((link) => [link.competency_id, link.level ?? null]))
  if (held.size !== draft.length) return true

  return draft.some((link) => !held.has(link.competency_id) || held.get(link.competency_id) !== (link.level ?? null))
}

/** Add a competency with no level. A competency already in the draft is not added twice. */
export function addToDraft(draft: DraftLink[], choice: TaskCompetencyChoice | TaskCompetencySuggestion): DraftLink[] {
  const id = 'competency_id' in choice ? choice.competency_id : choice.id
  if (draft.some((link) => link.competency_id === id)) return draft

  return [...draft, { competency_id: id, name: choice.name, code: choice.code, level: null, origin: 'manual', usable: true }]
}

export function removeFromDraft(draft: DraftLink[], competencyId: number): DraftLink[] {
  return draft.filter((link) => link.competency_id !== competencyId)
}

/** A level outside 1 to 4 is no level. */
export function setDraftLevel(draft: DraftLink[], competencyId: number, level: number | null): DraftLink[] {
  const clean = level !== null && Number.isInteger(level) && level >= 1 && level <= MAX_TASK_LEVEL ? level : null

  return draft.map((link) => (link.competency_id === competencyId ? { ...link, level: clean } : link))
}

/** What the picker offers: the competencies the server listed, minus the ones already in the draft. */
export function pickerChoices(view: Pick<TaskCompetencyView, 'available'> | null | undefined, draft: DraftLink[]): TaskCompetencyChoice[] {
  const taken = new Set(draft.map((link) => link.competency_id))

  return (view?.available ?? []).filter((choice) => !taken.has(choice.id))
}

/** The duty's competencies the draft does not hold yet. */
export function pendingSuggestions(view: Pick<TaskCompetencyView, 'suggestions'> | null | undefined, draft: DraftLink[]): TaskCompetencySuggestion[] {
  const taken = new Set(draft.map((link) => link.competency_id))

  return (view?.suggestions ?? []).filter((suggestion) => !taken.has(suggestion.competency_id))
}

/**
 * The one honest paragraph about what this does. It never says a task raises a level unless the organisation switched that on, and when it did it says exactly when.
 * The highest level a task can reach (4) is named with the organisation's own word for it (`names`: the Levels screen's words, the default set when none are given).
 */
export function ruleSentence(rule: TaskCompetencyView['rule'] | null | undefined, names: Record<number, string> = DEFAULT_LEVEL_NAMES): string {
  const base = 'Finishing this task records evidence for each competency below. When somebody other than the person who did the work checks and approves it, the evidence counts as verified.'
  if (!rule || !rule.task_moves_level) return `${base} It does not change anyone's level.`
  const highest = names[MAX_TASK_LEVEL] || DEFAULT_LEVEL_NAMES[MAX_TASK_LEVEL]

  return `${base} Once a person has ${rule.min_verified} verified task${rule.min_verified === 1 ? '' : 's'} for a competency within ${rule.window_days} days, their level can rise to the highest level set here, never above ${highest}. It never lowers a level or replaces a rating a person set.`
}

/** The sentence under an empty list, by who is looking. */
export function emptySentence(canEdit: boolean): string {
  return canEdit
    ? 'No competency is linked yet, so finishing this task records no evidence. Add one below.'
    : 'No competency is linked to this task, so finishing it records no evidence.'
}
