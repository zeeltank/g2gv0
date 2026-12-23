'use client'

import * as React from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  History,
  Info,
  Send,
  Undo2,
  XCircle,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { GtgPageHeader } from '@/components/shell/gtg-page-header'
import { AttendanceGrid } from '@/domain/organization/employee-directory-parts/attendance-grid'
import { ScheduleSummary } from '@/domain/hrms/hrit/attendance-management/manage-employee-attendance/schedule-summary'
import { useMyOfficeHours } from '@/hooks/use-my-office-hours'
import { useAuth } from '@/hooks/use-auth'
import { hasWorkingDay, normaliseWeek, type PersonSchedule } from '@/lib/hrms/shift-schedule'
import { HR_ADMIN_ROLES, ROLE_GROUPS } from '@/types/role'
import { DepartmentTemplateCompare } from './department-template-compare'
import { cn } from '@/lib/utils'
import type { ScheduleEntry, WorkingDay } from '@/services/organization/employee-directory'
import type { OfficeHoursDay } from '@/services/hrms'

/**
 * Roles the approval queue's own scope table (`hrms_leave_role_permissions`) is typically configured for:
 * admin/HR plus the two line-manager roles. Used only to soften the "you won't see your own request" note
 * below; it is a heuristic, not an authority check, because `approve_leave` is per-tenant configuration.
 */
const LIKELY_APPROVER_ROLES = [...HR_ADMIN_ROLES, ...ROLE_GROUPS.manager]

/** An empty week for somebody nobody has set hours for. Every day off: hours are never guessed for a person. */
const NO_DAYS: ScheduleEntry[] = (
  ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as WorkingDay[]
).map((day) => ({ day, working: false, in_time: null, out_time: null }))

/**
 * My office hours: what week I am on, and a request to change it.
 *
 * ── NOTHING HERE CHANGES PAY, AND THAT IS THE DESIGN ────────────────────────
 *
 * These are the roster columns, and they are a payroll input: PayrollController reads `saturday_in_date`
 * when counting 2nd-Saturday lateness, which is subtracted from payable days. So an employee writing them
 * directly would be an employee adjusting an input to their own pay. This screen therefore submits a
 * REQUEST. Only an HR approval writes the week, and the screen says so rather than letting somebody
 * discover it.
 *
 * ── THE TOP OF THE PAGE SAYS WHAT I AM ON ───────────────────────────────────
 *
 * A shift, hours of my own, or nothing set yet, with the week as a strip: the same block the Directory
 * and the Schedules tab draw. Nothing is guessed for somebody whose hours were never set: the editor
 * starts with every day off, not a Monday to Friday nobody chose.
 *
 * ── THE EDITOR IS REUSED, NOT REBUILT ──────────────────────────────────────
 *
 * `AttendanceGrid` edits a working week per day because the data is per day (a Saturday that finishes at
 * 14:00 next to a Monday that finishes at 18:00 is the common case). A second editor would drift.
 */
