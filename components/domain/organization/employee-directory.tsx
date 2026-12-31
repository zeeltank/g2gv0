'use client'

import { EmployeeAvatar } from '@/components/domain/organization/employee-avatar'
import * as React from 'react'
import { lazy, Suspense } from 'react'
import {
  Plus,
  Download,
  Upload,
  MoreHorizontal,
  User,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Target,
  RefreshCw,
  Building2,
  List,
  LayoutGrid,
  Network,
  ArrowRightLeft,
} from 'lucide-react'
import { DataTable, type Column } from '@/components/ui/data-table'
import { FilterBar, type Filter } from '@/components/ui/filter-bar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { getLaravelContext } from '@/lib/laravel-context'
import {
  employeeDirectoryService,
  type DirectoryEmployee,
  type ReferenceData,
  type ListMeta,
} from '@/services/organization/employee-directory'
import { organizationService } from '@/services/organization'
import type { Employee } from '@/types/employee'
import { cn } from '@/lib/utils'
import { ImportEmployeesDialog } from './employee-directory-parts/import-employees-dialog'
import { BulkActionsBar } from './employee-directory-parts/bulk-actions-bar'
import { EmployeeNetworkView } from './employee-directory-parts/network-view'
import { EmployeeTransferDialog } from './employee-transfer-dialog'
import { CustomFieldFilters } from '@/components/domain/fields/custom-field-filters'
import { customColumnsThatFit } from '@/lib/fields/columns-that-fit'
import { useListFields, type AnswerReader } from '@/lib/fields/use-list-fields'
import { employeeDirectoryCsv } from '@/lib/fields/directory-csv'
import type { CustomListSort } from '@/lib/fields/list-params'
import { ExEmployeeLines, accessColumn, exitColumn, leftOnColumn } from './employee-directory-parts/former-employee'
import { DIRECTORY_PANEL_ID, DirectoryTabs, directoryTabId, useDirectoryTab } from './employee-directory-parts/ex-employee-tabs'
import { useStatusChange } from './employee-directory-parts/status-change-dialog'
import { WEEKLY_OFF_COLUMNS, WeeklyOffLine, weeklyOffColumn } from './employee-directory-parts/weekly-off'
import {
  EX_EMPTY_FILTERED,
  EX_EMPTY_LINE,
  EX_EMPTY_TITLE,
  countsAfter,
  deactivatedNotice,
  directorySubtitle,
  formerParam,
  restoredNotice,
  tabCounts,
  type DirectoryTab,
  type TabCounts,
} from '@/lib/organization/former-employees'

// The window's width, as the table needs it: it decides how many custom fields fit as columns (the first ones in the order set in Field settings; a download carries all of them, read when it is asked for).
const subscribeToWidth = (notify: () => void) => {
  window.addEventListener('resize', notify)
  return () => window.removeEventListener('resize', notify)
}
const widthNow = () => window.innerWidth
const widthOnTheServer = () => 1440

const LazyEmployeeDirectorySheets = lazy(() =>
  import('@/domain/organization/employee-directory-sheets').then((module) => ({
    default: module.EmployeeDirectorySheets,
  })),
)

type PulseCardData = {
  id: string
  title: string
  value: string | number
  subtitle: string
  icon: React.ElementType
}

/*
 * THERE IS NO MOCK DATA HERE ANY MORE.
 *
 * `defaultMockEmployees` used to be both the initial state and the catch
 * fallback, so a failed request rendered two invented people - John Doe and
 * Jane Smith - with no error anywhere on screen. Nobody could tell a broken
 * API from a small company. Loading now shows a loading row, failure shows the
 * failure with a Retry, and an empty result says which kind of empty it is.
 */

