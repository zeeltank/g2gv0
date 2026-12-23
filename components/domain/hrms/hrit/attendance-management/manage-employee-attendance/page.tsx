'use client'

import * as React from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { AlertTriangle, Check, Lock } from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { AttendanceCorrectionDialog } from '@/domain/hrms/hrit/attendance-management/shared/attendance-correction-dialog'
import { EmployeeAttendancePanel } from '@/domain/hrms/hrit/attendance-management/shared/employee-attendance-panel'
import { PageTabs, TabPanel } from '@/components/shared/scaffolds/page-tabs'
import { useAttendanceAdmin } from '@/hooks/use-attendance-admin'
import { useAuth } from '@/hooks/use-auth'
import { useOfficeHoursRequests } from '@/hooks/use-office-hours-requests'
import { ATTENDANCE_DESK_TAB_IDS, parseDeskTab, type AttendanceDeskTab } from '@/lib/hrms/shift-schedule'
import { HR_ADMIN_ROLES } from '@/types/role'
import type { AttendanceGridCell, AttendanceGridEmployee } from '@/services/hrms'
import type { ScheduleOverviewState } from '@/services/hrms/schedules'
import { AttendanceTab } from './attendance-tab'
import { HistoryTab } from './history-tab'
import { SchedulesTab } from './schedules-tab'
import { ShiftsTab } from './shifts-tab'

const TAB_LABEL: Record<AttendanceDeskTab, string> = {
  attendance: 'Attendance',
  shifts: 'Shifts',
  schedules: 'Schedules',
  history: 'History',
}

const SCHEDULE_STATES: readonly ScheduleOverviewState[] = ['all', 'unset', 'drift', 'custom', 'pending']

/**
 * Manage Employee Attendance: the HR desk for the working week.
 *
 * One home for four things that used to live in three places (Shift Master under Organisation, the
 * "Office hours" tab here, and the roster editor inside the Employee Directory):
 *
 *   Attendance  the month, everybody down and every day across; correct a punch
 *   Shifts      the patterns of the week the organisation runs
 *   Schedules   who is on which shift, who has none, who has drifted; requests; department defaults
 *   History     who changed whose day, from what, and why
 *
 * The tab is in the address (`?tab=shifts`), so a link opens the same tab and Back works. The old
 * Shift Master address and the retired "hours" tab both lead here.
 *
 * Attendance and History share ONE `useAttendanceAdmin`, because they hand a person to each other: the
 * panel opened from a grid cell can jump to that day's history, and a row of the history opens that
 * person's month. Corrections are rendered as siblings of the panel, not inside it: both are z-50 and
 * the dialog would be trapped beneath its own sheet.
 */
