'use client'

/**
 * The Job role tab of the employee drawer (Organisation Management, 23 Dec 2026; docs/organization-management/CONTRACT.md, section 7).
 *
 * Two parts, one inner tab each: "Role and tasks" (a job role card with four numbers, the role's responsibilities, and one card for each critical work function with its tasks and
 * this person's readiness) and "Level of responsibility" (the current level with a seven-step meter, the seven levels, and the responsibilities written down for the person). Both
 * are drawn from the same few cards (job-role/cards.tsx) and every fold starts closed. Each part reads what it needs when it is opened; the drawer's body is the only thing that
 * scrolls.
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
    <div className="space-y-5">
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
