import type { DevelopmentPlanPayload, ExplorerNextRole, NextRoleRequirement, RequirementsSummary } from '../../services/competency/development-career'
import type { OfferedCompetency } from './plan-origin'
import { formatPlanLevel } from './plan-origin'
import { engineStateLabel } from './engine-state'
import { profileActionRights } from './profile-actions'
import { recordHref, type RecordDestination } from './approval-record-link'
import { COMPETENCY_FRAMEWORK_ACCESS_LINK } from '@/lib/gtg-navigation'
import type { Role } from '@/types/role'

/**
 * WHAT A CAREER-PATH STEP NEEDS, AND AN HONEST WORD FOR HOW CLOSE A PERSON IS (PL3, 7 Dec 2026; review point #23, gap GAP19) - the rules the Career Paths tab and the Career Path
 * Explorer follow.
 *
 * A career-path step is a job role and a role's requirements are what the one capability engine measures a person against. Until now nobody could see which steps of a path had none, and an
 * employee saw a bar and a percent but no plain sentence about what the next role asks of them. The server now sends, per step, how many requirements its role has and, for the person
 * the explorer is read for, a `next_role` block: how many of the next role's requirements they meet, which they do not, and a LABEL it computed only from what the engine measured
 * (App\Support\Competency\CareerReadiness). This module never computes a level, a percent or a label; it chooses words and decides what is drawn.
 *
 * Four rules this module exists to keep:
 *  1. NEVER SAY MORE THAN THE SERVER KNOWS. An older back end sends none of the new keys: nothing here draws a count, a summary or a reading without them (a "No requirements yet" drawn
 *     from a missing number would tell an admin their steps are empty when the server simply has not said).
 *  2. NO TIME AND NO DECISION. The label is "Ready now", "Close", "Still developing" or "Not enough information". It never says "within 2 years" (that is a manager's assessment in the
 *     research and is not stored anywhere) and the block always says it is a reading of the ratings on file, not a promotion decision.
 *  3. A STATE THE ENGINE CAN NOW SAY (no target, unverified, stale) IS NEVER DRAWN AS A SHORTFALL OR A PASS: it keeps the engine's own word (lib/competency/engine-state.ts).
 *  4. A BUTTON ONLY WHERE IT WORKS. "Plan this move" is drawn only for the roles the server lets create a plan (a mirror of the route's gate, lib/competency/profile-actions.ts);
 *     "Open Role Requirements" only where the person's profile can open that screen (the link resolver answers null when it cannot).
 *
 * Pure, so each case is tested without mounting a screen.
 */

export type ReadinessKey = 'ready' | 'close' | 'developing' | 'not_enough_information'

/** The four words, mirroring App\Support\Competency\CareerReadiness::LABELS. The screen draws the server's own `label`; these are for a key the server sent without one. */
export const READINESS_LABELS: Record<ReadinessKey, string> = {
  ready: 'Ready now',
  close: 'Close',
  developing: 'Still developing',
  not_enough_information: 'Not enough information',
}

/** Said under every reading when the server did not send its own `note`. */
export const READING_NOTE = 'This is a reading of the ratings on file. It is not a promotion decision.'

/** What an employee is told where a plan cannot be started by them (the route is for managers and HR). */
export const ASK_FOR_A_PLAN = 'To start a development plan for this move, ask your manager or HR.'

/** Which StatusBadge variant a label wears. Only "Ready now" is green, "Not enough information" is grey - never red: not knowing is not a failing. */
export function readinessVariant(key: string | null | undefined): 'active' | 'processing' | 'pending' | 'inactive' {
  if (key === 'ready') return 'active'
  if (key === 'close') return 'processing'
  if (key === 'developing') return 'pending'
  return 'inactive'
}

/** R4 automatic readiness variants. Older responses use the legacy helper above. */
export function automaticReadinessVariant(key: string | null | undefined): 'active' | 'processing' | 'pending' | 'inactive' {
  if (key === 'ready') return 'active'
  if (key === 'almost_ready') return 'processing'
  return 'pending'
}

/** The label to print: the server's own word, or the mirrored one for a key it sent without a label, or the safest one for a key this build has never heard of. */
export function readinessLabel(next: Pick<ExplorerNextRole, 'readiness' | 'label'>): string {
  const sent = (next.label ?? '').trim()
  if (sent) return sent

  return READINESS_LABELS[next.readiness as ReadinessKey] ?? READINESS_LABELS.not_enough_information
}

/* ---- the admin's side: how many requirements a step has ---- */

