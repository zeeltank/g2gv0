'use client'

import * as React from 'react'
import { AlertTriangle, Check, ChevronLeft, ChevronRight, RefreshCw, Search, Settings2, UserPlus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { useAuth } from '@/hooks/use-auth'
import { useDepartmentDefaults } from '@/hooks/use-department-defaults'
import { useScheduleOverview } from '@/hooks/use-schedule-overview'
import { useShifts } from '@/hooks/use-shifts'
import { getLaravelContext } from '@/lib/laravel-context'
import { briefWeek, shiftPaint } from '@/lib/hrms/shift-schedule'
import { cn } from '@/lib/utils'
import {
  scheduleService,
  type DepartmentDefault,
  type ScheduleOverviewRow,
  type ScheduleOverviewState,
} from '@/services/hrms/schedules'
import { AssignScheduleDialog, type AssignPerson } from './assign-schedule-dialog'
import { DepartmentDefaultsPanel } from './department-defaults-panel'
import { OfficeHoursProposals } from './office-hours-proposals'
import { PersonScheduleSheet } from './person-schedule-sheet'
import { ScheduleSettingsDialog } from './schedule-settings-dialog'
import { Segmented } from './segmented'
import { WeekStrip } from './week-strip'

type View = 'people' | 'requests' | 'defaults'

type AssignRequest = {
  people: AssignPerson[]
  shiftId: number | null
  departmentId?: string
  customFor?: { user_id: number; name: string; week: ScheduleOverviewRow['week'] }
}

function toMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

/**
 * Who works which week, and what to do about the people who have none.
 *
 * Three views of one thing: the PEOPLE (everybody's week as a strip, with the counts above the table
 * saying who has no schedule and who has drifted from their shift), the REQUESTS employees have raised,
 * and the DEFAULTS a new hire in each department starts on.
 *
 * Every write goes through one dialog (assign, with its preview) or the person's own sheet (settle a
 * drift). Nothing on this tab writes without first showing what it would change.
 */
export function SchedulesTab({
  requestCount,
  onRequestsChanged,
  initialShiftId,
  initialState,
}: {
  /** Requests waiting for this person to decide. Owned by the page, which also shows it on the tab. */
  requestCount: number
  onRequestsChanged: () => void
  initialShiftId?: string
  initialState?: ScheduleOverviewState
}) {
  const { user } = useAuth()
  const overview = useScheduleOverview({ state: initialState, shiftId: initialShiftId })
  const { shifts, reload: reloadShifts } = useShifts()
  const defaults = useDepartmentDefaults()

  const [view, setView] = React.useState<View>('people')
  const [selected, setSelected] = React.useState<Record<number, string>>({})
  const [viewing, setViewing] = React.useState<ScheduleOverviewRow | null>(null)
  const [assign, setAssign] = React.useState<AssignRequest | null>(null)
  const [assignKey, setAssignKey] = React.useState(0)
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  const [settingsKey, setSettingsKey] = React.useState(0)
  const [notice, setNotice] = React.useState('')
  const [selectingAll, setSelectingAll] = React.useState(false)
  const [selectError, setSelectError] = React.useState('')

  const { rows, meta, counts, isLoading, error, state, setState, departmentId, setDepartmentId, shiftId, setShiftId, search, setSearch, page, setPage, perPage, setPerPage } = overview

  const anySince = rows.some((row) => row.since)
  const selectedCount = Object.keys(selected).length
  const onPage = rows.map((row) => row.user_id)
  const selectedOnPage = onPage.filter((id) => selected[id] !== undefined).length
  const allOnPage = rows.length > 0 && selectedOnPage === rows.length

  const openAssign = (request: AssignRequest) => {
    setAssign(request)
    setAssignKey((key) => key + 1)
  }

  const afterWrite = async (message: string) => {
    setNotice(message)
    setSelected({})
    await Promise.all([overview.refresh({ quiet: true }), defaults.refresh(), reloadShifts({ quiet: true })])
  }

  async function selectEveryone() {
    setSelectingAll(true)
    setSelectError('')
    try {
      const result = await scheduleService.allIds(getLaravelContext(user), { state, departmentId, shiftId, search: search.trim() || undefined })
      setSelected(Object.fromEntries(result.ids.map((id) => [id, result.names[id] ?? `#${id}`])))
      if (result.truncated) setSelectError(`Only the first ${result.ids.length} of ${result.total} could be selected at once.`)
    } catch (cause) {
      setSelectError(toMessage(cause, 'Could not select everyone.'))
    } finally {
      setSelectingAll(false)
    }
  }

  const peopleOptions: ReadonlyArray<{ id: ScheduleOverviewState; label: string; count: number; attention?: boolean }> = [
    { id: 'all', label: 'Everyone', count: counts.all },
    { id: 'unset', label: 'Not set', count: counts.unset, attention: true },
    { id: 'drift', label: 'Hours differ', count: counts.drift, attention: true },
    { id: 'custom', label: 'Own hours', count: counts.custom },
    { id: 'pending', label: 'Asked for a change', count: counts.pending, attention: true },
  ]

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          label="Schedules view"
          value={view}
          onChange={(next) => { setView(next); setNotice('') }}
          options={[
            { id: 'people', label: 'People' },
            { id: 'requests', label: 'Requests', count: requestCount, attention: true },
            { id: 'defaults', label: 'Department defaults' },
          ]}
        />
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Schedule settings"
            title="Schedule settings"
            onClick={() => { setSettingsKey((key) => key + 1); setSettingsOpen(true) }}
          >
            <Settings2 className="size-4" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            onClick={() => openAssign({ people: [], shiftId: null, departmentId: departmentId !== 'all' ? departmentId : undefined })}
            disabled={shifts.filter((shift) => Number(shift.status) === 1).length === 0}
            title={shifts.length === 0 ? 'Add a shift first (Shifts tab)' : undefined}
          >
            <UserPlus className="size-4" aria-hidden="true" />
            Put people on a shift
          </Button>
        </div>
      </div>

      {notice && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground">
          <span className="flex items-center gap-2">
            <Check className="size-4 shrink-0 text-success" aria-hidden="true" />
            {notice}
          </span>
          <Button variant="ghost" size="sm" onClick={() => setNotice('')}>Dismiss</Button>
        </div>
      )}

      {view === 'defaults' && (
        <DepartmentDefaultsPanel
          defaults={defaults}
          shifts={shifts}
          onApplyToPeople={(department: DepartmentDefault) =>
            openAssign({ people: [], shiftId: department.shift_id, departmentId: String(department.department_id) })
          }
        />
      )}

      {view === 'requests' && (
        <div className="flex flex-col gap-3">
          <OfficeHoursProposals
            onDecided={() => {
              onRequestsChanged()
              void overview.refresh({ quiet: true })
            }}
          />
          {requestCount === 0 && (
            <div className="rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
              <h3 className="text-base font-semibold text-foreground">No requests waiting</h3>
              <p className="mt-1 text-sm text-muted-foreground">Requests for a change of hours appear here.</p>
            </div>
          )}
        </div>
      )}

      {view === 'people' && (
        <>
          <div className="flex flex-col gap-2.5">
            <Segmented
              label="Show"
              value={state}
              onChange={setState}
              options={peopleOptions.map((option) => ({ id: option.id, label: option.label, count: counts[option.id], attention: option.attention }))}
            />

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  size="sm"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Name or employee code…"
                  aria-label="Find a person"
                  className="pl-8"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <div className="w-44">
                <Select
                  aria-label="Department"
                  size="sm"
                  value={departmentId}
                  onChange={setDepartmentId}
                  options={[
                    { value: 'all', label: 'All departments' },
                    ...defaults.rows.map((department) => ({ value: String(department.department_id), label: department.department_name })),
                  ]}
                />
              </div>
              <div className="w-44">
                <Select
                  aria-label="Shift"
                  size="sm"
                  value={shiftId}
                  onChange={setShiftId}
                  options={[
                    { value: 'all', label: 'Any shift' },
                    ...shifts.map((shift) => ({ value: String(shift.id), label: shift.name })),
                  ]}
                />
              </div>
              <Button variant="ghost" size="icon" aria-label="Refresh" onClick={() => void overview.refresh()} disabled={isLoading}>
                <RefreshCw className={cn('size-4', isLoading && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
              </Button>
            </div>
          </div>

          {selectedCount > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2">
              <span className="text-sm font-medium text-foreground tabular-nums">{selectedCount} selected</span>
              {allOnPage && meta.total > rows.length && selectedCount < meta.total && (
                <Button variant="link" size="sm" className="h-auto p-0" onClick={() => void selectEveryone()} disabled={selectingAll}>
                  {selectingAll ? 'Selecting…' : `Select all ${meta.total}`}
                </Button>
              )}
              {selectError && <span className="text-xs text-muted-foreground">{selectError}</span>}
              <div className="ml-auto flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => openAssign({ people: Object.entries(selected).map(([id, name]) => ({ user_id: Number(id), name })), shiftId: null })}
                >
                  Put on a shift
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setSelected({})}>Clear</Button>
              </div>
            </div>
          )}

          {error && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2">
              <p className="flex items-center gap-2 text-sm text-destructive">
                <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                {error}
              </p>
              <Button variant="outline" size="sm" onClick={() => void overview.refresh()}>Retry</Button>
            </div>
          )}

          {isLoading ? (
            <div className="flex flex-col gap-2" aria-busy="true">
              {Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-12 w-full" />)}
            </div>
          ) : rows.length === 0 && !error ? (
            <div className="rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
              <h3 className="text-base font-semibold text-foreground">
                {search || departmentId !== 'all' || shiftId !== 'all' || state !== 'all' ? 'Nobody matches' : 'No people yet'}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {search || departmentId !== 'all' || shiftId !== 'all' || state !== 'all'
                  ? 'Change the filters to see more people.'
                  : 'People appear here once they are added to the organisation.'}
              </p>
            </div>
          ) : rows.length > 0 ? (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th scope="col" className="w-12 py-0 pl-2 pr-0 font-medium">
                      <label className="flex size-10 cursor-pointer items-center justify-center">
                      <Checkbox
                        aria-label="Select everyone on this page"
                        checked={allOnPage}
                        indeterminate={selectedOnPage > 0 && !allOnPage}
                        onCheckedChange={(checked) =>
                          setSelected((current) => {
                            const next = { ...current }
                            for (const row of rows) {
                              if (checked === true) next[row.user_id] = row.name
                              else delete next[row.user_id]
                            }
                            return next
                          })
                        }
                      />
                      </label>
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">Person</th>
                    <th scope="col" className="hidden px-3 py-2 font-medium md:table-cell">Shift</th>
                    <th scope="col" className="hidden px-3 py-2 font-medium md:table-cell">Week</th>
                    {anySince && <th scope="col" className="hidden px-4 py-2 font-medium xl:table-cell">Since</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.user_id} className={cn('border-b border-border last:border-b-0 hover:bg-muted/40', selected[row.user_id] !== undefined && 'bg-primary/5')}>
                      <td className="py-0.5 pl-2 pr-0 align-top">
                        <label className="flex size-10 cursor-pointer items-center justify-center">
                        <Checkbox
                          aria-label={`Select ${row.name}`}
                          checked={selected[row.user_id] !== undefined}
                          onCheckedChange={(checked) =>
                            setSelected((current) => {
                              const next = { ...current }
                              if (checked === true) next[row.user_id] = row.name
                              else delete next[row.user_id]
                              return next
                            })
                          }
                        />
                        </label>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <button
                          type="button"
                          onClick={() => setViewing(row)}
                          className="block max-w-full rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="block truncate font-medium text-foreground">{row.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {[row.employee_code, row.department_name].filter(Boolean).join(' · ') || 'No department'}
                          </span>
                        </button>
                        <div className="mt-1.5 flex flex-col gap-1.5 md:hidden">
                          <ShiftCell row={row} />
                          <WeekStrip week={row.week} color={row.shift_color} size="sm" muted={row.kind === 'unset'} />
                        </div>
                      </td>
                      <td className="hidden px-3 py-2.5 align-top md:table-cell">
                        <ShiftCell row={row} />
                      </td>
                      <td className="hidden px-3 py-2.5 align-top md:table-cell">
                        {row.kind === 'unset' ? <span className="text-xs text-muted-foreground">—</span> : <WeekStrip week={row.week} color={row.shift_color} />}
                      </td>
                      {anySince && (
                        <td className="hidden px-4 py-2.5 align-top text-xs tabular-nums text-muted-foreground xl:table-cell">
                          {row.since ? row.since.slice(0, 10) : '—'}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {!isLoading && rows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <p className="text-sm tabular-nums text-muted-foreground">
                  {(meta.page - 1) * meta.per_page + 1}–{Math.min(meta.page * meta.per_page, meta.total)} of {meta.total}
                </p>
                <div className="w-32">
                  <Select
                    aria-label="People per page"
                    size="sm"
                    value={String(perPage)}
                    onChange={(next) => setPerPage(Number(next))}
                    options={[25, 50, 100].map((count) => ({ value: String(count), label: `${count} a page` }))}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setPage(Math.max(1, page - 1))} disabled={meta.page <= 1}>
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  Previous
                </Button>
                <span className="text-sm tabular-nums text-muted-foreground">
                  {meta.page} / {Math.max(1, meta.total_pages)}
                </span>
                <Button variant="outline" size="sm" onClick={() => setPage(page + 1)} disabled={meta.page >= meta.total_pages}>
                  Next
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <PersonScheduleSheet
        row={viewing}
        onOpenChange={(next) => { if (!next) setViewing(null) }}
        onChange={(row) =>
          openAssign({
            people: [{ user_id: row.user_id, name: row.name }],
            shiftId: row.shift_id,
            customFor: { user_id: row.user_id, name: row.name, week: row.week },
          })
        }
        onChanged={async (message) => {
          await afterWrite(message)
          setViewing(null)
        }}
      />

      {assign && (
        <AssignScheduleDialog
          key={`assign-${assignKey}`}
          open
          onOpenChange={(next) => { if (!next) setAssign(null) }}
          shifts={shifts}
          initialShiftId={assign.shiftId}
          people={assign.people}
          departments={defaults.rows}
          initialDepartmentId={assign.departmentId}
          customFor={assign.customFor}
          onApplied={async (message) => {
            await afterWrite(message)
            setViewing(null)
          }}
        />
      )}

      <ScheduleSettingsDialog key={`settings-${settingsKey}`} open={settingsOpen} onOpenChange={setSettingsOpen} onSaved={(message) => setNotice(message)} />
    </div>
  )
}

/** The shift a person is on (or "Own hours", or "Not set"), with what is wrong with it if anything is. */
function ShiftCell({ row }: { row: ScheduleOverviewRow }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {row.kind === 'shift' ? (
        <span className="flex items-center gap-2 text-sm text-foreground">
          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: shiftPaint(row.shift_color) }} aria-hidden="true" />
          <span className="truncate">{row.shift_name ?? 'On a shift'}</span>
        </span>
      ) : row.kind === 'custom' ? (
        <span className="text-sm text-foreground">Own hours</span>
      ) : (
        <span>
          <StatusBadge variant="pending" size="sm" status="Not set" label="Not set" />
        </span>
      )}
      {row.kind !== 'unset' && <span className="truncate text-xs tabular-nums text-muted-foreground">{briefWeek(row.week)}</span>}
      {(row.drift || row.pending_request) && (
        <span className="flex flex-wrap gap-1">
          {row.drift && <StatusBadge variant="warning" size="sm" label="Hours differ" />}
          {row.pending_request && <StatusBadge variant="processing" size="sm" label="Asked for a change" />}
        </span>
      )}
    </div>
  )
}
