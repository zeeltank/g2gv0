'use client'

import * as React from 'react'
import { AlertTriangle, Check, Pencil, Plus, RefreshCw, Trash2, UserPlus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/hooks/use-auth'
import { useDepartmentDefaults } from '@/hooks/use-department-defaults'
import { useShifts } from '@/hooks/use-shifts'
import { getLaravelContext } from '@/lib/laravel-context'
import {
  CATEGORIES,
  SHIFT_COLOR_TOKENS,
  briefWeek,
  categoryLabel,
  formatDuration,
  shiftPaint,
  weeklyMinutes,
} from '@/lib/hrms/shift-schedule'
import { cn } from '@/lib/utils'
import { shiftService, type Shift, type ShiftCategory } from '@/services/organization/shifts'
import { AssignScheduleDialog } from './assign-schedule-dialog'
import { ShiftEditor, type ShiftSaved } from './shift-editor'
import { WeekStrip } from './week-strip'

/** The line a shift's hours are read by: the week when the server sent it, else the headline. */
function hoursLine(shift: Shift): string {
  return shift.days && shift.days.length > 0 ? briefWeek(shift.days) : `${shift.start_time}–${shift.end_time}`
}

/**
 * The shifts of the organisation: what each one is, who is on it, and what to do next.
 *
 * Replaces the Shift Master page of Organisation, which now leads here. A shift is a weekly pattern
 * (a Saturday half-day is normal), so each row shows its week as a strip and its hours as a line.
 * "Put people on it" opens the same dialog the Schedules tab and the Directory use, with the preview.
 */
export function ShiftsTab({ onOpenPeople }: { onOpenPeople?: (shiftId: number) => void }) {
  const { user } = useAuth()
  const { shifts, isLoading, error, setError, reload } = useShifts()
  const defaults = useDepartmentDefaults()

  const [editing, setEditing] = React.useState<Shift | null>(null)
  const [preset, setPreset] = React.useState<ShiftCategory | null>(null)
  const [editorOpen, setEditorOpen] = React.useState(false)
  const [editorKey, setEditorKey] = React.useState(0)

  const [assigning, setAssigning] = React.useState<Shift | null>(null)
  const [assignKey, setAssignKey] = React.useState(0)

  const [deleting, setDeleting] = React.useState<Shift | null>(null)
  const [deleteBusy, setDeleteBusy] = React.useState(false)
  const [notice, setNotice] = React.useState('')

  const sorted = React.useMemo(
    () => [...shifts].sort((a, b) => Number(b.status) - Number(a.status) || a.name.localeCompare(b.name)),
    [shifts],
  )

  /** The first colour of the palette that no shift has yet; the first one again when all are taken. */
  const unusedColor = (SHIFT_COLOR_TOKENS.find((entry) => !shifts.some((shift) => shift.color === entry.value)) ?? SHIFT_COLOR_TOKENS[0]).value

  const openEditor = (shift: Shift | null, kind: ShiftCategory | null = null) => {
    setEditing(shift)
    setPreset(kind)
    setEditorKey((key) => key + 1)
    setEditorOpen(true)
  }

  const saved = async (result: ShiftSaved) => {
    setError('')
    const hints = result.warnings.length
    setNotice(hints > 0 ? `${result.message} ${hints} ${hints === 1 ? 'hint' : 'hints'} to look at.` : result.message)
    await reload({ quiet: true })
  }

  async function confirmDelete() {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      const response = await shiftService.remove(getLaravelContext(user), deleting.id)
      setDeleting(null)
      setNotice(response?.message || 'Shift deleted.')
      await reload({ quiet: true })
    } catch (cause) {
      // "3 employees are on this shift..." is a refusal, so it is an error and not a neutral note.
      setDeleting(null)
      setNotice('')
      setError(cause instanceof Error ? cause.message : 'Could not delete the shift.')
    } finally {
      setDeleteBusy(false)
    }
  }

  const activeCount = shifts.filter((shift) => Number(shift.status) === 1).length

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {isLoading ? 'Loading…' : `${shifts.length} ${shifts.length === 1 ? 'shift' : 'shifts'}${shifts.length > activeCount ? `, ${activeCount} active` : ''}`}
        </p>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => void reload()} disabled={isLoading} aria-label="Refresh the shifts">
            <RefreshCw className={cn('size-4', isLoading && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
          </Button>
          <Button size="sm" onClick={() => openEditor(null)}>
            <Plus className="size-4" aria-hidden="true" />
            Add shift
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

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2">
          <p className="flex items-center gap-2 text-sm text-destructive">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => void reload()}>Retry</Button>
            <Button variant="ghost" size="sm" onClick={() => setError('')}>Dismiss</Button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-14 w-full" />
          ))}
        </div>
      ) : shifts.length === 0 && !error ? (
        <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
          <div>
            <h3 className="text-base font-semibold text-foreground">No shifts yet</h3>
            <p className="mt-1 text-sm text-muted-foreground">Start from a kind of shift. You can change every hour.</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {CATEGORIES.filter((entry) => entry.id !== 'custom' && entry.id !== 'flexible').map((entry) => (
              <Button key={entry.id} variant="outline" size="sm" onClick={() => openEditor(null, entry.id)}>
                {entry.label}
              </Button>
            ))}
          </div>
        </div>
      ) : shifts.length > 0 ? (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th scope="col" className="px-4 py-2 font-medium">Shift</th>
                <th scope="col" className="hidden px-3 py-2 font-medium lg:table-cell">Week</th>
                <th scope="col" className="hidden px-3 py-2 text-right font-medium md:table-cell">Hours a week</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">People</th>
                <th scope="col" className="px-4 py-2 text-right font-medium"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((shift) => {
                const inactive = Number(shift.status) !== 1
                const people = shift.people_count ?? shift.employee_count ?? 0
                const hints = shift.warnings ?? []
                const total = weeklyMinutes(shift.days ?? [], shift.break_minutes)
                return (
                  <tr key={shift.id} className={cn('border-b border-border last:border-b-0 hover:bg-muted/40', inactive && 'text-muted-foreground')}>
                    <td className="px-4 py-3 align-top">
                      <div className="flex items-start gap-2.5">
                        <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: shiftPaint(shift.color) }} aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-x-2 font-medium text-foreground">
                            <span className="truncate">{shift.name}</span>
                            {shift.code && <span className="text-xs font-normal text-muted-foreground">{shift.code}</span>}
                            {inactive && <span className="text-xs font-normal text-muted-foreground">Inactive</span>}
                          </p>
                          <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                            {categoryLabel(shift.category)} · {hoursLine(shift)}
                            {shift.break_minutes ? ` · ${shift.break_minutes} min break` : ''}
                          </p>
                          <WeekStrip week={shift.days ?? []} color={shift.color} size="sm" className="mt-2 lg:hidden" />
                          {hints.length > 0 && (
                            <button
                              type="button"
                              onClick={() => openEditor(shift)}
                              title={hints.map((hint) => hint.message).join('\n')}
                              className="mt-1.5 inline-flex items-center gap-1 text-xs text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <AlertTriangle className="size-3.5 text-warning" aria-hidden="true" />
                              {hints.length} {hints.length === 1 ? 'hint' : 'hints'}
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-3 py-3 align-top lg:table-cell">
                      <WeekStrip week={shift.days ?? []} color={shift.color} />
                    </td>
                    <td className="hidden px-3 py-3 text-right align-top tabular-nums md:table-cell">
                      {total > 0 ? formatDuration(total) : '—'}
                    </td>
                    <td className="px-3 py-3 text-right align-top tabular-nums">
                      {onOpenPeople && people > 0 ? (
                        <button
                          type="button"
                          onClick={() => onOpenPeople(shift.id)}
                          className="rounded-sm text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={`${people} people on ${shift.name}. Show them.`}
                        >
                          {people}
                        </button>
                      ) : (
                        people
                      )}
                    </td>
                    <td className="px-4 py-2.5 align-top">
                      <div className="flex justify-end gap-0.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => { setAssigning(shift); setAssignKey((key) => key + 1) }}
                          disabled={inactive}
                          title={inactive ? 'An inactive shift cannot be given to anyone' : 'Put people on this shift'}
                        >
                          <UserPlus className="size-4" aria-hidden="true" />
                          <span className="hidden xl:inline">Assign</span>
                          <span className="sr-only xl:hidden">Put people on {shift.name}</span>
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => openEditor(shift)} aria-label={`Edit ${shift.name}`}>
                          <Pencil className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleting(shift)}
                          aria-label={`Delete ${shift.name}`}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <ShiftEditor
        key={`editor-${editorKey}`}
        open={editorOpen}
        onOpenChange={setEditorOpen}
        shift={editing}
        preset={preset}
        suggestedColor={unusedColor}
        onSaved={saved}
      />

      {assigning && (
        <AssignScheduleDialog
          key={`assign-${assignKey}`}
          open
          onOpenChange={(next) => { if (!next) setAssigning(null) }}
          shifts={shifts}
          initialShiftId={assigning.id}
          departments={defaults.rows}
          onApplied={async (message) => {
            setNotice(message)
            await reload({ quiet: true })
          }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => !next && !deleteBusy && setDeleting(null)}
        title={`Delete “${deleting?.name ?? ''}”?`}
        description={
          deleting && (deleting.people_count ?? deleting.employee_count ?? 0) > 0
            ? `${deleting.people_count ?? deleting.employee_count} ${(deleting.people_count ?? deleting.employee_count) === 1 ? 'person is' : 'people are'} on this shift, so it cannot be deleted. Move them to another shift first, or make it inactive.`
            : 'This removes the shift from the list. It cannot be undone.'
        }
        confirmLabel="Delete"
        busy={deleteBusy}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  )
}
