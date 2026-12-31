'use client'

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmployeeAvatar } from '@/components/domain/organization/employee-avatar'
import { PageTabs, TabPanel } from '@/components/shared/scaffolds/page-tabs'
import { RecordDrawer } from '@/components/shared/scaffolds/record-drawer'
import { useAuth } from '@/hooks/use-auth'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { getLaravelContext } from '@/lib/laravel-context'
import { isHrAdmin } from '@/types/role'
import type { Employee } from '@/types/employee'
import { employeeDirectoryService, type ReferenceData } from '@/services/organization/employee-directory'
import { fetchEmployeeProfile, type EmployeeProfileFullResponse } from '@/services/organization/employee-profile-service'
import { AddEmployeeSheet } from './employee-directory-parts/add-employee-sheet'
import { ExEmployeeBanner } from './employee-directory-parts/former-employee'
import { EmployeeTransferDialog } from './employee-transfer-dialog'
import { buildEmployee, type DirectoryRecord } from './edit-employee/profile/employee-model'
import { listsOf, roleLinks } from './edit-employee/profile/lists-model'
import { Loading } from './edit-employee/profile/parts'
import { ProfileTab } from './edit-employee/profile/profile-tab'
import { scheduleOf } from './edit-employee/profile/schedule-model'
import { sentenceOf } from './edit-employee/profile/shared'
import { useProfileDraft } from './edit-employee/profile/use-profile-draft'

// Every tab but the first is loaded when it is opened, not when the drawer is.
const AttendanceTab = lazy(() => import('@/domain/organization/edit-employee/attendance-tab').then((module) => ({ default: module.AttendanceTab })))
const DocumentsTab = lazy(() => import('@/domain/organization/edit-employee/documents-tab').then((module) => ({ default: module.DocumentsTab })))
const JobRoleTab = lazy(() => import('@/domain/organization/edit-employee/job-role-tab').then((module) => ({ default: module.JobRoleTab })))
const SkillsCompetenciesTab = lazy(() => import('@/domain/organization/edit-employee/skills-competencies-tab').then((module) => ({ default: module.SkillsCompetenciesTab })))
const CertificatesTab = lazy(() => import('@/domain/organization/edit-employee/certificates-tab').then((module) => ({ default: module.CertificatesTab })))
const HistoryTab = lazy(() => import('@/domain/organization/edit-employee/history-tab').then((module) => ({ default: module.HistoryTab })))

/** The drawer's tabs, in the order the person meets them (CONTRACT section 7). Seven, and no more. */
export const DRAWER_TABS = [
  { id: 'profile', label: 'Profile' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'documents', label: 'Documents' },
  { id: 'job-role', label: 'Job role' },
  { id: 'skills', label: 'Capability' },
  { id: 'certificates', label: 'Certificates' },
  { id: 'history', label: 'History' },
] as const

export type DrawerTabId = (typeof DRAWER_TABS)[number]['id']

/** The Document Library's address, as this person may open it: what the menu says, or null when it would only send them to the dashboard. */
const LIBRARY_ADDRESS = '/documents'

type EmployeeDirectorySheetsProps = {
  isAddSheetOpen: boolean
  onAddSheetOpenChange: (open: boolean) => void
  activeEmployee: Employee | null
  onCloseEmployeeSheet: () => void
  /** Departments, job roles, profiles, LOR levels and managers, loaded once by the list. */
  referenceData: ReferenceData | null
  /** Called after any write, so the list behind the drawer reflects it. */
  onEmployeeChanged: (message?: string) => void | Promise<void>
  /** Asks to restore this ex-employee's access (the screen asks first, then writes). Without it the banner of an ex-employee has no button. */
  onRestoreAccess?: (employee: Employee) => void
}

const TAB_LOADING = <Loading>Loading…</Loading>

/**
 * One person's record, in a drawer: who they are and what they are on at the top, seven tabs under it, and one scrolling body.
 *
 * The shell reads the person ONCE (the older edit payload and the directory's own record together) and builds the employee the tabs receive from them with `useMemo`, so a
 * list reload behind the drawer does not hand every tab a new object. The Profile's form lives here (`useProfileDraft`), not in the tab, so what was typed survives a look at
 * another tab and the drawer can ask before it is closed with something unsaved.
 */