/** "5 requirements", "1 requirement", "No requirements yet" - or null when the server did not say (an older back end), so the screen draws nothing. */
export function requirementCountText(count: number | null | undefined): string | null {
  if (count === null || count === undefined || Number.isNaN(Number(count))) return null
  const n = Number(count)
  if (n <= 0) return 'No requirements yet'

  return n === 1 ? '1 requirement' : `${n} requirements`
}

/** The sentence under a path, from how many of its steps have none. Mirrors CareerReadiness::summarySentence word for word (a test pins both to the same literals). */
export function summarySentence(steps: number, without: number): string {
  if (steps <= 0) return 'This path has no steps yet.'
  if (without <= 0) return steps === 1 ? 'The only step has requirements.' : `All ${steps} steps have requirements.`
  if (steps === 1) return 'The only step has no requirements, so readiness cannot be measured for it.'

  return without === 1
    ? `1 of ${steps} steps has no requirements, so readiness cannot be measured for it.`
    : `${without} of ${steps} steps have no requirements, so readiness cannot be measured for them.`
}

/**
 * The same summary the server sends, for the editor, where the steps change as the admin picks roles. Null when ANY step's count is unknown (an older back end, or a role the
 * list does not hold): a sentence built from part of the steps would be wrong about the rest.
 */
export function summariseRequirementCounts(counts: Array<number | null | undefined>): RequirementsSummary | null {
  if (counts.some((count) => count === null || count === undefined)) return null
  const known = counts as number[]
  const withRequirements = known.filter((count) => count > 0).length

  return {
    steps: known.length,
    with_requirements: withRequirements,
    without_requirements: known.length - withRequirements,
    sentence: summarySentence(known.length, known.length - withRequirements),
  }
}

/** Where "Open Role Requirements" goes: the Competency Framework screen on its Role Requirements tab. The role rides in the address for the day that screen reads it. */
export function roleRequirementsDestination(role: { id?: number | null; name?: string | null }): RecordDestination {
  const params = new URLSearchParams({ tab: 'requirements' })
  if (role.id) params.set('role_id', String(role.id))
  if (role.name) params.set('role', role.name)

  return { accessLink: COMPETENCY_FRAMEWORK_ACCESS_LINK, query: `?${params.toString()}`, label: 'Open Role Requirements' }
}

/** The path this person can open, or null when their profile cannot see that screen (then there is no button at all). */
export function roleRequirementsHref(role: { id?: number | null; name?: string | null }, resolveAccessLink: (accessLink: string) => string): string | null {
  return recordHref(roleRequirementsDestination(role), resolveAccessLink)
}

/* ---- the person's side: the next step ---- */

export type NextRoleView =
  | { kind: 'none' }
  | { kind: 'off_path' }
  | { kind: 'no_next' }
  | { kind: 'reading'; next: ExplorerNextRole }

/**
 * What the next-step block draws for an explorer answer.
 *
 *   none       an older back end (no `on_path` key), or nobody is in scope (a generic explorer): draw nothing
 *   off_path   somebody is in scope and their job role is not a step of this path
 *   no_next    they are on the path and it is the last step (or the chain ends)
 *   reading    the next role and the reading of it
 */
export function nextRoleView(explorer: { employee_id?: number | null; on_path?: boolean | null; next_role?: ExplorerNextRole | null } | null | undefined): NextRoleView {
  if (!explorer || explorer.on_path === undefined || explorer.on_path === null || !explorer.employee_id) return { kind: 'none' }
  if (explorer.on_path === false) return { kind: 'off_path' }
  if (!explorer.next_role) return { kind: 'no_next' }

  return { kind: 'reading', next: explorer.next_role }
}

/** "2 of 5 requirements met". */
export function metLine(next: Pick<ExplorerNextRole, 'met_count' | 'requirement_count'>): string {
  const n = next.requirement_count
  return `${next.met_count} of ${n} ${n === 1 ? 'requirement' : 'requirements'} met`
}

/** "4 of 5 have a reading" - how much of the requirement anything was measured for. */
export function measuredLine(next: Pick<ExplorerNextRole, 'measured_count' | 'requirement_count'>): string {
  const n = next.requirement_count
  return `${next.measured_count} of ${n} ${next.measured_count === 1 ? 'has' : 'have'} a reading`
}

export interface RequirementRowView {
  key: string
  name: string
  /** The word on the chip. */
  status: string
  /** `short` is the only tone that is drawn as a shortfall; everything else is neutral. */
  tone: 'short' | 'neutral'
  /** Level against the bar, in words. */
  detail: string
  mandatory: boolean
}

