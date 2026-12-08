import type { CapabilityEvidence, CapabilityHealth } from '@/services/competency/command-center'

/**
 * THE RULES BEHIND THE ADMIN DASHBOARD'S THREE QUESTIONS (DA2, mock-up A "three questions").
 *
 *   1  Are we ready?          readiness()      one plain figure and the sentence under it
 *   2  Can I trust it?        trustChip()      how far the numbers rest on people rating themselves
 *   3  What should I do next? nextActions()    up to three actions, each with ONE condition, or none
 *
 * Pure: no screen, no request, no arithmetic on a rating. Every figure is a count the server already gave (CapabilityCoverage); the only sums here are "more than half" and a
 * percentage of a count, shown beside that count. The screen (cm-command-center-view.tsx, with lib/competency/dashboard-figures.ts) draws what these return and opens the screen an action names through the dashboard's own
 * onOpen mapping, so a profile that cannot see the target is told so instead of being dropped somewhere unrelated.
 *
 * Copy: sentence case, no exclamation marks, the owner's words (requirement levels, self-ratings, a course), singular and plural agreeing.
 */

const nf = (n: number) => n.toLocaleString()

export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/* ---- 1 Are we ready? ---- */

export interface Readiness {
  /** The big figure: "0 of 5". */
  figure: string
  /** What the figure counts. */
  label: string
  /** 0-100, how much of the bar is filled. */
  percent: number
  /** The sentences under the bar: who can be assessed, which roles state no levels, who has no role. */
  lines: string[]
}

export function readiness(h: CapabilityHealth): Readiness {
  const { people, roles, diagnostics } = h
  const assessable = people.assessable
  const lines = [`${nf(assessable)} of ${nf(people.in_scope)} people can be assessed today.`]

  const rolesWithoutLevels = diagnostics.roles_in_use_without_requirements
  if (rolesWithoutLevels > 0) {
    lines.push(`${nf(rolesWithoutLevels)} of ${nf(roles.in_use)} job ${plural(roles.in_use, 'role', 'roles')} in use ${plural(rolesWithoutLevels, 'has', 'have')} no requirement levels yet.`)
  }
  if (diagnostics.people_without_role > 0) {
    lines.push(`${nf(diagnostics.people_without_role)} ${plural(diagnostics.people_without_role, 'person has', 'people have')} no job role, so they cannot be assessed.`)
  }

  return {
    figure: assessable > 0 ? `${nf(people.meeting_all)} of ${nf(assessable)}` : '0',
    label: assessable > 0 ? 'assessed people meet every requirement' : 'people can be assessed yet',
    percent: assessable > 0 ? Math.round((people.meeting_all / assessable) * 100) : 0,
    lines,
  }
}

/* ---- 2 Can I trust it? ---- */

/** More than half of the ratings behind the figures were given by the person themselves. Exactly half is not a majority. */
export function selfRatingsAreMajority(e: CapabilityEvidence): boolean {
  return e.ratings > 0 && e.self_reported * 2 > e.ratings
}

export type TrustTone = 'none' | 'needs-checking' | 'mostly-verified' | 'split'

export interface TrustChip {
  tone: TrustTone
  label: string
}

/** The chip on the trust card. "Needs checking" is the only one that asks for something; the others describe. */
export function trustChip(e: CapabilityEvidence): TrustChip {
  if (e.ratings === 0) return { tone: 'none', label: 'No ratings yet' }
  if (selfRatingsAreMajority(e)) return { tone: 'needs-checking', label: 'Needs checking' }
  if (e.assessor_rated * 2 > e.ratings) return { tone: 'mostly-verified', label: 'Mostly verified' }
  return { tone: 'split', label: 'Evenly split' }
}

/* ---- 3 What should I do next? ---- */

/** The three screens an action can open (the screen maps each to its access link, so the rights check stays in one place). */
export type ActionTarget = 'requirements' | 'assessments' | 'gapInbox'

export type NextActionKey = 'levels' | 'measure' | 'verify' | 'course'

export interface NextAction {
  key: NextActionKey
  title: string
  /** One sentence saying why, with the count. */
  why: string
  to: ActionTarget
  /** The button. */
  label: string
}

const MOST_ACTIONS = 3