function Desk() {
  const { user } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const tab = parseDeskTab(searchParams.get('tab'))

  const setTab = React.useCallback(
    (next: string) => {
      const params = new URLSearchParams(searchParams.toString())
      if (next === 'attendance') params.delete('tab')
      else params.set('tab', next)
      // A filter that belongs to another tab must not follow the person to this one.
      if (next !== 'schedules') {
        params.delete('state')
        params.delete('shift')
      }
      const query = params.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    },
    [router, pathname, searchParams],
  )

  const admin = useAttendanceAdmin()
  const { employees, isSaving, correct, focusHistory, error, notice, setError, setNotice } = admin

  /*
   * Only the count, for the tab and for the Requests view. The queue itself (OfficeHoursProposals) owns
   * its own instance, because it needs the row list and `decide()`. For anyone who does not approve, the
   * endpoint 403s, `rows` stays empty and the count simply never appears (the server decides who sees it).
   */
  const requests = useOfficeHoursRequests()

  const [editing, setEditing] = React.useState<{
    employee: AttendanceGridEmployee
    date: string
    cell: AttendanceGridCell
  } | null>(null)

  /**
   * The employee whose month is open in the drill-down panel. It carries the display fields rather than a
   * user id alone, because the panel is also opened from the change history, where the grid row for that
   * employee may not be on the current page.
   */
  const [viewing, setViewing] = React.useState<{
    user_id: number
    name: string
    employee_code: string | null
    department_name: string | null
    has_roster?: boolean
    month: string
  } | null>(null)

  /** Bumped after a correction so the open panel refetches: the panel reads a different endpoint. */
  const [correctionNonce, setCorrectionNonce] = React.useState(0)

  /*
   * A hint, not the gate. The routes carry profile:admin,hr and the controllers check the subject's
   * organisation on top. This exists so somebody who reaches the URL gets an explanation instead of a desk
   * that fails with 403 and no reason.
   */
  const mayManage = !user || HR_ADMIN_ROLES.includes(user.role)

  if (user && !mayManage) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
        <div className="mb-5 flex size-14 items-center justify-center rounded-lg bg-destructive/10 text-destructive" aria-hidden="true">
          <Lock className="size-7" />
        </div>
        <h2 className="text-xl font-semibold text-foreground">Access Restricted</h2>
        <p className="mt-2 max-w-md text-pretty text-sm leading-relaxed text-muted-foreground">
          Changing another employee&apos;s attendance is limited to HR and Administrator roles. To correct your own, raise a
          regularisation request from Attendance Tracking.
        </p>
      </div>
    )
  }

  const openMonthOf = (employee: AttendanceGridEmployee, month: string) =>
    setViewing({
      user_id: employee.user_id,
      name: employee.name,
      employee_code: employee.employee_code,
      department_name: employee.department_name,
      has_roster: employee.has_roster,
      month,
    })

  const stateParam = searchParams.get('state')
  const initialState = SCHEDULE_STATES.includes(stateParam as ScheduleOverviewState) ? (stateParam as ScheduleOverviewState) : undefined

  // The count on Schedules is what is waiting for THIS person to decide, and only when there is something.
  const tabs = ATTENDANCE_DESK_TAB_IDS.map((id) => ({
    id,
    label: TAB_LABEL[id],
    count: id === 'schedules' && requests.rows.length > 0 ? requests.rows.length : null,
  }))
  const showStatus = tab === 'attendance' || tab === 'history'

  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-balance text-xl font-semibold tracking-tight text-foreground lg:text-2xl">Manage Employee Attendance</h1>

      <div className="print:hidden">
        <PageTabs tabs={tabs} active={tab} onChange={setTab} label="Attendance desk" idPrefix="mea" />
      </div>

      {/* The tabs' own headings (empty states, sections) sit one level below this, so the outline reads h1 then h2 then h3. */}
      <h2 className="sr-only">{TAB_LABEL[tab]}</h2>

      {showStatus && error && (
        <Alert variant="destructive" className="print:hidden">
          <AlertTriangle className="size-4" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>{error}</span>
            <Button variant="ghost" size="sm" onClick={() => setError(null)}>Dismiss</Button>
          </AlertDescription>
        </Alert>
      )}

      {showStatus && notice && (
        <Alert className="border-border bg-card print:hidden">
          <Check className="size-4 text-success" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span className="text-foreground">{notice}</span>
            <Button variant="ghost" size="sm" onClick={() => setNotice(null)}>Dismiss</Button>
          </AlertDescription>
        </Alert>
      )}

      <TabPanel id="attendance" active={tab} idPrefix="mea">
        <AttendanceTab
          admin={admin}
          onOpenEmployee={openMonthOf}
          onPick={(employee, date, cell) => setEditing({ employee, date, cell })}
          onGoToSchedules={() => setTab('schedules')}
        />
      </TabPanel>

      <TabPanel id="shifts" active={tab} idPrefix="mea">
        <ShiftsTab
          onOpenPeople={(shiftId) => {
            const params = new URLSearchParams(searchParams.toString())
            params.set('tab', 'schedules')
            params.set('shift', String(shiftId))
            router.replace(`${pathname}?${params.toString()}`, { scroll: false })
          }}
        />
      </TabPanel>

      <TabPanel id="schedules" active={tab} idPrefix="mea">
        <SchedulesTab
          requestCount={requests.rows.length}
          onRequestsChanged={() => void requests.refresh()}
          initialShiftId={searchParams.get('shift') ?? undefined}
          initialState={initialState}
        />
      </TabPanel>

      <TabPanel id="history" active={tab} idPrefix="mea">
        <HistoryTab
          admin={admin}
          employees={employees}
          onOpenEmployee={(userId, day) => {
            const row = employees.find((employee) => employee.user_id === userId)
            setViewing({
              user_id: userId,
              name: row?.name ?? admin.edits.find((entry) => entry.user_id === userId)?.employee_name ?? 'Employee',
              employee_code: row?.employee_code ?? null,
              department_name: row?.department_name ?? null,
              has_roster: row?.has_roster,
              month: day ? day.slice(0, 7) : admin.historyMonth,
            })
          }}
        />
      </TabPanel>

      {/*
        * The drill-down panel. `key={viewing.user_id}` is deliberate: the panel owns its own month, and
        * keying it means opening a different employee starts from the grid's month rather than inheriting
        * wherever you had paged to for the last one.
        */}
      {viewing && (
        <EmployeeAttendancePanel
          key={viewing.user_id}
          open
          onOpenChange={(open) => !open && setViewing(null)}
          userId={viewing.user_id}
          employeeName={viewing.name}
          employeeCode={viewing.employee_code}
          departmentName={viewing.department_name}
          hasRoster={viewing.has_roster}
          initialMonth={viewing.month}
          canCorrect={mayManage}
          reloadKey={correctionNonce}
          onCorrect={(date, cell) => {
            // The grid row may not be on this page (the panel can be opened from the history), so a
            // synthetic row carries what the dialog needs without pretending to be a full grid employee.
            setEditing({
              employee: {
                user_id: viewing.user_id,
                name: viewing.name,
                employee_code: viewing.employee_code,
                department_id: null,
                department_name: viewing.department_name,
                has_roster: viewing.has_roster ?? true,
                days: {},
              },
              date,
              cell: {
                status: cell.status as AttendanceGridCell['status'],
                in: cell.in,
                out: cell.out,
                duration: cell.duration,
                work_mode: cell.work_mode ?? null,
                edited: cell.edited ?? false,
                shift_in: cell.shift_in,
                shift_out: cell.shift_out,
              },
            })
          }}
          onOpenHistory={(date) => {
            focusHistory(viewing.user_id, date)
            setViewing(null)
            setTab('history')
          }}
        />
      )}

      {editing && (
        <AttendanceCorrectionDialog
          employeeName={editing.employee.name}
          hasRoster={editing.employee.has_roster}
          date={editing.date}
          cell={editing.cell}
          isSaving={isSaving}
          onClose={() => setEditing(null)}
          onSubmit={async (payload) => {
            const ok = await correct({ userId: editing.employee.user_id, day: editing.date, ...payload })
            if (ok) {
              setEditing(null)
              setCorrectionNonce((value) => value + 1)
            }
          }}
        />
      )}
    </div>
  )
}

export default function ManageEmployeeAttendancePage() {
  // `useSearchParams` needs a Suspense boundary above it.
  return (
    <React.Suspense fallback={<div className="flex flex-col gap-3" aria-busy="true"><Skeleton className="h-8 w-72" /><Skeleton className="h-10 w-full" /><Skeleton className="h-64 w-full" /></div>}>
      <Desk />
    </React.Suspense>
  )
}
