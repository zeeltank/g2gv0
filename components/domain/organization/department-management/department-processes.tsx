'use client'

import { useState } from 'react'
import { ArrowLeft } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ProcessHub, ProcessWorkspace } from '@/components/domain/process'
import type { Department } from '@/lib/gtg-org-data'

/**
 * A department's Processes section: the same table and the same workspace as the Process builder in Platform Services, filtered to this department's own processes.
 *
 * Opening a process shows its workspace in place of the list, so nothing takes the person away from the department's page; "All processes" brings the list back. A copy
 * made here opens here too. (Starting a run opens the run's own page, which every person who holds a step of it can reach.)
 */
export function DepartmentProcesses({ department, canManage }: { department: Department; canManage: boolean }) {
  const [openId, setOpenId] = useState<number | null>(null)
  const departmentId = Number(department.id)

  return (
    <div className="h-full overflow-y-auto px-4 py-4">
      {openId === null ? (
        <ProcessHub scope="department" departmentId={departmentId} canManage={canManage} onOpen={setOpenId} />
      ) : (
        <div className="space-y-4">
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpenId(null)}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            All processes
          </Button>
          <ProcessWorkspace
            processId={openId}
            scope="department"
            departmentId={departmentId}
            canManage={canManage}
            onBack={() => setOpenId(null)}
            onOpenProcess={setOpenId}
          />
        </div>
      )}
    </div>
  )
}