/** One requirement that is not met, in the engine's words. A state this build has never heard of is made readable, never blank, and never drawn as a shortfall. */
export function requirementRow(row: NextRoleRequirement): RequirementRowView {
  const measured = formatPlanLevel(row.measured_level)
  const required = row.required_level === null || row.required_level === undefined ? null : String(row.required_level)

  let status: string
  if (row.state === 'gap') status = 'Gap'
  else if (row.state === 'unmeasured') status = 'Not assessed'
  else status = engineStateLabel(row.state) ?? row.state.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

  let detail: string
  if (measured !== null && required !== null) detail = `Level ${measured} against ${required}`
  else if (measured !== null) detail = `Level ${measured}; the role sets no level`
  else if (required !== null) detail = `Not assessed; the role needs ${required}`
  else detail = 'Not assessed'

  return { key: String(row.competency_id), name: row.competency_name, status, tone: row.state === 'gap' ? 'short' : 'neutral', detail, mandatory: !!row.is_mandatory }
}

/* ---- "Plan this move": the existing create-plan dialog, prefilled ---- */

export interface PlanPrefill {
  title: string
  employeeId: number
  careerPathId: number | null
  competencyId: number | null
  competencyName: string | null
  /**
   * The level the NEXT role asks of that competency (1-5), or null when the role states none. The server would otherwise record the person's CURRENT role's requirement as the plan's
   * target - which is nothing for a competency only the next role needs - and a plan with no target can never be closed by the capability (it would always need a manager's reason).
   */
  targetLevel: number | null
  objective: string
  /** `career_path` only when the step really came from a named path; otherwise null and the dialog sends what it always sends. */
  source: 'career_path' | null
}

const TITLE_MAX = 160

/**
 * What the create-plan dialog opens with for the next step of a path: the title, the person, the path, the competency of the FIRST requirement that is not met (the server lists the
 * worst first), and an objective that says which move it is and what the reading was. The person decides what to keep: nothing here is saved until they press Create.
 */
export function planPrefill(next: ExplorerNextRole, context: { employeeId: number; currentRole?: string | null; pathName?: string | null }): PlanPrefill {
  const first = next.not_met[0] ?? null
  const from = context.currentRole ? ` from ${context.currentRole}` : ''
  const on = context.pathName ? ` on the ${context.pathName}` : ''

  return {
    title: `Move to ${next.jobrole}`.slice(0, TITLE_MAX),
    employeeId: context.employeeId,
    careerPathId: next.career_path_id ?? null,
    competencyId: first ? first.competency_id : null,
    competencyName: first ? first.competency_name : null,
    targetLevel: first && Number.isInteger(first.required_level) && Number(first.required_level) >= 1 && Number(first.required_level) <= 5 ? Number(first.required_level) : null,
    objective: `Prepare for the move${from} to ${next.jobrole}${on}. ${next.sentence}`.trim(),
    source: next.career_path_id ? 'career_path' : null,
  }
}

/** The plan form's picker must be able to show the prefilled competency even when its list does not hold it (an archived competency, a list still loading). */
export function withPrefillCompetency(offered: readonly OfferedCompetency[], prefill: Pick<PlanPrefill, 'competencyId' | 'competencyName'> | null | undefined): OfferedCompetency[] {
  if (!prefill || !prefill.competencyId || offered.some((c) => c.id === prefill.competencyId)) return [...offered]

  return [{ id: prefill.competencyId, name: prefill.competencyName || `Competency (id ${prefill.competencyId})` }, ...offered]
}

/**
 * The keys the prefill adds to a create beyond what the dialog sends by itself: the source (only when the move came from a named path) and the TARGET level (only when a competency
 * was prefilled and the next role states a level for it). The starting level is never sent: the server records the person's level today from the same roll-up the reading used.
 */
export function prefillOriginPayload(prefill: Pick<PlanPrefill, 'source' | 'competencyId' | 'targetLevel'> | null | undefined): Pick<DevelopmentPlanPayload, 'source' | 'target_level'> {
  if (!prefill) return {}

  return {
    ...(prefill.source ? { source: prefill.source } : {}),
    ...(prefill.competencyId && prefill.targetLevel ? { target_level: prefill.targetLevel } : {}),
  }
}

/** May this person start a plan from here? The route is for the plan managers (administrator, HR, reporting manager, department head). */
export function canStartPlan(role: Role | null | undefined): boolean {
  return profileActionRights(role).assignPlan
}
