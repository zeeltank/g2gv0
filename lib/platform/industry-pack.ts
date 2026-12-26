import type {
  IndustryPackSummary,
  PackApplyResult,
  PackCollision,
  PackComponentKey,
} from '@/services/platform/organizations'

/**
 * INDUSTRY PACKS: the rules the two screens share (26 Dec 2026).
 *
 * The create form and the roster's "Industry pack" dialog both show a checklist of the pack's components, apply the ticked ones one request at a time and
 * report each one. Everything that can be decided without a screen lives here so it can be tested: which components exist and in what order, which one
 * needs which, what unticking does, what is sent, and the plain sentence for each outcome. The contract is hp_erp/Docs/industry-packs/API-CONTRACT.md.
 *
 * A component the pack has no content for is simply absent from the server's answer, and so absent here. Nothing in this file builds a sentence about a
 * missing component (the owner's ruling).
 */

export type PackComponentInfo = {
  key: PackComponentKey
  /** The label of the checkbox, as the contract gives it. */
  label: string
  /** The short name used inside a sentence. */
  short: string
  /** The one component that has to be added first. */
  needs: PackComponentKey | null
}

/** The nine components, in the order they are always shown and applied. */
export const PACK_COMPONENTS: readonly PackComponentInfo[] = [
  { key: 'departments', label: 'Departments', short: 'Departments', needs: null },
  { key: 'roles', label: 'Job roles', short: 'Job roles', needs: 'departments' },
  { key: 'tasks', label: 'Tasks of each job role', short: 'Tasks', needs: 'roles' },
  { key: 'skills', label: 'Skills (and which role needs which skill)', short: 'Skills', needs: null },
  { key: 'kasba', label: 'KASBA items (knowledge, ability, attitude, behaviour, skill)', short: 'KASBA items', needs: null },
  { key: 'competencies', label: 'Competencies (and which role needs which)', short: 'Competencies', needs: 'kasba' },
  { key: 'taxonomy', label: 'Competency groups and categories (and where each competency is filed)', short: 'Groups and categories', needs: 'competencies' },
  { key: 'frameworks', label: 'Frameworks (named sets of competencies)', short: 'Frameworks', needs: 'competencies' },
  { key: 'levels', label: 'Proficiency levels (the five-level scale and its descriptions)', short: 'Proficiency levels', needs: null },
]

const ORDER: readonly PackComponentKey[] = PACK_COMPONENTS.map((component) => component.key)

export const OTHER_INDUSTRY = 'Other'
export const OTHER_INDUSTRY_LABEL = 'Other / not listed'

export function componentInfo(key: PackComponentKey): PackComponentInfo {
  return PACK_COMPONENTS.find((component) => component.key === key) as PackComponentInfo
}

export function isPackComponentKey(value: unknown): value is PackComponentKey {
  return typeof value === 'string' && (ORDER as readonly string[]).includes(value)
}

/** The keys in the fixed order, once each, with anything unknown dropped. */
export function orderComponents(keys: readonly string[]): PackComponentKey[] {
  const wanted = new Set(keys)
  return ORDER.filter((key) => wanted.has(key))
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat('en-US').format(value)
}

function whole(value: unknown): number {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0
}

/**
 * The counts of a pack as `{ key: n }`, with only the components that have content.
 * PHP serialises an empty map as `[]`, not `{}`, so an array is read as "nothing offered".
 */
export function packCounts(counts: unknown): Partial<Record<PackComponentKey, number>> {
  if (!counts || typeof counts !== 'object' || Array.isArray(counts)) return {}

  const out: Partial<Record<PackComponentKey, number>> = {}
  for (const key of ORDER) {
    const count = whole((counts as Record<string, unknown>)[key])
    if (count > 0) out[key] = count
  }
  return out
}

