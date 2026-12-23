'use client'

/**
 * STUB written by the integrator on 23 Dec 2026 so the drawer shell compiles while Track D builds this tab.
 * Track D replaces this file whole. Contract: docs/organization-management/CONTRACT.md (hp_erp repository), section 7.
 */
import type { Employee } from '@/types/employee'
import type { EmployeeProfileFullResponse } from '@/services/organization/employee-profile-service'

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

export function SkillsCompetenciesTab(_props: SkillsCompetenciesTabProps) {
  return <p className="text-sm text-muted-foreground">Skills and competencies</p>
}

export default SkillsCompetenciesTab
