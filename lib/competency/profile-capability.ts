import type { CompetencyGap, CompetencyGapRow, MandatoryItemBelow } from '../../services/competency/gap'
import { engineStateLabel } from './engine-state'

/**
 * WHAT THE EMPLOYEE PROFILE SHOWS FOR A PERSON'S REQUIRED COMPETENCIES (QF8, 5 Dec 2026; owner point 20, gap GAP3).
 *
 * The "Competency Ratings" grid and the summary card used to read the OLD skill matrix (`s_skill_matrix`, matched to the role by NAME). For the active tenant-6 people that
 * matrix is empty, so the card said "Overall Competency Score 0 / 5" right under a panel that said "12 of 12 rated". Where it did have rows it used the opposite sign to
 * My Capability: "+1" meant ahead, while My Capability's "gap 1" means behind.
 *
 * Now both screens read the same endpoint (`GET /competency/gap`), and this file only decides how to word it:
 *
 *   loading / error / no-role / gated  -> its own kind, no numbers, never "0" and never "met"
 *   no-requirements                    -> the role has no requirements; nothing to compare
 *   ready                              -> one row per requirement: Met / Below target / Not rated yet, and counts of each
 *
 * NO ARITHMETIC ON LEVELS (the rule `services/competency/gap.ts` states): every level arrives already rolled up by the server and is only printed. The only numbers made
 * here are COUNTS of rows in each state. A gap is printed as "0.73 short" - always positive, always "behind" - so there is no signed number to misread.
 * Pure, so every state is tested without mounting the screen.
 */
export type GapLoad =
  | { status: 'loading' }
  | { status: 'error'; message?: string }
  | { status: 'no-role' }
  | { status: 'gated'; message: string }
  | { status: 'ready'; gap: CompetencyGap | null | undefined }

/**
 * `not-confirmed` (FO1d) is every state that is neither met, nor short, nor "nobody has rated it": `no_target`, `unverified`, `stale` once an organisation turns an engine switch on, and
 * - so that this screen can never call a state it has not heard of "met" - any other. It is counted on its own and never as met.
 */
export type RequirementStatus = 'met' | 'below' | 'not-rated' | 'not-confirmed'

export interface RequirementRowView {
  competencyId: number
  name: string
  isMandatory: boolean
  required: number
  status: RequirementStatus
  statusLabel: 'Met' | 'Below target' | 'Not rated yet' | 'No target' | 'Unverified' | 'Stale: re-check first' | 'Not confirmed'
  /** The measured level as the server sent it, or "Not rated". Never "0" for a requirement nobody has rated. */
  currentText: string
  /** "0.73 short" when below target, otherwise an em dash. */
  gapText: string
  /** 0–100: how much of the competency's items speak for the level (formatting of the server's 0–1 coverage). */
  ratedPercent: number
}

export type ProfileCapability =
  | { kind: 'loading' }
  | { kind: 'error'; message: string | null }
  | { kind: 'no-role' }
  | { kind: 'gated'; message: string }
  | { kind: 'no-requirements' }
  | {
      kind: 'ready'
      total: number
      met: number
      below: number
      notRated: number
      /** FO1d: requirements the engine will not call met or short yet (no target, unverified, stale). 0 while every switch is off. */
      notConfirmed: number
      /** Whole-percent share of the requirements in each state, for the sidebar bars (a share of COUNTS, not of levels). */
      shares: { met: number; below: number; notRated: number }
      rows: RequirementRowView[]
      mandatoryBelow: MandatoryItemBelow[]
    }

const STATUS_LABEL: Record<RequirementStatus, RequirementRowView['statusLabel']> = {
  met: 'Met',
  below: 'Below target',
  'not-rated': 'Not rated yet',
  'not-confirmed': 'Not confirmed',
}

function statusOf(row: CompetencyGapRow): RequirementStatus {
  if (row.state === 'met') return 'met'
  if (row.state === 'gap') return 'below'
  if (row.state === 'unmeasured') return 'not-rated'
  // no_target, unverified, stale - and a state this build has never heard of: never a pass
  return 'not-confirmed'
}

function rowView(row: CompetencyGapRow): RequirementRowView {
  const status = statusOf(row)
  return {
    competencyId: row.competency_id,
    name: row.competency_name,
    isMandatory: row.is_mandatory,
    required: row.required_proficiency,
    status,
    statusLabel: (engineStateLabel(row.state) as RequirementRowView['statusLabel'] | null) ?? STATUS_LABEL[status],
    currentText: status === 'not-rated' || row.measured_level === null ? 'Not rated' : String(row.measured_level),
    gapText: status === 'below' && row.gap !== null ? `${row.gap} short` : '—',
    ratedPercent: Math.round((row.coverage ?? 0) * 100),
  }
}

export function profileCapabilityFor(load: GapLoad): ProfileCapability {
  if (load.status === 'loading') return { kind: 'loading' }
  if (load.status === 'error') return { kind: 'error', message: load.message ?? null }
  if (load.status === 'no-role') return { kind: 'no-role' }
  if (load.status === 'gated') return { kind: 'gated', message: load.message }

  const rowsIn = load.gap?.competencies ?? []
  if (rowsIn.length === 0) return { kind: 'no-requirements' }

  const rows = rowsIn.map(rowView)
  const met = rows.filter((r) => r.status === 'met').length
  const below = rows.filter((r) => r.status === 'below').length
  const notRated = rows.filter((r) => r.status === 'not-rated').length
  const notConfirmed = rows.filter((r) => r.status === 'not-confirmed').length
  const share = (n: number) => Math.round((n / rows.length) * 100)
  return {
    kind: 'ready',
    total: rows.length,
    met,
    below,
    notRated,
    notConfirmed,
    shares: { met: share(met), below: share(below), notRated: share(notRated) },
    rows,
    mandatoryBelow: load.gap?.mandatory_below_required ?? [],
  }
}

/** The summary card's headline and the share of the ring to fill. Counts only. */
export function capabilityHeadline(cap: ProfileCapability): { primary: string; caption: string; detail: string; ringFraction: number } {
  if (cap.kind === 'ready') {
    const parts: string[] = []
    if (cap.below > 0) parts.push(`${cap.below} below target`)
    if (cap.notRated > 0) parts.push(`${cap.notRated} not rated yet`)
    if (cap.notConfirmed > 0) parts.push(`${cap.notConfirmed} not confirmed`)
    return {
      primary: `${cap.met} of ${cap.total}`,
      caption: 'required competencies met',
      detail: parts.join(' · '),
      ringFraction: cap.met / cap.total,
    }
  }
  const caption: Record<Exclude<ProfileCapability['kind'], 'ready'>, string> = {
    loading: 'Loading…',
    error: 'Could not be loaded',
    'no-role': 'No job role set',
    gated: 'Waiting on a readiness gate',
    'no-requirements': 'No requirements defined for this role',
  }
  return { primary: '—', caption: caption[cap.kind], detail: '', ringFraction: 0 }
}