/** Keeps a component only when what it needs is also kept or already held, so a tick the server would refuse is never offered. */
export function keepSatisfiable(keys: readonly string[], held: readonly PackComponentKey[] = []): PackComponentKey[] {
  const kept: PackComponentKey[] = []
  for (const key of orderComponents(keys)) {
    const need = componentInfo(key).needs
    if (need === null || kept.includes(need) || held.includes(need)) kept.push(key)
  }
  return kept
}

/** The components a pack offers for an empty organisation, in order. Empty when the industry offers nothing. */
export function offeredComponents(counts: unknown): PackComponentKey[] {
  return keepSatisfiable(Object.keys(packCounts(counts)))
}

/** A component is blocked while the one it needs is neither ticked nor already in the organisation. */
export function isBlocked(key: PackComponentKey, ticked: readonly PackComponentKey[], held: readonly PackComponentKey[] = []): boolean {
  const need = componentInfo(key).needs
  return need !== null && !ticked.includes(need) && !held.includes(need)
}

/**
 * Ticking or unticking one component. Unticking takes every component that needs it along (and theirs in turn).
 * Ticking does not bring the others back; a blocked component cannot be ticked at all.
 */
export function toggleComponent(
  ticked: readonly PackComponentKey[],
  key: PackComponentKey,
  on: boolean,
  held: readonly PackComponentKey[] = [],
): PackComponentKey[] {
  if (on) {
    if (isBlocked(key, ticked, held)) return orderComponents(ticked)
    return orderComponents([...ticked, key])
  }

  let next = orderComponents(ticked.filter((item) => item !== key))
  for (;;) {
    const stillAllowed = next.filter((item) => !isBlocked(item, next, held))
    if (stillAllowed.length === next.length) return next
    next = stillAllowed
  }
}

/** What is sent: the ticked components the pack offers, whose needs are met, in the fixed order. */
export function requestList(
  ticked: readonly PackComponentKey[],
  offered: readonly PackComponentKey[],
  held: readonly PackComponentKey[] = [],
): PackComponentKey[] {
  return keepSatisfiable(
    orderComponents(ticked).filter((key) => offered.includes(key)),
    held,
  )
}

/** "Departments (12), Job roles (152)" for the review row. */
export function packSummaryText(keys: readonly PackComponentKey[], counts: unknown): string {
  const known = packCounts(counts)
  return orderComponents(keys)
    .map((key) => {
      const count = known[key]
      return count ? `${componentInfo(key).short} (${formatCount(count)})` : componentInfo(key).short
    })
    .join(', ')
}

// ── Industries ─────────────────────────────────────────────────────────────

export function industryLabel(value: string): string {
  return value === OTHER_INDUSTRY ? OTHER_INDUSTRY_LABEL : value
}

/** The names of the list, optionally only those whose pack offers something. */
export function industryNames(packs: readonly IndustryPackSummary[], onlyWithContent: boolean): string[] {
  return packs
    .filter((pack) => typeof pack.industry === 'string' && pack.industry.trim() !== '')
    .filter((pack) => !onlyWithContent || offeredComponents(pack.components).length > 0)
    .map((pack) => pack.industry)
}

/**
 * The industries the product already serves on `GET /industries` (rows of `{ industries }`, one per department), as pack summaries that offer nothing.
 *
 * The create form falls back to this when the pack list cannot be read, for example while the back end that serves it is not yet deployed: the person still picks an industry
 * from the list instead of typing it, and no starter content is offered because none is known. Names are trimmed, repeated names (any case) are dropped, and the result is
 * alphabetical, the same order the pack list has.
 */
export function industriesFromList(rows: unknown): IndustryPackSummary[] {
  if (!Array.isArray(rows)) return []

  const seen = new Set<string>()
  const names: string[] = []

  for (const row of rows) {
    const value = (row as { industries?: unknown } | null)?.industries
    if (typeof value !== 'string') continue

    const name = value.trim()
    const key = name.toLowerCase()
    if (name === '' || seen.has(key)) continue

    seen.add(key)
    names.push(name)
  }

  return names
    .sort((a, b) => a.localeCompare(b))
    .map((industry) => ({ industry, pack_id: null, version: null, components: {} }))
}

