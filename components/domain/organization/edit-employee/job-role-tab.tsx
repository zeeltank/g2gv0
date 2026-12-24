'use client'

/**
 * The Job role tab of the employee drawer (Organisation Management, 23 Dec 2026; docs/organization-management/CONTRACT.md, section 7).
 *
 * Two parts, one inner tab each: "Role and tasks" (the role, what it is responsible for, and its tasks with this person's readiness) and "Level of responsibility" (where this
 * person's work sits on the seven-level scale, and the responsibilities written down for them). Each part reads what it needs when it is opened; the drawer's body is the only
 * thing that scrolls.
 */
import { useState } from 'react'
import { PageTabs, TabPanel, type PageTab } from '@/components/shared/scaffolds/page-tabs'
import type { Employee } from '@/types/employee'
import type { EmployeeProfileFullResponse } from '@/services/organization/employee-profile-service'
import type { ReferenceData } from '@/services/organization/employee-directory'
import { LevelOfResponsibility } from './job-role/level-of-responsibility'
import { RoleAndTasks } from './job-role/role-and-tasks'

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

const PARTS: readonly PageTab[] = [
  { id: 'role', label: 'Role and tasks' },
  { id: 'level', label: 'Level of responsibility' },
]

export function JobRoleTab({ employee, profileData, referenceData, canEdit, onNotice, onProfileChanged }: JobRoleTabProps) {
  const [part, setPart] = useState('role')

  return (
    <div className="space-y-6">
      <PageTabs tabs={PARTS} active={part} onChange={setPart} label="Job role sections" idPrefix="job-role" />

      <TabPanel id="role" active={part} idPrefix="job-role">
        <RoleAndTasks employee={employee} profileData={profileData} referenceData={referenceData} />
      </TabPanel>

      <TabPanel id="level" active={part} idPrefix="job-role">
        <LevelOfResponsibility key={String(employee.id)} employee={employee} canEdit={canEdit} onNotice={onNotice} onProfileChanged={onProfileChanged} />
      </TabPanel>
    </div>
  )
}

export default JobRoleTab
