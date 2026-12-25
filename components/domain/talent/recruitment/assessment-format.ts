import type { AssessmentJobRoleApi, AssessmentStrategy, CandidateAssessmentCompetencyApi } from '@/types/recruitment'

/**
 * The words and the small decisions of Recruitment > Candidate assessments that are about the organisation's job roles and the competency result (Talent round 2, 25 Dec 2026), kept
 * out of the screens so each can be read and tested on its own.
 *
 * Nothing here claims what the server did not say: every answer of an older server (no `competency_count`, no `strategy`, no `fit_percent`) is "not known", and the screens draw nothing for it
 * rather than "none".
 */

/** Roles drawn in the picker at once. One organisation's library holds thousands; the rest is reached by typing, and the picker says how many it is not showing. */
export const ROLE_PICKER_LIMIT = 200

export const NO_DEPARTMENT = 'No department'

/** "5 competencies mapped", or null when the server did not say (an older server): then the screen says nothing instead of "none". */
export function competenciesMappedWords(count: number | null | undefined): string | null {
  if (count === null || count === undefined) return null
  if (count <= 0) return 'No competencies mapped'
  return count === 1 ? '1 competency mapped' : `${count} competencies mapped`
}

export interface RoleGuidance {
  /** 'warning' only where no exam can be written at all. */
  tone: 'info' | 'warning'
  text: string
}

export const GUIDE_COMPETENCY = "The exam is built from this role's competencies. Every question is tied to one of them, and the result shows how the candidate compares with what the role requires."
export const GUIDE_CATALOGUE_UNMAPPED = 'This role has no competencies mapped yet, so the exam is written from the skills catalogue. Map them in Role Requirements to anchor the exam on them.'
export const GUIDE_CATALOGUE_NO_SKILLS = "This role's competencies have no skills defined yet, so the exam is written from the skills catalogue."
export const GUIDE_NOTHING = 'This role has neither competencies nor a skills-catalogue link, so no exam can be written for it. Link it in the Capability Library or map its competencies in Role Requirements.'

/**
 * What the chosen role means for the exam, in one plain sentence, or null when the server did not say. The catalogue path is never presented as a lesser or blocked option: a role with no
 * competencies mapped is the usual case, and its exam is written from the skills catalogue.
 */
export function roleGuidance(role: AssessmentJobRoleApi | null | undefined): RoleGuidance | null {
  if (!role || role.competency_count === undefined || role.competency_count === null) return null
  const count = role.competency_count

  let strategy = role.strategy
  if (!strategy) {
    // a server that sends the counts but not the verdict: read it from what it did send
    if (count > 0) strategy = 'competency'
    else if (role.catalogue_linked === true) strategy = 'catalogue'
    else if (role.catalogue_linked === false) strategy = 'none'
    else return null
  }

  if (strategy === 'competency') return { tone: 'info', text: GUIDE_COMPETENCY }
  if (strategy === 'catalogue') return { tone: 'info', text: count > 0 ? GUIDE_CATALOGUE_NO_SKILLS : GUIDE_CATALOGUE_UNMAPPED }
  return { tone: 'warning', text: GUIDE_NOTHING }
}

export interface RoleGroup {
  department: string
  roles: AssessmentJobRoleApi[]
}

export interface RoleGroups {
  groups: RoleGroup[]
  /** Roles that match the search. */
  matched: number
  /** Roles drawn (at most `limit`). */
  shown: number
}

/**
 * The roles that match what was typed (role name or department, any case), grouped under their department: departments by name with "No department" last, roles by name inside. At most
 * `limit` roles are drawn; `matched` says how many there are, so a truncated list never reads as a missing role.
 */
export function groupRoles(roles: AssessmentJobRoleApi[], query: string, limit: number = ROLE_PICKER_LIMIT): RoleGroups {
  const needle = query.trim().toLowerCase()
  const matching = needle === ''
    ? roles
    : roles.filter((role) => role.jobrole.toLowerCase().includes(needle) || (role.department ?? '').toLowerCase().includes(needle))

  const departmentOf = (role: AssessmentJobRoleApi) => (role.department ?? '').trim() || NO_DEPARTMENT
  const ordered = [...matching].sort((a, b) => {
    const left = departmentOf(a)
    const right = departmentOf(b)
    if (left !== right) {
      if (left === NO_DEPARTMENT) return 1
      if (right === NO_DEPARTMENT) return -1
      return left.localeCompare(right)
    }
    return a.jobrole.localeCompare(b.jobrole)
  })

  const drawn = ordered.slice(0, Math.max(0, limit))
  const groups: RoleGroup[] = []
  for (const role of drawn) {
    const department = departmentOf(role)
    const last = groups[groups.length - 1]
    if (last && last.department === department) last.roles.push(role)
    else groups.push({ department, roles: [role] })
  }

  return { groups, matched: matching.length, shown: drawn.length }
}