function EmployeeOverviewSheet({
  employee: row,
  open,
  onOpenChange,
  referenceData,
  onEmployeeChanged,
  onRestoreAccess,
}: {
  employee: Employee
  open: boolean
  onOpenChange: (open: boolean) => void
  referenceData: ReferenceData | null
  onEmployeeChanged: (message?: string) => void | Promise<void>
  onRestoreAccess?: (employee: Employee) => void
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const { resolveAccessLink } = useSidebarNavigation()
  // Role only gates what is DRAWN; the server decides what is allowed.
  const { user } = useAuth()
  const canEdit = isHrAdmin(user?.role)

  const [activeTab, setActiveTab] = useState<DrawerTabId>('profile')
  const [notice, setNotice] = useState('')
  const [historyKey, setHistoryKey] = useState(0)
  const [isTransferOpen, setIsTransferOpen] = useState(false)
  const [transferKey, setTransferKey] = useState(0)

  const [profileData, setProfileData] = useState<EmployeeProfileFullResponse | null>(null)
  const [directory, setDirectory] = useState<DirectoryRecord | null>(null)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [loadProblem, setLoadProblem] = useState<string | null>(null)

  const drawerFocus = useReturnFocus()
  const transferFocus = useReturnFocus()
  // The button that opened the drawer holds focus when it mounts; Radix has nothing to give it back to, so it is remembered here.
  const { remember } = drawerFocus
  useLayoutEffect(() => { remember() }, [remember])

  /*
   * ONE READ OF THE PERSON: the older edit payload (lists, job role and skills for the other tabs) and the directory's own record (experience, center, the schedule) together.
   * Either may fail on its own and the drawer still works from the other; only when neither answers is there nothing to show. A read that fails AFTER something was shown
   * keeps what was shown.
   */
  const read = useCallback(async () => {
    const [resProfile, resRecord] = await Promise.allSettled([
      fetchEmployeeProfile(row.id),
      employeeDirectoryService.get(context, row.id),
    ])
    return {
      record: resRecord.status === 'fulfilled' ? ((resRecord.value?.data ?? null) as DirectoryRecord | null) : null,
      profile: resProfile.status === 'fulfilled' ? resProfile.value : null,
      reason: resProfile.status === 'rejected' ? resProfile.reason : resRecord.status === 'rejected' ? resRecord.reason : null,
    }
  }, [row.id, context])

  const apply = useCallback(({ record, profile, reason }: Awaited<ReturnType<typeof read>>) => {
    if (record) setDirectory(record)
    if (profile) setProfileData(profile)
    setLoadProblem(record || profile ? null : sentenceOf(reason, 'This person could not be loaded'))
    setHasLoaded(true)
  }, [])

  /** Reads the person again (after a save, a transfer or a schedule change, or when somebody asks to try again). */
  const loadData = useCallback(async () => { apply(await read()) }, [read, apply])

  // The first read, when the drawer opens. Its answer is applied only while the drawer is still there.
  useEffect(() => {
    let live = true
    void read().then((result) => { if (live) apply(result) })
    return () => { live = false }
  }, [read, apply])

  const employee = useMemo(() => buildEmployee(row, directory, profileData?.data), [row, directory, profileData])
  const lists = useMemo(() => listsOf(referenceData, profileData), [referenceData, profileData])
  const roles = useMemo(() => roleLinks(lists), [lists])

  const changedBehind = useCallback(async (message?: string) => {
    await loadData()
    await onEmployeeChanged(message)
    setHistoryKey((key) => key + 1)
  }, [loadData, onEmployeeChanged])

  const draft = useProfileDraft({ employee, canEdit, roles, onSaved: () => changedBehind() })

  const note = useCallback((message: string) => setNotice(message), [])
  const refreshHistory = useCallback(() => setHistoryKey((key) => key + 1), [])
  const profileChanged = useCallback(async () => { await changedBehind() }, [changedBehind])
  const scheduleChanged = useCallback(async (message: string) => {
    await changedBehind(message)
    setNotice(message)
  }, [changedBehind])

  const view = scheduleOf(employee)
  const identity = [employee.jobRole, employee.department_name, employee.location_name].filter(Boolean).join(' · ')
  const libraryHref = resolveAccessLink(LIBRARY_ADDRESS) === LIBRARY_ADDRESS ? LIBRARY_ADDRESS : null
  const name = String(employee.full_name ?? '')

  const header = (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 pb-4 pr-10">
        <div className="flex min-w-0 items-center gap-3">
          {/* The same control the list row uses, so the drawer and the row that opened it can never disagree about somebody's photo. */}
          <EmployeeAvatar src={employee.image} name={name} className="size-10 text-sm" />
          <div className="min-w-0">
            <p className="truncate text-lg font-medium leading-6 text-foreground">{name}</p>
            {identity && <p className="truncate text-sm text-muted-foreground">{identity}</p>}
            {!view.known && !hasLoaded ? (
              <div role="status" className="pt-1"><span className="sr-only">Loading the schedule</span><Skeleton className="h-4 w-48" /></div>
            ) : view.line ? (
              <p className="truncate text-xs tabular-nums text-muted-foreground">{view.line}</p>
            ) : null}
          </div>
        </div>
        {canEdit && (
          <Button type="button" variant="outline" size="sm" onClick={(event) => { transferFocus.remember(event.currentTarget); setIsTransferOpen(true) }}>
            Transfer
          </Button>
        )}
      </div>

      {/* An ex-employee's record says so at the top (the list row carries the facts), and HR can still read and correct everything below. */}
      <ExEmployeeBanner row={row} onRestore={onRestoreAccess ? () => onRestoreAccess(row) : undefined} className="mb-4" />

      <PageTabs
        tabs={DRAWER_TABS}
        active={activeTab}
        onChange={(id) => { setActiveTab(id as DrawerTabId); setNotice('') }}
        label="Employee sections"
        idPrefix="employee-drawer"
      />

      {/* One line for what the last action did. It stays here, above the scrolling body, and is cleared when another tab is opened. */}
      <div role="status" aria-live="polite">{notice && <p className="pt-2 text-sm text-muted-foreground">{notice}</p>}</div>
    </div>
  )

  return (
    <>
      <RecordDrawer
        open={open}
        onClose={() => onOpenChange(false)}
        title={`Employee profile for ${name}`}
        size="full"
        dirty={draft.dirty}
        // Neither a save nor an open Transfer question may be walked away from.
        busy={draft.saving || isTransferOpen}
        header={header}
        onCloseAutoFocus={drawerFocus.onCloseAutoFocus}
      >
        <TabPanel id="profile" active={activeTab} idPrefix="employee-drawer">
          <ProfileTab
            employee={employee}
            draft={draft}
            lists={lists}
            loading={!hasLoaded}
            loadProblem={loadProblem}
            onRetry={() => { void loadData() }}
            onNotice={note}
            onChanged={refreshHistory}
          />
        </TabPanel>

        <TabPanel id="attendance" active={activeTab} idPrefix="employee-drawer">
          <Suspense fallback={TAB_LOADING}>
            <AttendanceTab
              employee={employee}
              canEdit={canEdit}
              referenceData={referenceData}
              detailsLoaded={hasLoaded}
              onScheduleChanged={scheduleChanged}
              onRetry={() => { void loadData() }}
            />
          </Suspense>
        </TabPanel>

        <TabPanel id="documents" active={activeTab} idPrefix="employee-drawer">
          <Suspense fallback={TAB_LOADING}>
            <DocumentsTab employee={employee} canEdit={canEdit} libraryHref={libraryHref} onNotice={note} />
          </Suspense>
        </TabPanel>

        <TabPanel id="job-role" active={activeTab} idPrefix="employee-drawer">
          <Suspense fallback={TAB_LOADING}>
            <JobRoleTab
              employee={employee}
              profileData={profileData}
              referenceData={referenceData}
              canEdit={canEdit}
              onNotice={note}
              onProfileChanged={profileChanged}
            />
          </Suspense>
        </TabPanel>

        <TabPanel id="skills" active={activeTab} idPrefix="employee-drawer">
          <Suspense fallback={TAB_LOADING}>
            <SkillsCompetenciesTab
              employee={employee}
              profileData={profileData}
              canEdit={canEdit}
              // The Library editors it links to are HR's too (`isHrAdmin`): this hides the link, the server is what refuses.
              canEditDefinition={canEdit}
              onNotice={note}
              onProfileChanged={profileChanged}
            />
          </Suspense>
        </TabPanel>

        <TabPanel id="certificates" active={activeTab} idPrefix="employee-drawer">
          <Suspense fallback={TAB_LOADING}>
            <CertificatesTab employee={employee} canEdit={canEdit} libraryHref={libraryHref} onNotice={note} />
          </Suspense>
        </TabPanel>

        <TabPanel id="history" active={activeTab} idPrefix="employee-drawer">
          <Suspense fallback={TAB_LOADING}>
            <HistoryTab employee={employee} refreshKey={historyKey} />
          </Suspense>
        </TabPanel>
      </RecordDrawer>

      <EmployeeTransferDialog
        key={isTransferOpen ? `${row.id}-${transferKey}` : 'closed'}
        employee={isTransferOpen ? employee : null}
        locations={referenceData?.locations ?? []}
        departments={referenceData?.departments ?? []}
        context={context}
        onCancel={() => setIsTransferOpen(false)}
        onCloseAutoFocus={transferFocus.onCloseAutoFocus}
        onTransferred={async (message) => {
          setIsTransferOpen(false)
          setTransferKey((key) => key + 1)
          await changedBehind(message)
          setNotice(message)
        }}
      />
    </>
  )
}

export function EmployeeDirectorySheets({
  isAddSheetOpen,
  onAddSheetOpenChange,
  activeEmployee,
  onCloseEmployeeSheet,
  referenceData,
  onEmployeeChanged,
  onRestoreAccess,
}: EmployeeDirectorySheetsProps) {
  const context = useMemo(() => getLaravelContext(), [])

  return (
    <>
      <AddEmployeeSheet
        key={isAddSheetOpen ? 'open' : 'closed'}
        open={isAddSheetOpen}
        onOpenChange={onAddSheetOpenChange}
        context={context}
        referenceData={referenceData}
        onCreated={onEmployeeChanged}
      />
      {activeEmployee && (
        <EmployeeOverviewSheet
          key={activeEmployee.id}
          employee={activeEmployee}
          open={!!activeEmployee}
          onOpenChange={(open) => !open && onCloseEmployeeSheet()}
          referenceData={referenceData}
          onEmployeeChanged={onEmployeeChanged}
          onRestoreAccess={onRestoreAccess}
        />
      )}
    </>
  )
}