/** The list row, mapped from the API shape into what the table and drawer read. */
function toEmployee(row: DirectoryEmployee): Employee {
  const name = row.full_name?.trim()
    || [row.first_name, row.last_name].filter(Boolean).join(' ').trim()

  return {
    id: row.id,
    full_name: name || '(no name)',
    email: row.email ?? '',
    mobile: row.mobile ?? '',
    department_name: row.department_name ?? '',
    jobRole: row.jobrole ?? '',
    designation: row.jobrole ?? '',
    address: [row.city, row.state].filter(Boolean).join(', '),
    // `image_url`, not `image`. The latter is a bare filename and was being put
    // straight into a `src`, which is why the directory showed broken images
    // rather than photos.
    image: row.image_url?.trim() ? row.image_url : '',
    occupation: row.department_name ?? '',
    status: Number(row.status) === 1 ? 'Active' : 'Inactive',
    lastActivity: '',
    join_Date: row.joined_date ?? '',
    profile_name: row.profile_name ?? '',
    skills: [],
    status_code: Number(row.status),
    department_id: row.department_id,
    jobrole_id: row.jobrole_id,
    user_profile_id: row.user_profile_id,
    employee_no: row.employee_no,
    reporting_manager_id: row.reporting_manager_id,
    shift_id: row.shift_id,
    shift_name: row.shift_name,
    location_id: row.location_id ?? null,
    location_name: row.location_name ?? null,
    weekly_off: row.weekly_off ?? null,
    weekly_off_is_default: row.weekly_off_is_default === true,
    // Everything about leaving is "not known" when the server does not send it (an older server): null, never a default that says something.
    is_former: row.is_former === true,
    last_working_day: row.last_working_day ?? null,
    former_reason: row.former_reason ?? null,
    access: row.access ?? null,
    access_until: row.access_until ?? null,
    exit_type: row.exit_type ?? null,
    exit_case_id: row.exit_case_id ?? null,
  }
}

/* The columns both tabs have, as they always were. Nothing in them depends on the screen's state. */

const nameColumn: Column<Employee> = {
  id: 'full_name',
  header: 'Employee',
  render: (_, row) => (
    <div className="flex items-center gap-3">
      <EmployeeAvatar src={row.image} name={row.full_name} className="size-10" />
      <div className="flex flex-col">
        <span className="font-semibold text-foreground">{row.full_name}</span>
        <span className="text-xs text-muted-foreground">{row.email || '—'}</span>
      </div>
    </div>
  ),
}

const centerColumn: Column<Employee> = {
  id: 'location_name',
  header: 'Center',
  render: (_, row) => (
    <span className={cn('text-sm font-medium', !row.location_name && 'text-muted-foreground')}>
      {row.location_name || 'No center'}
    </span>
  ),
}

const departmentColumn: Column<Employee> = {
  id: 'department_name',
  header: 'Department',
  render: (_, row) => (
    <span className={cn('text-sm font-medium', !row.department_name && 'text-muted-foreground')}>
      {row.department_name || 'Unassigned'}
    </span>
  ),
}

const jobRoleColumn: Column<Employee> = {
  id: 'jobRole',
  header: 'Job Role',
  render: (_, row) => (
    <span className={cn('text-sm font-medium text-muted-foreground', !row.jobRole && 'italic')}>
      {row.jobRole || 'No role'}
    </span>
  ),
}

const statusColumn: Column<Employee> = {
  id: 'status',
  header: 'Status',
  render: (value) => {
    const status = String(value)
    const variant = status.toLowerCase() === 'active' ? 'active' : 'inactive'
    return <StatusBadge status={status} variant={variant as any} className="capitalize" />
  },
}

/** The people of a tab that has not been read yet: one array, so what is memoised on the list does not change on every render. */
const NO_PEOPLE: Employee[] = []

/** Rows of grey bars where the list will be: the same height as a person's row, so the list does not jump when it arrives. */
function ListSkeleton() {
  return (
    <div role="status" className="text-left">
      <span className="sr-only">Loading the list</span>
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} aria-hidden="true" className="flex h-[72px] items-center gap-3 px-3">
          <Skeleton className="size-10 shrink-0 rounded-full motion-reduce:animate-none" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/5 motion-reduce:animate-none" />
            <Skeleton className="h-3 w-1/4 motion-reduce:animate-none" />
          </div>
          <Skeleton className="hidden h-3.5 w-24 motion-reduce:animate-none sm:block" />
          <Skeleton className="hidden h-3.5 w-20 motion-reduce:animate-none md:block" />
        </div>
      ))}
    </div>
  )
}

