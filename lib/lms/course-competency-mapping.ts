import type { CourseCompetency, CourseCompetencyInput } from '@/services/competency/course-competencies'

/** The complete mapping payload, including values that must survive a later save. */
export function mappingItems(rows: Pick<CourseCompetency, 'competency_id' | 'proficiency_level' | 'is_primary'>[]): CourseCompetencyInput[] {
  return rows.map((row) => ({
    competency_id: row.competency_id,
    proficiency_level: row.proficiency_level,
    is_primary: row.is_primary,
  }))
}

/** Apply one visible row edit without dropping the other rows' target levels. */
export function mappingWithChange(
  rows: CourseCompetency[],
  competencyId: number,
  change: Partial<Pick<CourseCompetency, 'proficiency_level' | 'is_primary'>>,
): CourseCompetencyInput[] {
  return mappingItems(rows.map((row) => row.competency_id === competencyId ? { ...row, ...change } : row))
}
