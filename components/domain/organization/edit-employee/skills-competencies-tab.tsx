'use client'

/**
 * The Capability tab of the employee drawer (Organisation Management; docs/organization-management/CONTRACT.md, section 7). It was "Skills and competencies" with an inner tab for
 * each; it is now one screen with no inner tabs: key figures, the level reached against the target, how the ratings changed over time, and the competencies. The Skills part is gone
 * (24 Dec 2026, owner). The file keeps its name and export so the drawer's shell and its tests still find it.
 *
 * It reads what it needs when it is opened; the drawer's body is the only thing that scrolls.
 */
import type { Employee } from '@/types/employee'
import type { EmployeeProfileFullResponse } from '@/services/organization/employee-profile-service'
import { CompetenciesSection } from './competencies/competencies-section'
import { roleOf } from './job-role/role-model'

export type SkillsCompetenciesTabProps = {
  employee: Employee
  /** Only used to know whether the person has a job role. */
  profileData: EmployeeProfileFullResponse | null
  /** HR (admin or hr): isHrAdmin(role). */
  canEdit: boolean
  /** isHrAdmin(role): links to the Library editors. */
  canEditDefinition: boolean
  onNotice: (message: string) => void
  /** Kept so the shell's props do not change; nothing on this tab changes the profile any more. */
  onProfileChanged?: () => Promise<void>
}

export function SkillsCompetenciesTab({ employee, profileData, canEdit, canEditDefinition, onNotice }: SkillsCompetenciesTabProps) {
  const { hasRole } = roleOf(employee, profileData, null)

  return <CompetenciesSection key={String(employee.id)} employee={employee} hasRole={hasRole} canEdit={canEdit} canEditDefinition={canEditDefinition} onNotice={onNotice} />
}

export default SkillsCompetenciesTab