/**
 * Up to three actions, in this order, each present only when its own condition is true. An empty list is the honest "nothing needs your attention".
 *
 *   levels   a job role in use states no requirement levels, or a requirement has no level      -> Role Requirements
 *   measure  nobody who can be assessed has been rated at all                                    -> Assessments
 *   verify   MORE than half of the ratings are the person's own                                  -> Assessments
 *   course   one of the biggest gaps has no course that teaches it                               -> Gap Inbox
 *
 * `measure` and `verify` cannot both be true (the first needs no ratings, the second some), so the three-action cap is never what hides one.
 */
export function nextActions(h: CapabilityHealth): NextAction[] {
  const actions: NextAction[] = []
  const { diagnostics, people, evidence, top_gaps: gaps } = h

  // 1 requirement levels
  const rolesWithoutLevels = diagnostics.roles_in_use_without_requirements
  const requirementsWithoutLevel = diagnostics.requirements_without_level
  if (rolesWithoutLevels > 0 || requirementsWithoutLevel > 0) {
    const why: string[] = []
    if (rolesWithoutLevels > 0) {
      // people who hold a role but cannot be assessed: everyone with a role, minus those who can
      const stuck = Math.max(0, people.in_scope - diagnostics.people_without_role - people.assessable)
      const those = plural(rolesWithoutLevels, 'this role', 'these roles')
      const have = plural(rolesWithoutLevels, 'it has', 'they have')
      why.push(
        stuck > 0
          ? `${nf(stuck)} ${plural(stuck, 'person holds', 'people hold')} ${those} and cannot be assessed until ${have} target levels.`
          : `Nobody in ${plural(rolesWithoutLevels, 'that role', 'those roles')} can be assessed until ${have} target levels.`,
      )
    }
    if (requirementsWithoutLevel > 0) {
      why.push(
        `${nf(requirementsWithoutLevel)} role ${plural(requirementsWithoutLevel, 'requirement has', 'requirements have')} no required level. ${plural(requirementsWithoutLevel, 'It is', 'They are')} not counted as met.`,
      )
    }
    actions.push({
      key: 'levels',
      title: rolesWithoutLevels > 0
        ? `Set requirement levels for ${nf(rolesWithoutLevels)} job ${plural(rolesWithoutLevels, 'role', 'roles')}`
        : `Set levels on ${nf(requirementsWithoutLevel)} role ${plural(requirementsWithoutLevel, 'requirement', 'requirements')}`,
      why: why.join(' '),
      to: 'requirements',
      label: 'Open Role Requirements',
    })
  }

  // 2 nobody rated yet: start rating (never "verify" something that does not exist)
  if (evidence.ratings === 0 && people.assessable > 0) {
    actions.push({
      key: 'measure',
      title: `Start rating the ${plural(people.assessable, 'person who can', 'people who can')} be assessed`,
      why: 'No ratings are on record for these people yet, so nobody can be measured.',
      to: 'assessments',
      label: 'Open Assessments',
    })
  }

  // 3 more than half of the ratings are the person's own
  if (selfRatingsAreMajority(evidence)) {
    const alone = h.engine?.self_rating_is_unverified ? (h.requirements.unverified ?? 0) : 0
    actions.push({
      key: 'verify',
      title: `Verify ${nf(evidence.self_reported)} self-${plural(evidence.self_reported, 'rating', 'ratings')}`,
      why: `More than half of the ratings were given by the person themselves.${alone > 0 ? ` ${nf(alone)} ${plural(alone, 'requirement rests', 'requirements rest')} on a self-rating alone.` : ''}`,
      to: 'assessments',
      label: 'Open Assessments',
    })
  }

  // 4 a big gap with no course to close it
  const withoutCourse = gaps.filter((g) => !g.has_course)
  if (withoutCourse.length > 0) {
    const first = withoutCourse[0]
    const others = withoutCourse.length - 1
    actions.push({
      key: 'course',
      title: `Link a course to ${first.name}`,
      why: `${nf(first.people_below)} ${plural(first.people_below, 'person is', 'people are')} below the level and no course teaches it.${others > 0 ? ` ${nf(others)} more of the biggest gaps ${plural(others, 'has', 'have')} no course either.` : ''}`,
      to: 'gapInbox',
      label: 'Open Gap Inbox',
    })
  }

  return actions.slice(0, MOST_ACTIONS)
}
