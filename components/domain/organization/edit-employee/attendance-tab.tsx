'use client'

import { lazy, Suspense, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { AssignScheduleDialog } from '@/domain/hrms/hrit/attendance-management/manage-employee-attendance/assign-schedule-dialog'
import { ScheduleSummary } from '@/domain/hrms/hrit/attendance-management/manage-employee-attendance/schedule-summary'
import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { hrmsService } from '@/services/hrms'
import type { ReferenceData } from '@/services/organization/employee-directory'
import type { Shift } from '@/services/organization/shifts'
import type { DrawerEmployee } from './profile/employee-model'
import { PlainState, Purpose } from './profile/parts'
import { scheduleOf } from './profile/schedule-model'
import { currentMonth, statusOf } from './profile/shared'
import { useLoaded } from './profile/use-loaded'

// The month grid carries a calendar library: it is loaded only when somebody who may see it opens this tab.
const EmployeeAttendanceInline = lazy(() =>
  import('@/domain/hrms/hrit/attendance-management/shared/employee-attendance-inline').then((module) => ({ default: module.EmployeeAttendanceInline })),
)

/** The sentences for a month that cannot be shown to this person, by why. */
export const ATTENDANCE_REFUSED = 'Only HR and the person themselves can see attendance.'
export const ATTENDANCE_INACTIVE = 'Attendance is shown for active people.'

/**
 * Attendance: what the person is on (their shift or hours of their own) and how the month went. The month is read only here; a correction has one home, the HR attendance
 * desk. The one thing changed from this tab is the schedule, through the same dialog the Schedules screen uses.
 */
export function AttendanceTab({ employee, canEdit, referenceData, detailsLoaded, onScheduleChanged, onRetry }: {
  employee: DrawerEmployee
  canEdit: boolean
  referenceData: ReferenceData | null
  /** The person's details have been read once (so a schedule that is missing can be called missing). */
  detailsLoaded: boolean
  onScheduleChanged: (message: string) => Promise<void> | void
  /** Read the person's details again. */
  onRetry: () => void
}) {
  const { user } = useAuth()
  const employeeId = Number(employee.id)
  const name = String(employee.full_name ?? 'this person')
  const view = scheduleOf(employee)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogKey, setDialogKey] = useState(0)

  // The month's own answer says who may see it, in the server's words ("You may only view your own attendance", "Employee not found"). Those are asked here first, once, so
  // the tab can say it in a sentence of its own. The month component reads its own data after this answers.
  const access = useLoaded<'ok' | 'refused' | 'inactive'>(`attendance-access-${employeeId}`, async () => {
    try {
      await hrmsService.getEmployeeMonthlyAttendance(getLaravelContext(user), { userId: String(employeeId), month: currentMonth() })
      return 'ok'
    } catch (cause) {
      const status = statusOf(cause)
      return status === 403 ? 'refused' : status === 404 ? 'inactive' : 'ok'
    }
  })

  const assignableShifts: Shift[] = useMemo(
    () => (referenceData?.shifts ?? []).map((entry) => ({
      code: null, is_overnight: 0, break_minutes: 0, grace_minutes: 0, description: null, color: null, ...entry, status: 1,
    })),
    [referenceData],
  )

  const change = canEdit ? () => { setDialogKey((key) => key + 1); setDialogOpen(true) } : undefined

  return (
    <div className="space-y-5">
      <Purpose>Working hours, and how this month went.</Purpose>

      {view.known ? (
        <ScheduleSummary schedule={view.schedule} onChange={change} />
      ) : detailsLoaded ? (
        <PlainState tone="error" action={<Button type="button" variant="outline" size="sm" onClick={onRetry}>Try again</Button>}>
          The schedule could not be read.
        </PlainState>
      ) : (
        <div role="status"><span className="sr-only">Loading the schedule</span><Skeleton className="h-24 w-full" /></div>
      )}

      {access.state.status === 'loading' && <div role="status"><span className="sr-only">Loading the month</span><Skeleton className="h-[26rem] w-full" /></div>}
      {access.state.status === 'ready' && access.state.value === 'refused' && <PlainState>{ATTENDANCE_REFUSED}</PlainState>}
      {access.state.status === 'ready' && access.state.value === 'inactive' && <PlainState>{ATTENDANCE_INACTIVE}</PlainState>}
      {access.state.status === 'ready' && access.state.value === 'ok' && (
        <Suspense fallback={<div role="status"><span className="sr-only">Loading the month</span><Skeleton className="h-[26rem] w-full" /></div>}>
          {/* key: another person starts on this month, not on wherever the last one was paged to. `hasRoster` is not passed: the month's own answer says it. Read only: no `canCorrect`. */}
          <EmployeeAttendanceInline key={employeeId} userId={employeeId} employeeName={name} departmentName={employee.department_name} />
        </Suspense>
      )}

      {dialogOpen && (
        <AssignScheduleDialog
          key={`schedule-${employeeId}-${dialogKey}`}
          open
          onOpenChange={(next) => { if (!next) setDialogOpen(false) }}
          shifts={assignableShifts}
          initialShiftId={view.schedule.shiftId}
          people={[{ user_id: employeeId, name }]}
          customFor={view.known ? { user_id: employeeId, name, week: view.schedule.week } : undefined}
          onApplied={async (message) => { await onScheduleChanged(message) }}
        />
      )}
    </div>
  )
}