export default function MyOfficeHoursPage() {
  const { user } = useAuth()
  const {
    current, template, hasSchedule, departmentName, pending, history, shift, kind,
    isLoading, isSaving, error, notice, setError, setNotice,
    submit, withdraw,
  } = useMyOfficeHours()

  /** A hint, not a claim about this tenant's actual permission config. */
  const mayAlsoApprove = !!user && LIKELY_APPROVER_ROLES.includes(user.role)

  const [draft, setDraft] = React.useState<ScheduleEntry[] | null>(null)
  const [reason, setReason] = React.useState('')
  const [localError, setLocalError] = React.useState<string | null>(null)
  const [editing, setEditing] = React.useState(false)

  /**
   * What the editor starts from: my own recorded hours, else my department's template, else a week with
   * every day off. The department case is labelled, because starting from a department's hours and
   * starting from nothing look identical once the form is filled in.
   */
  const seed = React.useMemo<{ entries: ScheduleEntry[]; from: 'mine' | 'department' | 'none' }>(() => {
    if (hasSchedule && current.length > 0) return { entries: current.map(toEntry), from: 'mine' }
    if (template && template.length > 0) return { entries: template.map(toEntry), from: 'department' }
    return { entries: NO_DAYS, from: 'none' }
  }, [current, template, hasSchedule])

  const week = draft ?? seed.entries

  /** What I am on now, for the block at the top. An older server sends no `kind`, so it is worked out. */
  const schedule = React.useMemo<PersonSchedule>(() => {
    const days = normaliseWeek(current)
    const worked = hasWorkingDay(days)
    return {
      kind: kind ?? (shift ? 'shift' : worked ? 'custom' : 'unset'),
      shiftId: shift?.id ?? null,
      shiftName: shift?.name ?? null,
      color: shift?.color ?? null,
      category: (shift?.category as PersonSchedule['category']) ?? null,
      week: days,
      drift: false,
      driftDetail: null,
      since: null,
    }
  }, [current, kind, shift])

  const copyTemplate = () => {
    if (!template) return
    setDraft(template.map(toEntry))
  }

  /**
   * Only the weekdays that actually differ from what is recorded are sent. A weekday left out is left
   * exactly as it is. Sending all seven would make the employee the author of days they never thought
   * about, and the approval would stamp provenance on those days too, which later stops a department
   * apply touching them.
   */
  const changedDays = React.useMemo(() => {
    const byDay = new Map(current.map((day) => [day.weekday, day]))

    return week.filter((entry) => {
      const now = byDay.get(entry.day as OfficeHoursDay['weekday'])
      if (!now) return true
      const sameWorking = (now.is_working === true) === entry.working
      const sameIn = (now.in_time ?? null) === (entry.in_time ?? null)
      const sameOut = (now.out_time ?? null) === (entry.out_time ?? null)
      return !(sameWorking && sameIn && sameOut)
    })
  }, [week, current])

  const send = async () => {
    setLocalError(null)

    if (changedDays.length === 0) {
      setLocalError('Nothing has changed yet, so there is nothing to ask for.')
      return
    }
    if (!week.some((entry) => entry.working)) {
      setLocalError('Pick at least one working day.')
      return
    }
    for (const entry of changedDays) {
      if (entry.working && entry.in_time && entry.out_time && entry.out_time <= entry.in_time) {
        setLocalError(`${label(entry.day)}: the finish time has to be after the start time.`)
        return
      }
    }
    if (!reason.trim()) {
      setLocalError('Say why. Whoever reviews this needs to know.')
      return
    }

    const ok = await submit({
      week: changedDays.map((entry) => ({
        weekday: entry.day,
        is_working: entry.working,
        in_time: entry.working ? entry.in_time : null,
        out_time: entry.working ? entry.out_time : null,
      })),
      reason: reason.trim(),
    })

    if (ok) {
      setReason('')
      setDraft(null)
      setEditing(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    )
  }

  const latest = history[0]

  return (
    <div className="flex w-full flex-col gap-5">
      <GtgPageHeader
        title="My office hours"
        description="The days and times you are expected to work. Ask for a change and HR will review it."
      />

      {error && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>{error}</span>
            <Button variant="ghost" size="sm" onClick={() => setError(null)}>Dismiss</Button>
          </AlertDescription>
        </Alert>
      )}

      {notice && (
        <Alert className="border-border bg-card">
          <CheckCircle2 className="size-4 text-success" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span className="text-foreground">{notice}</span>
            <Button variant="ghost" size="sm" onClick={() => setNotice(null)}>Dismiss</Button>
          </AlertDescription>
        </Alert>
      )}

      <ScheduleSummary schedule={schedule} className="bg-card" />

      {/* ── pending ───────────────────────────────────────────────────── */}
      {pending && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                <Clock className="size-5 text-primary" aria-hidden="true" />
              </div>
              <div>
                <p className="font-semibold text-foreground">A change is waiting for review</p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Asked {pending.submitted_at?.slice(0, 10)} &mdash; &ldquo;{pending.reason}&rdquo;
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => void withdraw(pending.id)} disabled={isSaving}>
              <Undo2 className="size-4" aria-hidden="true" />
              Withdraw
            </Button>
          </div>

          <WeekDiff week={pending.week} current={pending.current_week} className="mt-3" />

          <p className="mt-3 text-xs text-muted-foreground">Your hours change only if this is approved.</p>

          {/*
            * The one question this screen cannot answer for itself: whether THIS person is also an
            * approver somewhere, in which case the team queue excludes their own request by design.
            * Shown only as a hint, worded as "if", never as a claim.
            */}
          {mayAlsoApprove && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-border bg-background/60 px-3 py-2">
              <Info className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <p className="text-xs leading-relaxed text-muted-foreground">
                If you approve office-hours requests for your team, this one will{' '}
                <strong className="text-foreground">not</strong> appear in your own queue: nobody can approve their own
                request. Someone else with approval rights needs to review it.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ── the most recent decision ──────────────────────────────────── */}
      {!pending && latest && (
        <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
          <div className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', latest.status === 'approved' ? 'bg-success/15' : 'bg-destructive/10')}>
            {latest.status === 'approved' ? (
              <CheckCircle2 className="size-5 text-success" aria-hidden="true" />
            ) : (
              <XCircle className="size-5 text-destructive" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-foreground">
              {latest.status === 'approved'
                ? `Applied${latest.applied_at ? ' on ' + latest.applied_at.slice(0, 10) : ''}${latest.reviewed_by_name ? ' by ' + latest.reviewed_by_name : ''}`
                : `Not approved${latest.reviewed_by_name ? ' by ' + latest.reviewed_by_name : ''}`}
            </p>
            {latest.reviewer_comment && (
              <p className="mt-0.5 text-sm text-muted-foreground">&ldquo;{latest.reviewer_comment}&rdquo;</p>
            )}
            {latest.status === 'approved' && (
              <p className="mt-1 text-xs text-muted-foreground">
                Your hours decide what counts as late. They apply from the day they were approved.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ── nobody has set your hours at all ──────────────────────────── */}
      {hasSchedule === false && schedule.kind === 'unset' && (
        <div className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/5 p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
          <p className="text-sm text-foreground">
            <strong className="font-semibold">Your schedule is not set.</strong>{' '}
            Until it is, lateness and absence cannot be worked out for you. Ask for your hours below.
          </p>
        </div>
      )}

      {/* ── the week ──────────────────────────────────────────────────── */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-foreground">{pending ? 'Your hours as they stand' : 'Your working week'}</h2>
            {seed.from === 'department' && (
              <p className="text-xs text-muted-foreground">
                Nothing is recorded for you yet, so this starts from {departmentName ?? 'your department'}&apos;s hours.
              </p>
            )}
          </div>

          {!pending && !editing && (
            <Button size="sm" onClick={() => setEditing(true)}>
              <Clock className="size-4" aria-hidden="true" />
              Ask for a change
            </Button>
          )}
        </div>

        {/*
          * The editor and the department's week, side by side. The comparison sits BESIDE the grid rather
          * than inside it, so the shared editor gains no props and its other callers do not change.
          */}
        <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1">
            <AttendanceGrid
              value={week}
              onChange={setDraft}
              // Read-only unless they have asked to change it, and always while something is pending:
              // editing a week whose fate is undecided would be editing a copy.
              disabled={!editing || !!pending || isSaving}
            />
          </div>

          <div className="lg:w-64 lg:shrink-0">
            <DepartmentTemplateCompare
              template={template}
              week={week}
              departmentName={departmentName}
              onCopy={copyTemplate}
              disabled={!editing || !!pending || isSaving}
            />
          </div>
        </div>

        {editing && !pending && (
          <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
            {changedDays.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Asking to change <strong className="text-foreground">{changedDays.map((entry) => label(entry.day)).join(', ')}</strong>.
                Other days stay as they are.
              </p>
            )}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="moh-reason">Why <span className="text-destructive">*</span></Label>
              <Input
                id="moh-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="I collect my child on Thursdays…"
                maxLength={255}
                autoComplete="off"
              />
            </div>

            <p className="text-xs text-muted-foreground">
              This is a request. Your hours change only when HR approves it, and from that day.
            </p>

            {localError && (
              <Alert variant="destructive">
                <AlertTriangle className="size-4" />
                <AlertDescription>{localError}</AlertDescription>
              </Alert>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void send()} disabled={isSaving}>
                <Send className="size-4" aria-hidden="true" />
                {isSaving ? 'Sending…' : 'Send for approval'}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setDraft(null)
                  setReason('')
                  setLocalError(null)
                  setEditing(false)
                }}
                disabled={isSaving}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* ── previous requests ─────────────────────────────────────────── */}
      {history.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-4">
          <h2 className="flex items-center gap-2 font-semibold text-foreground">
            <History className="size-4 text-muted-foreground" aria-hidden="true" />
            Previous requests
          </h2>
          <ul className="mt-3 flex flex-col gap-1.5">
            {history.map((row) => (
              <li key={row.id} className="flex flex-wrap items-start gap-2.5 rounded-lg px-2.5 py-2 transition-colors hover:bg-muted/40">
                {row.status === 'approved' ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                ) : (
                  <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-sm font-medium text-foreground">{row.status === 'approved' ? 'Approved' : 'Not approved'}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">{row.submitted_at?.slice(0, 10)}</span>
                  </div>
                  <p className="truncate text-sm text-foreground">{row.reason}</p>
                  {row.reviewer_comment && (
                    <p className="truncate text-xs text-muted-foreground">&ldquo;{row.reviewer_comment}&rdquo;</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/* ========================================================================== */

function label(day: string) {
  return day.charAt(0).toUpperCase() + day.slice(1)
}

/** OfficeHoursDay to the shared grid's ScheduleEntry. */
function toEntry(day: OfficeHoursDay): ScheduleEntry {
  return {
    day: day.weekday as WorkingDay,
    // null means never set, and the grid has no third state: false is the honest rendering of
    // "not recorded as a working day".
    working: day.is_working === true,
    in_time: day.in_time,
    out_time: day.out_time,
  }
}

/** Current vs requested, for a pending or decided request. */
function WeekDiff({
  week, current, className,
}: {
  week: OfficeHoursDay[]
  current: OfficeHoursDay[]
  className?: string
}) {
  const byDay = new Map(current.map((day) => [day.weekday, day]))

  const show = (day: OfficeHoursDay | null | undefined) => {
    if (!day) return '—'
    if (day.is_working === null) return 'not set'
    if (!day.is_working) return 'not worked'
    if (!day.in_time && !day.out_time) return 'worked, no hours'
    return `${day.in_time ?? '--:--'}–${day.out_time ?? '--:--'}`
  }

  return (
    <div className={cn('overflow-x-auto rounded border border-border bg-card', className)}>
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th scope="col" className="px-2 py-1.5 font-medium">Day</th>
            <th scope="col" className="px-2 py-1.5 font-medium">Now</th>
            <th scope="col" className="px-2 py-1.5 font-medium">You asked for</th>
          </tr>
        </thead>
        <tbody>
          {week.map((day) => (
            <tr key={day.weekday} className="border-b border-border last:border-0">
              <td className="px-2 py-1.5 font-medium text-foreground">{label(day.weekday)}</td>
              <td className="px-2 py-1.5 tabular-nums text-muted-foreground">{show(byDay.get(day.weekday))}</td>
              <td className="px-2 py-1.5 font-medium tabular-nums text-primary">{show(day)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