/** The create form's dropdown: every industry of the list, then "Other / not listed". */
export function createIndustryOptions(packs: readonly IndustryPackSummary[]): { label: string; value: string }[] {
  return [
    ...industryNames(packs, false).map((name) => ({ label: name, value: name })),
    { label: OTHER_INDUSTRY_LABEL, value: OTHER_INDUSTRY },
  ]
}

/** The roster dialog's dropdown: only the industries that have something to add. */
export function packIndustryOptions(packs: readonly IndustryPackSummary[]): { label: string; value: string }[] {
  return industryNames(packs, true).map((name) => ({ label: name, value: name }))
}

/** The name from the list that an organisation's own industry text matches, or '' when it matches none. */
export function matchIndustry(current: string | null | undefined, names: readonly string[]): string {
  const wanted = (current ?? '').trim().toLowerCase()
  if (!wanted) return ''
  return names.find((name) => name.trim().toLowerCase() === wanted) ?? ''
}

// ── Applying, one component at a time ──────────────────────────────────────

export type PackStepStatus = 'waiting' | 'adding' | 'done' | 'failed'

export type PackStep = {
  key: PackComponentKey
  status: PackStepStatus
  created: number
  existing: number
  collisions: PackCollision[]
  collisionsTotal: number
  notes: string[]
  error: string | null
}

/** One waiting step per key, in the order given (the server's order after a create, the fixed order elsewhere). */
export function initialSteps(keys: readonly PackComponentKey[]): PackStep[] {
  const seen = new Set<PackComponentKey>()
  const steps: PackStep[] = []
  for (const key of keys) {
    if (!isPackComponentKey(key) || seen.has(key)) continue
    seen.add(key)
    steps.push({ key, status: 'waiting', created: 0, existing: 0, collisions: [], collisionsTotal: 0, notes: [], error: null })
  }
  return steps
}

export function markAdding(step: PackStep): PackStep {
  return { ...step, status: 'adding', error: null }
}

export function markWaiting(step: PackStep): PackStep {
  return { ...step, status: 'waiting', error: null }
}

export function failedStep(step: PackStep, message: string): PackStep {
  return { ...step, status: 'failed', error: message.trim() || 'The server did not say why.' }
}

/** The step after the server answered for it. The answer has to carry the component, or the step counts as failed. */
export function stepFromResult(step: PackStep, result: PackApplyResult | undefined): PackStep {
  if (!result) return failedStep(step, 'The server sent no answer for this part.')
  if (result.status === 'failed') return failedStep(step, result.error ?? '')

  const collisions = Array.isArray(result.collisions) ? result.collisions : []
  return {
    ...step,
    status: 'done',
    created: whole(result.created),
    existing: whole(result.existing),
    collisions,
    collisionsTotal: Math.max(whole(result.collisions_total), collisions.length),
    notes: Array.isArray(result.notes) ? result.notes.filter((note) => typeof note === 'string' && note.trim() !== '') : [],
    error: null,
  }
}

/** The result for a component out of an apply response; one request names one component, so a lone row is also taken. */
export function resultFor(results: readonly PackApplyResult[] | undefined, key: PackComponentKey): PackApplyResult | undefined {
  const rows = Array.isArray(results) ? results : []
  return rows.find((row) => row.component === key) ?? (rows.length === 1 ? rows[0] : undefined)
}

export function nextWaitingIndex(steps: readonly PackStep[]): number {
  return steps.findIndex((step) => step.status === 'waiting')
}

export type PackRunSummary = {
  total: number
  done: number
  failed: number
  waiting: number
  created: number
  collisions: number
}

export function summarise(steps: readonly PackStep[]): PackRunSummary {
  const summary: PackRunSummary = { total: steps.length, done: 0, failed: 0, waiting: 0, created: 0, collisions: 0 }
  for (const step of steps) {
    if (step.status === 'done') {
      summary.done += 1
      summary.created += step.created
      summary.collisions += step.collisionsTotal
    } else if (step.status === 'failed') summary.failed += 1
    else summary.waiting += 1
  }
  return summary
}

