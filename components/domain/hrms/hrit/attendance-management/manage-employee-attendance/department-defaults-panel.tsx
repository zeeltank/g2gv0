'use client'

import { AlertTriangle, Check, UserPlus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import type { useDepartmentDefaults } from '@/hooks/use-department-defaults'
import type { DepartmentDefault } from '@/services/hrms/schedules'
import type { Shift } from '@/services/organization/shifts'

const NONE = '__none__'

/**
 * The shift a new hire in each department starts on.
 *
 * Choosing one saves at once and rewrites NOBODY: it is read when somebody is hired. Putting the people
 * who are already in a department on that shift is the button at the end of the row, which opens the
 * assign dialog with the department and the shift filled in, and shows what it would change first.
 */
export function DepartmentDefaultsPanel({
  defaults,
  shifts,
  onApplyToPeople,
}: {
  defaults: ReturnType<typeof useDepartmentDefaults>
  shifts: ReadonlyArray<Shift>
  onApplyToPeople: (department: DepartmentDefault) => void
}) {
  const { rows, isLoading, savingId, error, notice, setError, setNotice, save, refresh } = defaults
  const active = shifts.filter((shift) => Number(shift.status) === 1)

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        The shift a new hire starts on. People already in a department are not moved.
      </p>

      {notice && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground">
          <span className="flex items-center gap-2">
            <Check className="size-4 shrink-0 text-success" aria-hidden="true" />
            {notice}
          </span>
          <Button variant="ghost" size="sm" onClick={() => setNotice(null)}>Dismiss</Button>
        </div>
      )}

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2">
          <p className="flex items-center gap-2 text-sm text-destructive">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => void refresh()}>Retry</Button>
            <Button variant="ghost" size="sm" onClick={() => setError(null)}>Dismiss</Button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-12 w-full" />)}
        </div>
      ) : rows.length === 0 && !error ? (
        <div className="rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
          <h3 className="text-base font-semibold text-foreground">No departments yet</h3>
          <p className="mt-1 text-sm text-muted-foreground">Add a department under Organisation, then choose its shift here.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <ul>
            {rows.map((department) => (
              <li
                key={department.department_id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-2.5 last:border-b-0"
              >
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-sm font-medium text-foreground">{department.department_name}</p>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {department.employee_count} {department.employee_count === 1 ? 'person' : 'people'}
                  </p>
                </div>
                <div className="w-full sm:w-56">
                  <Select
                    aria-label={`Default shift for ${department.department_name}`}
                    size="sm"
                    disabled={savingId === department.department_id}
                    value={department.shift_id ? String(department.shift_id) : NONE}
                    onChange={(next) => void save(department.department_id, next === NONE ? null : Number(next))}
                    options={[
                      { value: NONE, label: 'No default' },
                      ...active.map((shift) => ({ value: String(shift.id), label: shift.name })),
                      // A default on a shift that has since been made inactive keeps its name instead of showing blank.
                      ...(department.shift_id && !active.some((shift) => shift.id === department.shift_id)
                        ? [{ value: String(department.shift_id), label: `${department.shift_name ?? 'A shift'} (inactive)` }]
                        : []),
                    ]}
                  />
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!department.shift_id || department.employee_count === 0}
                  onClick={() => onApplyToPeople(department)}
                  title="Put the people already in this department on its default shift"
                >
                  <UserPlus className="size-4" aria-hidden="true" />
                  Put its people on it
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
