/**
 * WHERE A DEVELOPMENT PLAN STARTED, WHERE IT MUST GET TO, AND WHERE IT CAME FROM - the rules the plan form and the plan panel follow (PL1, 5 Dec 2026; review points #4 and #23;
 * gap GAP19 "plans created from four places with different fields").
 *
 * A plan used to name at most one competency (the form never sent it) and nothing was stored about the person's level, the target or the origin, so when a plan was finished
 * nobody could say what had changed. The back end now keeps the competency, the STARTING LEVEL when the plan was made, the TARGET level and a SOURCE word. The server records the
 * two levels itself from the one roll-up and the role's requirement - this module never computes a level, it only shows what the server stored.
 *
 * Three rules this module exists to keep:
 *  1. NEVER SAY MORE THAN THE FORM KNOWS. An edit sends a competency only when the person changed the choice. A plan whose competency the list cannot offer (an older plan that holds a
 *     skill id, a competency that was archived since, one that was deleted) keeps it: the form shows the plan's own name for it as a "current" choice, and saving something else
 *     (a due date, a new objective) says nothing about the competency. Sending "no competency" for a choice the person never made would be silent data loss.
 *  2. WORKS AGAINST AN OLDER BACK END. The five new keys arrive together or not at all; their presence is the proof the server keeps them (`planOriginStored`). Without them the panel
 *     shows no origin card, and the form's `source` / competency are simply ignored or saved the way they always were.
 *  3. EVERY WORD HAS ONE HOME. The labels for the source words are here; the server only sends the word.
 *
 * Pure, so each case is tested without mounting a form.
 */

import type { DevelopmentPlan, PlanSource } from '../../services/competency/development-career'

/** The words a plan's source may hold (the server validates the same list). Only `manual` is written by a screen today. */
export const PLAN_SOURCES: readonly PlanSource[] = ['manual', 'gap', 'career_path', 'assessment']

const SOURCE_LABELS: Record<PlanSource, string> = {
  manual: 'Typed in by hand',
  gap: 'A capability gap',
  career_path: 'A career path step',
  assessment: 'An assessment',
}

/** The value of the "keep what the plan has now" choice in the competency picker. It can never collide with a competency id. */
export const KEEP_CURRENT_COMPETENCY = '__keep'

/** The part of a plan these rules read. Every field after `competency_id` is optional because an older back end sends none of them. */
export type PlanOriginSource = Pick<
  DevelopmentPlan,
  'competency_id' | 'competency_name' | 'competency_source' | 'starting_level' | 'target_level' | 'source'
>

export interface OfferedCompetency {
  id: number
  name: string
}

export interface CompetencyChoices {
  options: { label: string; value: string }[]
  /** What the picker shows before the person touches it. */
  defaultValue: string
}

/** Does this answer come from a server that keeps the origin? The keys come together; `null` is a stored "nothing recorded", `undefined` is "this server does not keep it". */
export function planOriginStored(plan: Pick<PlanOriginSource, 'starting_level'>): boolean {
  return plan.starting_level !== undefined
}

/** A level the way the Competency Gaps tab prints one: no trailing zeros, at most two places. `null` / `undefined` give null so the caller chooses the words. */
export function formatPlanLevel(level: number | null | undefined): string | null {
  if (level === null || level === undefined || Number.isNaN(Number(level))) return null
  return String(Math.round(Number(level) * 100) / 100)
}

/** The label of a source word. A word this version does not know is made readable rather than hidden ("career_path" would read as a code). */
export function planSourceLabel(word: string | null | undefined): string | null {
  const clean = (word ?? '').trim()
  if (!clean) return null
  if ((PLAN_SOURCES as readonly string[]).includes(clean)) return SOURCE_LABELS[clean as PlanSource]
  const spaced = clean.replace(/_/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

export interface PlanOriginView {
  /** False for an older back end: the panel draws nothing rather than a card of dashes that looks like "nothing recorded". */
  stored: boolean
  competency: string
  startingLevel: string
  targetLevel: string
  source: string
}

/** What the plan panel's "Where this plan started" card prints. */
export function planOriginView(plan: PlanOriginSource): PlanOriginView {
  return {
    stored: planOriginStored(plan),
    competency: plan.competency_id ? plan.competency_name?.trim() || `Competency (id ${plan.competency_id})` : 'None chosen',
    startingLevel: formatPlanLevel(plan.starting_level) ?? 'Not recorded',
    targetLevel: formatPlanLevel(plan.target_level) ?? 'Not set',
    source: planSourceLabel(plan.source) ?? 'Not recorded',
  }
}

/**
 * The choices of the plan form's competency picker, and the one it shows first.
 *
 * "No competency" is always first. The competencies the list offers follow. If the plan already holds a competency the list does NOT offer - or one whose saved number is really
 * a skill (`competency_source: 'skill'`, so the list's competency with the same number is a different thing) - it is added as "<its name> (current)" and chosen by default, so the
 * form never shows "No competency" for a plan that has one.
 */
export function competencyChoices(plan: PlanOriginSource | null, offered: readonly OfferedCompetency[]): CompetencyChoices {
  const options: { label: string; value: string }[] = [{ label: 'No competency', value: '' }]
  let defaultValue = ''

  const held = plan?.competency_id ?? null
  if (plan && held) {
    const inList = offered.some((c) => c.id === held)
    // an older back end names no source: trust the list; a newer one says so
    const isCompetency = plan.competency_source === undefined || plan.competency_source === null ? inList : plan.competency_source === 'competency'
    if (isCompetency && inList) {
      defaultValue = String(held)
    } else {
      options.push({ label: `${plan.competency_name?.trim() || `Competency (id ${held})`} (current)`, value: KEEP_CURRENT_COMPETENCY })
      defaultValue = KEEP_CURRENT_COMPETENCY
    }
  }

  for (const c of offered) options.push({ label: c.name, value: String(c.id) })

  return { options, defaultValue }
}

/**
 * What the competency choice adds to a SAVE. `picked` is what the person chose, or null when they never touched the picker.
 *
 *   untouched, or "keep current"             -> nothing (the key is left out, so the server leaves the plan's competency exactly as it is)
 *   a competency, different from the plan's  -> its id
 *   "No competency", and the plan had one    -> '' (clear it)
 *   anything that would change nothing       -> nothing
 */
export function competencyForSave(plan: Pick<PlanOriginSource, 'competency_id'> | null, picked: string | null): { competency_id?: number | string } {
  if (picked === null || picked === KEEP_CURRENT_COMPETENCY) return {}

  const held = plan?.competency_id ?? null
  if (picked === '') return held ? { competency_id: '' } : {}

  const id = Number(picked)
  if (!Number.isFinite(id) || id <= 0 || id === held) return {}
  return { competency_id: id }
}

/**
 * Everything the plan form says about the origin on a save: the competency (see above) and, on a CREATE only, the source `manual` - the form is a person typing a plan in by hand. An
 * edit never says where a plan came from. The two levels are never sent: the server records them from the engine.
 */
export function planOriginPayload(
  plan: Pick<PlanOriginSource, 'competency_id'> | null,
  picked: string | null,
): { competency_id?: number | string; source?: PlanSource } {
  const competency = competencyForSave(plan, picked)
  return plan === null ? { ...competency, source: 'manual' } : competency
}