/** What the server's complaint is, in one sentence, for whichever field it came on. */
export function failureMessage(reason: unknown): string {
  if (reason && typeof reason === 'object') {
    const candidate = reason as { errors?: unknown; message?: unknown; detail?: unknown }

    if (candidate.errors && typeof candidate.errors === 'object') {
      const errors = candidate.errors as Record<string, unknown>
      for (const field of ['components', 'pack_components', 'industry']) {
        const messages = errors[field]
        if (Array.isArray(messages) && typeof messages[0] === 'string') return messages[0]
      }
      for (const messages of Object.values(errors)) {
        if (Array.isArray(messages) && typeof messages[0] === 'string') return messages[0]
      }
    }

    if (typeof candidate.message === 'string' && candidate.message.trim() !== '') {
      const detail = typeof candidate.detail === 'string' ? candidate.detail.trim() : ''
      return detail ? `${candidate.message} ${detail}` : candidate.message
    }
  }

  return 'The request did not go through.'
}

/** The field of the create form a 422 belongs to: both the contract's `components` and `pack_components` land under the starter-content card. */
export function errorFieldFor(field: string): string {
  return field === 'components' || field === 'pack_components' || field.startsWith('components.') || field.startsWith('pack_components.')
    ? 'pack_components'
    : field
}

// ── The sentences ──────────────────────────────────────────────────────────

/** What a finished step says beside its name. */
export function doneText(step: Pick<PackStep, 'created' | 'existing'>): string {
  if (step.created > 0) {
    return step.existing > 0
      ? `${formatCount(step.created)} added, ${formatCount(step.existing)} already there`
      : `${formatCount(step.created)} added`
  }
  if (step.existing > 0) return `Already added (${formatCount(step.existing)})`
  return 'Nothing to add'
}

export function collisionSentence(total: number): string {
  return total === 1
    ? '1 already existed with the same name and was left as it is.'
    : `${formatCount(total)} already existed with the same name and were left as they are.`
}

export function failureSentence(step: Pick<PackStep, 'key' | 'error'>): string {
  const message = (step.error ?? '').trim()
  const reason = message === '' ? '' : `: ${message}${/[.!?]$/.test(message) ? '' : '.'}`
  const stop = reason === '' ? '.' : ''
  return `${componentInfo(step.key).short} could not be added${reason}${stop} Everything before it is kept.`
}

// ── The preview (dry run) ──────────────────────────────────────────────────

function isFailed(result: PackApplyResult): boolean {
  return result.status === 'failed'
}

/** A component the preview would write rows for. */
export function isTickable(result: PackApplyResult): boolean {
  return !isFailed(result) && whole(result.created) > 0
}

/** The components of a preview, in order, whatever their state. */
export function previewComponents(results: readonly PackApplyResult[]): PackComponentKey[] {
  return orderComponents(results.map((result) => result.component))
}

/** Components that would add nothing and so cannot hold anything else back: what depends on them may go ahead. */
export function heldComponents(results: readonly PackApplyResult[]): PackComponentKey[] {
  return orderComponents(results.filter((result) => !isFailed(result) && whole(result.created) === 0).map((result) => result.component))
}

/** The ticks a preview starts with: everything that would add rows. */
export function defaultTicks(results: readonly PackApplyResult[]): PackComponentKey[] {
  return keepSatisfiable(
    results.filter(isTickable).map((result) => result.component),
    heldComponents(results),
  )
}

/** The count beside a preview row. */
export function previewText(result: PackApplyResult): string {
  if (isFailed(result)) return 'Could not be checked'
  const created = whole(result.created)
  if (created > 0) return `would add ${formatCount(created)}`
  return whole(result.existing) > 0 ? 'Already added' : 'Nothing to add'
}
