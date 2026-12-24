'use client'

/**
 * The Skills and competencies tab of the employee drawer (Organisation Management, 23 Dec 2026; docs/organization-management/CONTRACT.md, section 7).
 *
 * Two parts, one inner tab each: "Competencies" (how the person measures up against what the role requires, from the one competency answer of the server) and "Skills" (what the
 * role needs and the level the person has reached in each). Each part reads what it needs when it is opened; the drawer's body is the only thing that scrolls.
 */
import { useState } from 'react'
import { PageTabs, TabPanel, type PageTab } from '@/components/shared/scaffolds/page-tabs'
import type { Employee } from '@/types/employee'
import type { EmployeeProfileFullResponse } from '@/services/organization/employee-profile-service'
import { CompetenciesSection } from './competencies/competencies-section'
import { roleOf } from './job-role/role-model'
import { SkillsTab } from './skills-tab'

export type SkillsCompetenciesTabProps = {
  employee: Employee
  profileData: EmployeeProfileFullResponse | null
  /** HR (admin or hr): isHrAdmin(role). */
  canEdit: boolean
  /** isHrAdmin(role): links to the Library editors. */
  canEditDefinition: boolean
  onNotice: (message: string) => void
  onProfileChanged: () => Promise<void>
}

const PARTS: readonly PageTab[] = [
  { id: 'competencies', label: 'Competencies' },
  { id: 'skills', label: 'Skills' },
]

export function SkillsCompetenciesTab({ employee, profileData, canEdit, canEditDefinition, onNotice, onProfileChanged }: SkillsCompetenciesTabProps) {
  const [part, setPart] = useState('competencies')
  const { hasRole } = roleOf(employee, profileData, null)

  return (
    <div className="space-y-6">
      <PageTabs tabs={PARTS} active={part} onChange={setPart} label="Skills and competencies sections" idPrefix="skills" />

      <TabPanel id="competencies" active={part} idPrefix="skills">
        <CompetenciesSection key={String(employee.id)} employee={employee} hasRole={hasRole} canEdit={canEdit} canEditDefinition={canEditDefinition} onNotice={onNotice} />
      </TabPanel>

      <TabPanel id="skills" active={part} idPrefix="skills">
        <SkillsTab key={String(employee.id)} employee={employee} profileData={profileData} hasRole={hasRole} canEdit={canEdit} onNotice={onNotice} onProfileChanged={onProfileChanged} />
      </TabPanel>
    </div>
  )
}

export default SkillsCompetenciesTab
