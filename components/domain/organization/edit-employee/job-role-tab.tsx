'use client'

/**
 * STUB written by the integrator on 23 Dec 2026 so the drawer shell compiles while Track D builds this tab.
 * Track D replaces this file whole. Contract: docs/organization-management/CONTRACT.md (hp_erp repository), section 7.
 */
import type { Employee } from '@/types/employee'
import type { EmployeeProfileFullResponse } from '@/services/organization/employee-profile-service'
import type { ReferenceData } from '@/services/organization/employee-directory'

export type JobRoleTabProps = {
  employee: Employee
  profileData: EmployeeProfileFullResponse | null
  referenceData: ReferenceData | null
  /** HR (admin or hr): isHrAdmin(role). */
  canEdit: boolean
  onNotice: (message: string) => void
  /** The shell reloads profileData and the list row. */
  onProfileChanged: () => Promise<void>
}

export function JobRoleTab(_props: JobRoleTabProps) {
  return <p className="text-sm text-muted-foreground">Job role</p>
}

export default JobRoleTab
