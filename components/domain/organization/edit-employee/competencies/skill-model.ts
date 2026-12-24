/**
 * The skills list of the Skills part, made from the two lists of the edit payload: the skills the job role needs (`jobroleSkills`) and the levels the person was given
 * (`userRatedSkills`). One list: a skill the role needs, with what it needs and what the person has; then any skill the person was rated in that the role does not list.
 * Pure, so each rule is proved without a screen (lib/organization/employee-competencies-model.test.ts).
 */
import type { EmployeeProfileFullResponse } from '@/services/organization/employee-profile-service'

export type SkillRow = {
  /** Stable key of the row. */
  key: string
  /** The skills library id the level is saved under; null for a role skill that matches nothing in the library (it cannot be rated). */
  skillId: number | null
  title: string
  category: string
  /** The level the role needs (1 to 5), or null when the role says none or the skill is not one of the role's. */
  needed: number | null
  /** The level the person has (1 to 5), or null when not rated. */
  own: number | null
  /** True when the role lists this skill. */
  listed: boolean
}

/** A level as a whole number from 1 to 5, or null. The server writes the same column as a number or as text. */
export function levelNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isInteger(number) && number >= 1 && number <= 5 ? number : null
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

export function skillRows(profileData: Pick<EmployeeProfileFullResponse, 'jobroleSkills' | 'userRatedSkills'> | null | undefined): SkillRow[] {
  const rated = new Map<number, number | null>()
  for (const row of profileData?.userRatedSkills ?? []) {
    const id = Number(row?.skill_id)
    if (Number.isInteger(id) && id > 0) rated.set(id, levelNumber(row.skill_level))
  }

  const rows: SkillRow[] = []
  const seen = new Set<number>()

  for (const skill of profileData?.jobroleSkills ?? []) {
    const id = Number(skill?.skill_id)
    const skillId = Number.isInteger(id) && id > 0 ? id : null
    if (skillId !== null) {
      if (seen.has(skillId)) continue
      seen.add(skillId)
    }
    rows.push({
      key: skillId !== null ? `skill-${skillId}` : `role-${skill?.jobrole_skill_id ?? rows.length}`,
      skillId,
      title: text(skill?.title) || text(skill?.skill) || 'Skill',
      category: text(skill?.category),
      needed: levelNumber(skill?.proficiency_level),
      own: skillId !== null ? rated.get(skillId) ?? null : null,
      listed: true,
    })
  }

  for (const row of profileData?.userRatedSkills ?? []) {
    const id = Number(row?.skill_id)
    const own = levelNumber(row?.skill_level)
    if (!Number.isInteger(id) || id <= 0 || seen.has(id) || own === null) continue
    seen.add(id)
    rows.push({ key: `skill-${id}`, skillId: id, title: text(row.title) || 'Skill', category: text(row.category), needed: null, own, listed: false })
  }

  return rows
}