/** What a template stands on today, for its card and for the Send dialog; null when the server did not say. */
export function templateStrategyLine(strategy: AssessmentStrategy | 'none' | null | undefined, competencyCount?: number | null): string | null {
  if (!strategy) return null
  if (strategy === 'competency') {
    if (!competencyCount || competencyCount <= 0) return "Built from the role's competencies"
    return competencyCount === 1 ? "Built from the role's 1 competency" : `Built from the role's ${competencyCount} competencies`
  }
  if (strategy === 'catalogue') return 'Built from the skills catalogue'
  return 'No exam can be written for this role yet. Map its competencies in Role Requirements or link it in the Capability Library.'
}

/** How many postings can use a template, so HR sees whether it can ever be matched. Null when the server did not say. */
export function postingsLine(count: number | null | undefined): string | null {
  if (count === null || count === undefined) return null
  if (count <= 0) return 'No posting uses this role, so candidates are not matched to this template automatically'
  return count === 1 ? '1 posting uses this role' : `${count} postings use this role`
}

/** The tooltip on the Fit column and the line beside the figure in the result. */
export const FIT_HELP = "How closely the candidate's competency levels match what the role requires"

/** "78%", or a dash when there is no fit (not decided yet, a paper written from the skills catalogue, or a server that does not send it). */
export function fitText(fit: number | null | undefined): string {
  return fit === null || fit === undefined || Number.isNaN(fit) ? '—' : `${Math.round(fit)}%`
}

/** "Showing 51-100 of 120", or null when there is nothing to show. */
export function pagerText(page: number, perPage: number, total: number, onThisPage: number): string | null {
  if (total <= 0 || onThisPage <= 0) return null
  const first = (page - 1) * perPage + 1
  return `Showing ${first}-${first + onThisPage - 1} of ${total}`
}

export interface CompetencyReading {
  /** "Level 4, Proficient", or "Not measured yet". */
  levelText: string
  /** "The role needs level 4, Proficient", or "The role sets no required level". */
  requiredText: string
  /** The verdict in words, so the bar is never the only thing that says it. */
  verdict: 'Meets the requirement' | 'Below the requirement' | 'Not measured yet' | 'No required level'
  /** 0-100: how far along the five-level scale the candidate is, and where the required level sits. Null when there is nothing to draw. */
  levelWidth: number | null
  requiredMarker: number | null
}

const SCALE_TOP = 5

function levelWithWord(level: number, names: Record<number, string>): string {
  const word = names[level]
  return word ? `level ${level}, ${word}` : `level ${level}`
}

/** One competency of a paper, in words and in positions on the 1 to 5 scale. The levels' words are the organisation's own (useProficiencyNames). */
export function competencyReading(competency: CandidateAssessmentCompetencyApi, names: Record<number, string>): CompetencyReading {
  const { level, required_level: required } = competency
  const hasRequired = required !== null && required !== undefined && required > 0

  const levelText = level === null || level === undefined ? 'Not measured yet' : levelWithWord(level, names).replace(/^l/, 'L')
  const requiredText = hasRequired ? `The role needs ${levelWithWord(required as number, names)}` : 'The role sets no required level'

  let verdict: CompetencyReading['verdict']
  if (level === null || level === undefined) verdict = 'Not measured yet'
  else if (!hasRequired) verdict = 'No required level'
  else verdict = level >= (required as number) ? 'Meets the requirement' : 'Below the requirement'

  return {
    levelText,
    requiredText,
    verdict,
    levelWidth: level === null || level === undefined ? null : Math.max(0, Math.min(100, (level / SCALE_TOP) * 100)),
    requiredMarker: hasRequired ? Math.max(0, Math.min(100, ((required as number) / SCALE_TOP) * 100)) : null,
  }
}