export function EmployeeDirectory() {
  const context = React.useMemo(() => getLaravelContext(), [])
  // The open tab lives in the address (`?tab=ex`), so a refresh and a shared link land on the same tab.
  const { tab, setTab, hrefFor } = useDirectoryTab()

  const [searchQuery, setSearchQuery] = React.useState('')
  const [locationFilter, setLocationFilter] = React.useState('')
  const [departmentFilter, setDepartmentFilter] = React.useState('')
  const [jobRoleFilter, setJobRoleFilter] = React.useState('')
  const [selectedIds, setSelectedIds] = React.useState<string[]>([])
  const [isAddSheetOpen, setIsAddSheetOpen] = React.useState(false)
  const [isImportOpen, setIsImportOpen] = React.useState(false)
  const [activeEmployee, setActiveEmployee] = React.useState<Employee | null>(null)
  const [transferEmployee, setTransferEmployee] = React.useState<Employee | null>(null)
  const [viewMode, setViewMode] = React.useState<'list' | 'grid' | 'hierarchy'>('list')
  // Custom-field filters: field id to what is asked for, and a counter that empties the typed boxes after a reset.
  const [customFilter, setCustomFilter] = React.useState<Record<string, string>>({})
  const [customSort, setCustomSort] = React.useState<CustomListSort | null>(null)
  const [customReset, setCustomReset] = React.useState(0)
  const windowWidth = React.useSyncExternalStore(subscribeToWidth, widthNow, widthOnTheServer)
  // Counts the times the list was read, so the custom answers are asked for again when the same people are listed again.
  const [listVersion, setListVersion] = React.useState(0)

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem('employee-directory-view')
      if (saved === 'grid' || saved === 'hierarchy') setViewMode(saved)
    } catch {}
  }, [])

  function changeViewMode(mode: 'list' | 'grid' | 'hierarchy') {
    setViewMode(mode)
    try {
      localStorage.setItem('employee-directory-view', mode)
    } catch {}
  }

  // The people read last, and the tab they were read for: a tab that was just opened shows loading rows, never the other tab's people under its own columns.
  const [loaded, setLoaded] = React.useState<Employee[]>([])
  const [shownTab, setShownTab] = React.useState<DirectoryTab | null>(null)
  const [meta, setMeta] = React.useState<ListMeta | null>(null)
  // The numbers on the two tabs, for the whole organisation. Null on an older server, which sends none: the tabs are then drawn without numbers.
  const [counts, setCounts] = React.useState<TabCounts | null>(null)
  const [reference, setReference] = React.useState<ReferenceData | null>(null)
  const [loadingNow, setLoadingNow] = React.useState(true)
  const [error, setError] = React.useState('')
  const [noticeState, setNoticeState] = React.useState<{ text: string; viewEx: boolean } | null>(null)
  const notice = noticeState?.text ?? ''
  // `viewEx` adds a "View" link that opens the Ex-employees tab (after a deactivation).
  const setNotice = React.useCallback((text: string, viewEx = false) => setNoticeState(text ? { text, viewEx } : null), [])
  // The notice sits under the summary cards, which on a phone is below the first screen: when a notice appears it is brought into view (nothing moves if it is already in view).
  const noticeBox = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (notice) noticeBox.current?.scrollIntoView?.({ block: 'nearest' })
  }, [notice])
  // Counts the requests, so an answer that arrives after a newer request was made (a tab opened or a search typed meanwhile) is thrown away.
  const requestId = React.useRef(0)
  // The four cards slide in once, when the screen opens; coming back to the Employees tab later must not replay it.
  const [cardsIntro, setCardsIntro] = React.useState(true)

  React.useEffect(() => {
    const timer = setTimeout(() => setCardsIntro(false), 900)
    return () => clearTimeout(timer)
  }, [])

  // A new tab starts clean: nobody selected, no record open, no notice about the other tab's people. (Set during the render that sees the new tab, not in an effect after it.)
  const [stateTab, setStateTab] = React.useState(tab)
  if (stateTab !== tab) {
    setStateTab(tab)
    setSelectedIds([])
    setActiveEmployee(null)
    setNoticeState(null)
  }

  const showing = shownTab === tab
  const employees = showing ? loaded : NO_PEOPLE
  const loading = loadingNow || !showing
  // The hierarchy view is for the people who are here; the saved choice is kept for when the Employees tab is opened again.
  const view = tab === 'ex' && viewMode === 'hierarchy' ? 'list' : viewMode

  // The organisation's own questions, as columns, filters and download columns. They are an addition: when they cannot be loaded the list is exactly what it was.
  const customFields = useListFields({
    entity: 'tbluser',
    recordIds: employees.map((employee) => Number(employee.id)),
    version: listVersion,
    shown: tab === 'ex' ? 0 : Math.max(0, customColumnsThatFit(windowWidth) - WEEKLY_OFF_COLUMNS),
  })

  function clearCustomFilters() {
    setCustomFilter({})
    setCustomReset((count) => count + 1)
  }

  function toggleCustomSort(fieldId: number) {
    setCustomSort((before) => before?.fieldId === fieldId
      ? { fieldId, direction: before.direction === 'asc' ? 'desc' : 'asc' }
      : { fieldId, direction: 'asc' })
  }

  /**
   * Filtering happens on the server, by id.
   *
   * The old screen filtered in the browser by comparing department *names*
   * against a hardcoded list of three, so choosing a filter usually produced
   * zero rows even when the department existed.
   *
   * The Employees tab asks for nothing extra (the server's answer is the current people); the Ex-employees tab asks for `former=only`. No `status` is ever sent: the tab says who is listed.
   * `quiet` reads the list again without the loading rows, for after somebody was deactivated or restored (the person has already left the list on screen).
   */
  const load = React.useCallback(
    async (options: { clearNotice?: boolean; quiet?: boolean } = {}) => {
      const mine = ++requestId.current
      if (options.clearNotice !== false) setNotice('')
      if (!options.quiet) setLoadingNow(true)
      setError('')
      try {
        const response = await employeeDirectoryService.list(context, {
          q: searchQuery.trim() || undefined,
          locationId: locationFilter || undefined,
          departmentId: departmentFilter || undefined,
          jobroleId: jobRoleFilter || undefined,
          former: formerParam(tab),
          custom: customFilter,
          customSort,
        })
        if (mine !== requestId.current) return
        // Employees: active people first, then inactive. Array.sort is stable, so each group
        // keeps the order the server returned (by name). Ex-employees keep the server's order.
        const mapped = (response?.data ?? []).map(toEmployee)
        if (tab === 'employees') mapped.sort((a, b) => Number(b.status_code === 1) - Number(a.status_code === 1))
        setLoaded(mapped)
        setShownTab(tab)
        setActiveEmployee((prev) =>
          prev ? (mapped.find((e) => String(e.id) === String(prev.id)) ?? prev) : null,
        )
        setMeta(response?.meta ?? null)
        setCounts(tabCounts(response?.meta))
        setListVersion((version) => version + 1)
      } catch (cause) {
        if (mine !== requestId.current) return
        setError(cause instanceof Error ? cause.message : 'Failed to load employees.')
        setLoaded([])
        setShownTab(tab)
        setMeta(null)
      } finally {
        if (mine === requestId.current) setLoadingNow(false)
      }
    },
    [context, tab, searchQuery, locationFilter, departmentFilter, jobRoleFilter, customFilter, customSort, setNotice],
  )

  React.useEffect(() => {
    const timer = setTimeout(() => void load(), searchQuery ? 300 : 0)
    return () => clearTimeout(timer)
  }, [load, searchQuery])

  // The pickers' options, loaded once. Failing to load them is not fatal to the
  // list, so it only disables the filters rather than blanking the screen.
  React.useEffect(() => {
    let alive = true
    employeeDirectoryService
      .referenceData(context)
      .then((response) => {
        if (alive) setReference(response?.data ?? null)
      })
      .catch(() => {
        if (alive) setReference(null)
      })
    return () => {
      alive = false
    }
  }, [context])

  const filters: Filter[] = React.useMemo(() => [
    {
      id: 'search',
      label: 'Search Employee',
      type: 'search',
      value: searchQuery,
      onChange: (value) => setSearchQuery(value as string),
    },
    {
      id: 'location',
      label: 'Center',
      type: 'select',
      value: locationFilter,
      onChange: (value) => setLocationFilter(value as string),
      options: [
        { id: 'none', label: 'No center', value: 'none' },
        ...(reference?.locations ?? []).map((l) => ({
          id: String(l.id),
          label: l.name,
          value: String(l.id),
        })),
      ],
    },
    {
      id: 'department',
      label: 'Department',
      type: 'select',
      value: departmentFilter,
      onChange: (value) => setDepartmentFilter(value as string),
      options: (reference?.departments ?? []).map((d) => ({
        id: String(d.id),
        label: d.name,
        value: String(d.id),
      })),
    },
    {
      id: 'jobrole',
      label: 'Job Role',
      type: 'select',
      value: jobRoleFilter,
      onChange: (value) => setJobRoleFilter(value as string),
      options: (reference?.job_roles ?? []).map((r) => ({
        id: String(r.id),
        label: r.name,
        value: String(r.id),
      })),
    },
  ], [searchQuery, locationFilter, departmentFilter, jobRoleFilter, reference])

  /**
   * Headline counts.
   *
   * The old "Skill Deficit" card read `employee.skills`, a key the endpoint
   * never returned, so it reported 100% for every organisation. It is replaced
   * by a count this data can actually answer: people with no job role, which is
   * what blocks competency and learning assignment downstream.
   */
  const pulseCards = React.useMemo<PulseCardData[]>(() => {
    const active = employees.filter((e) => e.status_code === 1).length
    const inactive = employees.length - active
    const missingContact = employees.filter((e) => !e.email || !e.mobile).length
    const noDepartment = employees.filter((e) => !e.department_id).length
    const noRole = employees.filter((e) => !e.jobrole_id).length

    const dash = (value: number) => (loading ? '—' : value)

    return [
      {
        id: 'active-headcount',
        title: 'Active Headcount',
        value: dash(active),
        // Deactivated people are on the Ex-employees tab; "inactive" is said only for an older server that still lists them here.
        subtitle: loading ? 'Loading...' : inactive > 0 ? `${inactive} inactive · ${employees.length} shown` : `${employees.length} shown`,
        icon: User,
      },
      {
        id: 'incomplete-contact',
        title: 'Incomplete Contact',
        value: dash(missingContact),
        subtitle: loading ? 'Loading...' : 'Missing an email or a mobile number',
        icon: ShieldAlert,
      },
      {
        id: 'no-department',
        title: 'Unassigned',
        value: dash(noDepartment),
        subtitle: loading ? 'Loading...' : 'Not in any department',
        icon: Building2,
      },
      {
        id: 'no-jobrole',
        title: 'No Job Role',
        value: dash(noRole),
        subtitle: loading ? 'Loading...' : 'Blocks competency and learning assignment',
        icon: Target,
      },
    ]
  }, [employees, loading])

  // The row menu lives in a memoised column (below), so what it does when it is clicked has to read the LATEST `load`: a search or filter set after the columns were made must still
  // be in force when somebody is deactivated, or the list quietly turns into everybody while the box still shows the search.
  const loadRef = React.useRef(load)
  React.useEffect(() => {
    loadRef.current = load
  })

  /**
   * Deactivate (status 0) and restore (status 1) are asked first, in a question that says what will happen (not the browser's own box). The server writes it and refuses the last
   * administrator and the person themselves: its sentence is shown in the question, and nothing on the screen changes. When it works the person leaves this list at once, the numbers on the
   * tabs follow, and the list is read again quietly so what is shown is what the server holds.
   */
  const statusChange = useStatusChange(async ({ employee, next }) => {
    const response = await employeeDirectoryService.setStatus(context, employee.id, next)
    const id = String(employee.id)

    setLoaded((before) => before.filter((candidate) => String(candidate.id) !== id))
    setCounts((before) => countsAfter(before, next === 0 ? 'deactivated' : 'restored'))
    setSelectedIds((before) => before.filter((candidate) => candidate !== id))
    setActiveEmployee((before) => (before && String(before.id) === id ? null : before))
    if (next === 0) setNotice(deactivatedNotice(employee.full_name), true)
    else setNotice(response?.message || restoredNotice(employee.full_name))
    void loadRef.current({ clearNotice: false, quiet: true })
  }, () => noticeBox.current?.scrollIntoView?.({ block: 'nearest' }))

  /**
   * A CSV of exactly what is on screen, built from the rows already loaded. The answers of EVERY custom field (the table shows only the first few) are read for these people when
   * the file is asked for; if they cannot be read the file is not made, rather than made with columns that are silently empty.
   */
  async function exportCsv(rows: Employee[]) {
    let answerOf: AnswerReader | null = null

    if (customFields.columns.length > 0) {
      setNotice('Preparing the file...')
      try {
        answerOf = await customFields.answersFor(rows.map((employee) => Number(employee.id)))
      } catch (cause) {
        setNotice(`The file was not made, because the custom fields could not be read: ${cause instanceof Error ? cause.message : 'the server did not answer'}`)
        return
      }
    }

    const csv = employeeDirectoryCsv(rows, customFields.columns, answerOf)

    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${tab === 'ex' ? 'ex-employees' : 'employees'}-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
    setNotice(`Exported ${rows.length} ${tab === 'ex' ? 'ex-employee' : 'employee'}${rows.length === 1 ? '' : 's'}.`)
  }

  const selectedEmployees = React.useMemo(
    () => employees.filter((e) => selectedIds.includes(String(e.id))),
    [employees, selectedIds],
  )

  /** The menu of a row. An ex-employee can be opened and restored; a person who is here can be opened, transferred and deactivated. */
  function renderRowActions(row: Employee, exTab: boolean) {
    return (
      <div className="relative flex justify-start" onClick={(event) => event.stopPropagation()}>
        <DropdownMenu>
          <DropdownMenuTrigger
            data-row-actions={String(row.id)}
            aria-label={`Actions for ${row.full_name}`}
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:w-8"
          >
            <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="absolute right-0 mt-1 w-48">
            <DropdownMenuItem onClick={() => setActiveEmployee(row)} className="cursor-pointer">
              <User className="mr-2 h-4 w-4" /> {exTab ? 'View record' : 'View Profile'}
            </DropdownMenuItem>
            {!exTab && (
              <DropdownMenuItem onClick={() => setTransferEmployee(row)} className="cursor-pointer">
                <ArrowRightLeft className="mr-2 h-4 w-4" /> Transfer
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            {!exTab && row.status_code === 1 ? (
              <DropdownMenuItem
                onClick={() => statusChange.ask({ employee: row, next: 0, from: 'menu' })}
                className="cursor-pointer text-destructive focus-visible:bg-destructive/10"
              >
                <ShieldAlert className="mr-2 h-4 w-4" /> Deactivate
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={() => statusChange.ask({ employee: row, next: 1, from: 'menu' })} className="cursor-pointer">
                <ShieldCheck className="mr-2 h-4 w-4" /> Restore access
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    )
  }

  const columns: Column<Employee>[] = React.useMemo(() => {
    const actionColumn: Column<Employee> = {
      id: 'id',
      header: 'Action',
      width: '16',
      render: (_, row) => renderRowActions(row, tab === 'ex'),
    }

    // Ex-employees: no Center, no Weekly off, no organisation questions, no Status (everybody here is out); what they left with instead.
    if (tab === 'ex') return [nameColumn, departmentColumn, jobRoleColumn, leftOnColumn, exitColumn, accessColumn, actionColumn]

    return [
      nameColumn,
      centerColumn,
      departmentColumn,
      jobRoleColumn,
      weeklyOffColumn,
      ...customFields.shownColumns.map((field): Column<Employee> => ({
        // A custom field has no key on the row; its text comes from the hook, so the id only has to be unique.
        id: `custom_${field.id}` as keyof Employee,
        header: ['text', 'textarea', 'number', 'date', 'phone', 'email', 'file'].includes(field.type) ? (
          <button
            type="button"
            className="inline-flex min-h-6 items-center gap-1 rounded px-1 text-left text-inherit hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`${field.label}, sort ${customSort?.fieldId === field.id ? (customSort.direction === 'asc' ? 'descending' : 'ascending') : 'ascending'}`}
            onClick={(event) => { event.stopPropagation(); toggleCustomSort(field.id) }}
          >
            {field.label}{customSort?.fieldId === field.id ? (customSort.direction === 'asc' ? ' ↑' : ' ↓') : ' ↕'}
          </button>
        ) : field.label,
        render: (_, row) => {
          const text = customFields.textOf(row.id, field)
          return (
            <span title={text ?? undefined} className={cn('block max-w-56 truncate text-sm', text ? 'font-medium' : 'text-muted-foreground')}>
              {text ?? '—'}
            </span>
          )
        },
      })),
      statusColumn,
      actionColumn,
    ]
    // The columns change when the tab, the custom columns or what they say change. The row menu reads the latest `load` through `loadRef` when it is used, and `context` is made once, so nothing
    // else here can go stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, customFields.shownColumns, customFields.textOf, customSort])

  const hasFilters = Boolean(searchQuery || locationFilter || departmentFilter || jobRoleFilter || Object.values(customFilter).some(Boolean))

  // What an empty list says. Ex-employees have their own words (the server's `empty_reason` is about employees); an error is said by the error box above, not here.
  const emptyState = error ? <span /> : tab === 'ex' ? (
    <div className="py-6 text-center text-sm text-muted-foreground">
      {hasFilters ? (
        <p>{EX_EMPTY_FILTERED}</p>
      ) : (
        <>
          <p className="font-medium text-foreground">{EX_EMPTY_TITLE}</p>
          <p className="mt-1">{EX_EMPTY_LINE}</p>
        </>
      )}
    </div>
  ) : (
    <div className="py-6 text-center text-sm text-muted-foreground">
      <p>{meta?.empty_reason || (hasFilters ? 'No employees match these filters.' : 'No employees yet.')}</p>
      {meta?.empty_is_expected && (
        <Button size="sm" className="mt-3" onClick={() => setIsAddSheetOpen(true)}>
          <Plus className="mr-2 h-4 w-4" /> Add the first employee
        </Button>
      )}
    </div>
  )

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 space-y-6 duration-500 ease-out">
      <DirectoryTabs
        active={tab}
        counts={counts}
        onChange={setTab}
      />

      <div role="tabpanel" id={DIRECTORY_PANEL_ID} aria-labelledby={directoryTabId(tab)} className="space-y-6">
        {tab === 'employees' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {pulseCards.map((card, index) => {
              const Icon = card.icon
              return (
                <Card
                  key={card.id}
                  className={cn(cardsIntro && 'animate-in fade-in slide-in-from-bottom-3')}
                  style={cardsIntro ? { animationDelay: `${index * 80}ms`, animationFillMode: 'both' } : undefined}
                >
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">{card.title}</CardTitle>
                    <Icon className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">{card.value}</div>
                    <p className="text-xs text-muted-foreground">{card.subtitle}</p>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}

        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-border/50 bg-card/50 p-4 shadow-xs backdrop-blur-xl sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <User className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">{tab === 'ex' ? 'Ex-employees' : 'Total Employees'}</h2>
              <p className="text-xs text-muted-foreground">
                {loading ? 'Loading...' : directorySubtitle(tab, employees.length, hasFilters)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => void load()} disabled={loading} className="cursor-pointer">
              <RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} /> Refresh
            </Button>
            {tab === 'employees' && (
              <Button variant="ghost" size="sm" onClick={() => setIsImportOpen(true)} className="hidden cursor-pointer sm:flex">
                <Upload className="mr-2 h-4 w-4" /> Import
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => exportCsv(employees)}
              disabled={loading || employees.length === 0}
              className="hidden cursor-pointer sm:flex"
            >
              <Download className="mr-2 h-4 w-4" /> Export
            </Button>
            <div className="mx-2 hidden h-6 w-px bg-border sm:block" />
            <div className="flex items-center rounded-md border border-border p-0.5">
              <Button
                variant={view === 'list' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => changeViewMode('list')}
                className="h-7 cursor-pointer px-2"
                aria-label="List view"
                aria-pressed={view === 'list'}
              >
                <List className="h-4 w-4" />
              </Button>
              <Button
                variant={view === 'grid' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => changeViewMode('grid')}
                className="h-7 cursor-pointer px-2"
                aria-label="Grid view"
                aria-pressed={view === 'grid'}
              >
                <LayoutGrid className="h-4 w-4" />
              </Button>
              {tab === 'employees' && (
                <Button
                  variant={view === 'hierarchy' ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => changeViewMode('hierarchy')}
                  className="h-7 cursor-pointer px-2"
                  aria-label="Hierarchy view"
                  aria-pressed={view === 'hierarchy'}
                >
                  <Network className="h-4 w-4" />
                </Button>
              )}
            </div>
            {tab === 'employees' && (
              <Button size="sm" onClick={() => setIsAddSheetOpen(true)} className="cursor-pointer rounded-md px-5 shadow-sm">
                <Plus className="mr-2 h-4 w-4" /> Add Employee
              </Button>
            )}
          </div>
        </div>

        {/* What the last action did, announced when it appears. The wrapper is always there (and hidden while empty) so a screen reader hears the text arrive. */}
        <div ref={noticeBox} role="status" aria-live="polite" className="empty:hidden">
          {notice && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              <span>{notice}</span>
              {noticeState?.viewEx && (
                <a
                  href={hrefFor('ex')}
                  onClick={(event) => {
                    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                    event.preventDefault()
                    setTab('ex')
                  }}
                  className="inline-flex min-h-11 items-center rounded px-1 font-medium text-[color-mix(in_oklab,var(--primary)_50%,var(--foreground))] underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
                >
                  View
                </a>
              )}
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3">
            <p className="text-sm text-destructive">{error}</p>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="mr-2 h-3.5 w-3.5" /> Retry
            </Button>
          </div>
        )}

        {selectedEmployees.length > 0 && (
          <BulkActionsBar
            context={context}
            selected={selectedEmployees}
            departments={reference?.departments ?? []}
            locations={reference?.locations ?? []}
            shifts={reference?.shifts ?? []}
            onClear={() => setSelectedIds([])}
            onExport={() => exportCsv(selectedEmployees)}
            onDone={async (message) => {
              setSelectedIds([])
              await load({ clearNotice: false })
              setNotice(message)
            }}
          />
        )}

        <Card className="rounded-2xl border-border/50 bg-card/50 shadow-xs backdrop-blur-sm">
          <div className="border-b border-border/40 bg-surface-muted/30 p-4">
            {/* The search box is 24rem wide by default; on a phone it may be no wider than its row, or it is cut off at the left edge. */}
            <FilterBar filters={filters} className="[&_.mr-auto]:min-w-0 [&_.mr-auto]:max-w-full [&_input]:max-w-full" onReset={() => {
              setSearchQuery('')
              setLocationFilter('')
              setDepartmentFilter('')
              setJobRoleFilter('')
              setCustomSort(null)
              clearCustomFilters()
            }} />
            <CustomFieldFilters
              fields={customFields.filters}
              values={customFilter}
              resetKey={customReset}
              onChange={(fieldId, value) => setCustomFilter((before) => ({ ...before, [String(fieldId)]: value }))}
              onClear={clearCustomFilters}
            />
            {customFields.error && <p className="mt-2 text-xs text-muted-foreground">The custom fields could not be loaded: {customFields.error}</p>}
          </div>
          <CardContent className="p-0">
            {view !== 'list' ? (
              loading ? (
                <ListSkeleton />
              ) : employees.length === 0 ? (
                <div className="py-4">{emptyState}</div>
              ) : view === 'hierarchy' ? (
                <EmployeeNetworkView employees={employees} onOpen={setActiveEmployee} />
              ) : (
                <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
                  {employees.map((row) => {
                    const id = String(row.id)
                    const selected = tab === 'employees' && selectedIds.includes(id)
                    return (
                      <div
                        key={id}
                        onClick={() => setActiveEmployee(row)}
                        className={cn(
                          'relative flex cursor-pointer flex-col items-center gap-2 rounded-lg border bg-card p-3 pt-4 text-center transition-shadow hover:shadow-md',
                          selected ? 'border-primary ring-1 ring-primary' : 'border-border/60',
                        )}
                      >
                        {tab === 'employees' && (
                          <input
                            type="checkbox"
                            checked={selected}
                            onClick={(event) => event.stopPropagation()}
                            onChange={() =>
                              setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
                            }
                            className="absolute left-2 top-2 size-3.5 cursor-pointer"
                            aria-label={`Select ${row.full_name}`}
                          />
                        )}
                        <div className="absolute right-1 top-1">{renderRowActions(row, tab === 'ex')}</div>
                        <EmployeeAvatar src={row.image} name={row.full_name} className="size-11" />
                        <div className="min-w-0 max-w-full">
                          <p className="truncate text-sm font-semibold text-foreground">{row.full_name}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{row.email || '—'}</p>
                        </div>
                        <div className="w-full min-w-0 space-y-0.5 text-xs">
                          {tab === 'employees' && (
                            <p className={cn('truncate text-[11px]', row.location_name ? 'text-muted-foreground' : 'text-muted-foreground/70')}>
                              {row.location_name || 'No center'}
                            </p>
                          )}
                          <p className={cn('truncate font-medium', !row.department_name && 'text-muted-foreground')}>
                            {row.department_name || 'Unassigned'}
                          </p>
                          <p
                            title={row.jobRole || undefined}
                            className={cn('truncate text-muted-foreground', !row.jobRole && 'italic')}
                          >
                            {row.jobRole || 'No role'}
                          </p>
                          {tab === 'employees' ? <WeeklyOffLine row={row} /> : <ExEmployeeLines row={row} />}
                        </div>
                        {tab === 'employees' && (
                          <StatusBadge
                            status={row.status}
                            variant={(row.status.toLowerCase() === 'active' ? 'active' : 'inactive') as any}
                            className="capitalize"
                          />
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            ) : (
              <DataTable
                columns={columns}
                data={loading ? [] : employees}
                selectable={tab === 'employees'}
                selectedIds={selectedIds}
                onSelectChange={setSelectedIds}
                /* By employee id, not row index - otherwise a selection made before
                   a filter change silently acts on whoever lands in those slots. */
                getRowId={(row) => String(row.id)}
                onRowClick={(row) => setActiveEmployee(row)}
                emptyState={loading ? <ListSkeleton /> : emptyState}
                /* The row menu is drawn in a portal, so the table can scroll sideways inside its card on a phone instead of making the whole page scroll. */
                className="overflow-x-auto rounded-none border-0 [&_th]:bg-transparent [&_th]:text-xs [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wider [&_td]:py-4"
              />
            )}
          </CardContent>
        </Card>
      </div>

      <ImportEmployeesDialog
        open={isImportOpen}
        onOpenChange={setIsImportOpen}
        context={context}
        onImported={async (message) => {
          await load({ clearNotice: false })
          setNotice(message)
        }}
      />

      <Suspense fallback={null}>
        <LazyEmployeeDirectorySheets
          isAddSheetOpen={isAddSheetOpen}
          onAddSheetOpenChange={setIsAddSheetOpen}
          activeEmployee={activeEmployee}
          onCloseEmployeeSheet={() => setActiveEmployee(null)}
          referenceData={reference}
          onEmployeeChanged={async (message) => {
            await load({ clearNotice: false })
            if (message) setNotice(message)
          }}
          onRestoreAccess={(employee) => statusChange.ask({ employee, next: 1, from: 'drawer' })}
        />
      </Suspense>

      <EmployeeTransferDialog
        key={transferEmployee ? String(transferEmployee.id) : 'closed'}
        employee={transferEmployee}
        locations={reference?.locations ?? []}
        departments={reference?.departments ?? []}
        context={context}
        onCancel={() => setTransferEmployee(null)}
        onTransferred={async (message) => {
          setTransferEmployee(null)
          await load({ clearNotice: false })
          setNotice(message)
        }}
      />

      {statusChange.dialog}
    </div>
  )
}
