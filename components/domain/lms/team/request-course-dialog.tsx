'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Loader2, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { useAuth } from '@/hooks/use-auth'
import { useTeamActions } from '@/hooks/use-team-learning'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { errorText } from '@/lib/lms/error-text'
import { lmsCatalogService, type CatalogCourse, type TeamRequestCourseResult } from '@/services/lms'
import { REQUEST_NOTE_MAX, requestProblem, toDayString } from '@/lib/lms/team-learning'
import type { RequestTarget } from './person-drawer'

/**
 * REQUEST A COURSE for somebody on the team.
 *
 * A manager asks; HR decides. The request lands in the Assignments approval queue as pending and the person is not assigned until HR approves it, which the
 * dialog says before it is sent and again after. HR and administrators get a second choice, "Assign now", which enrols the person at once (the server refuses
 * `approve` for anybody else with 403, so the choice is not even drawn for them).
 *
 * The course picker reads the same catalogue the Assignments screen's picker reads (active courses, searched on the server). A course the person already has
 * is shown and marked, not hidden, so the manager sees why it cannot be picked; the server still answers 409 if one slips through (a request made in another
 * tab a second ago), and that sentence is shown inside the dialog, where the person is looking.
 *
 * The dialog is the shared Radix Dialog: Esc, the focus trap and returning focus to the button that opened it are the library's. While the request is in flight
 * Esc, a click outside and Close are held back so the answer cannot be lost.
 */

type AssignmentType = 'Mandatory' | 'Recommended' | 'Optional'
const ASSIGNMENT_TYPES: readonly AssignmentType[] = ['Mandatory', 'Recommended', 'Optional']

export function RequestCourseDialog({
  open,
  target,
  canAssignDirectly,
  today,
  onClose,
}: {
  open: boolean
  target: RequestTarget | null
  canAssignDirectly: boolean
  today: Date
  onClose: () => void
}) {
  const actions = useTeamActions()
  const courseInputRef = useRef<HTMLInputElement>(null)
  const doneButtonRef = useRef<HTMLButtonElement>(null)

  const [course, setCourse] = useState<CatalogCourse | null>(null)
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [direct, setDirect] = useState(false)
  const [type, setType] = useState<AssignmentType>('Mandatory')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState<TeamRequestCourseResult | null>(null)
  // Courses requested in this dialog, so "Request another" cannot pick the one just sent.
  const [requested, setRequested] = useState<number[]>([])

  const ids = useId()
  const first = (target?.name ?? '').trim().split(/\s+/)[0] || 'this person'
  const minDate = useMemo(() => toDayString(today), [today])
  const taken = useMemo(() => [...(target?.existingCourseIds ?? []), ...requested], [target, requested])
  const wantsDirect = canAssignDirectly && direct

  const reset = () => {
    setCourse(null)
    setDueDate('')
    setNote('')
    setDirect(false)
    setType('Mandatory')
    setProblem(null)
    setDone(null)
  }

  const submit = async () => {
    if (!target || busy) return

    const draftProblem = requestProblem({ courseId: course?.id ?? null, dueDate, note }, today)
    if (draftProblem || !course) {
      setProblem(draftProblem ?? 'Choose a course.')
      return
    }

    setBusy(true)
    setProblem(null)

    const outcome = await actions.requestCourse({
      user_id: target.userId,
      course_id: course.id,
      ...(dueDate ? { due_date: dueDate } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(wantsDirect ? { approve: true, assignment_type: type } : {}),
    })

    setBusy(false)

    if (outcome.ok) {
      setRequested((current) => [...current, course.id])
      setDone(outcome.result)
      return
    }

    // 409 (already assigned, already waiting, already completed), 404, 403 and 422 all arrive as the server's own sentence.
    setProblem(outcome.message)
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent
        className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-md"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (done) doneButtonRef.current?.focus()
          else courseInputRef.current?.focus()
        }}
        onEscapeKeyDown={(event) => {
          if (busy) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (busy) event.preventDefault()
        }}
      >
        {done ? (
          <div role="status" className="flex flex-col items-center gap-3 pt-2 text-center">
            <CheckCircle2 className="size-8 text-success" aria-hidden="true" />
            <DialogHeader className="mb-0 items-center">
              <DialogTitle>{done.approval_status === 'approved' ? 'Course assigned' : 'Request sent to HR'}</DialogTitle>
              <DialogDescription>
                {done.course ?? course?.display_name ?? 'The course'} for {target?.name}
              </DialogDescription>
            </DialogHeader>
            <StatusBadge variant={done.approval_status === 'approved' ? 'active' : 'pending'}>
              {done.approval_status === 'approved' ? 'Assigned' : 'Waiting for HR approval'}
            </StatusBadge>
            <p className="max-w-sm text-sm text-muted-foreground">
              {done.approval_status === 'approved'
                ? `${first} is enrolled and can start now.`
                : `HR approves or rejects it in the Assignments approval queue. ${first} is not assigned until HR approves, and the request shows on ${first}'s list as waiting for HR.`}
            </p>
            <DialogFooter className="mt-2 w-full justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  reset()
                  queueMicrotask(() => courseInputRef.current?.focus())
                }}
              >
                Request another
              </Button>
              <Button ref={doneButtonRef} type="button" onClick={onClose}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
            className="grid gap-4"
          >
            <DialogHeader className="mb-0">
              <DialogTitle>Request a course for {target?.name}</DialogTitle>
              <DialogDescription>
                {wantsDirect
                  ? `${first} is enrolled straight away. There is no approval step.`
                  : `HR reviews the request in the Assignments approval queue. ${first} is assigned the course only after HR approves it.`}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-1.5">
              <Label htmlFor={`${ids}-course`} required>
                Course
              </Label>
              <CoursePicker value={course} onChange={setCourse} takenIds={taken} disabled={busy} inputId={`${ids}-course`} inputRef={courseInputRef} />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`${ids}-due`}>Due date (optional)</Label>
              <Input
                id={`${ids}-due`}
                type="date"
                min={minDate}
                value={dueDate}
                disabled={busy}
                onChange={(event) => {
                  setDueDate(event.target.value)
                  setProblem(null)
                }}
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`${ids}-note`}>Note for HR (optional)</Label>
              <Textarea
                id={`${ids}-note`}
                rows={3}
                value={note}
                disabled={busy}
                onChange={(event) => {
                  setNote(event.target.value)
                  setProblem(null)
                }}
                aria-describedby={`${ids}-note-count`}
                placeholder="Why this course, and why now"
              />
              <p
                id={`${ids}-note-count`}
                className={cn('text-right text-xs tabular-nums', [...note].length > REQUEST_NOTE_MAX ? 'font-medium text-destructive' : 'text-muted-foreground')}
              >
                {[...note].length} / {REQUEST_NOTE_MAX}
              </p>
            </div>

            {canAssignDirectly && (
              <fieldset className="grid gap-2" disabled={busy}>
                <legend className="mb-1 text-sm font-medium text-foreground">What happens next</legend>
                <label className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
                  <input type="radio" name={`${ids}-how`} className="mt-1" checked={!direct} onChange={() => setDirect(false)} />
                  <span>
                    Request for HR approval
                    <span className="block text-xs text-muted-foreground">It waits in the approval queue.</span>
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
                  <input type="radio" name={`${ids}-how`} className="mt-1" checked={direct} onChange={() => setDirect(true)} />
                  <span>
                    Assign now
                    <span className="block text-xs text-muted-foreground">{first} is enrolled at once, without approval.</span>
                  </span>
                </label>

                {direct && (
                  <div role="radiogroup" aria-label="Assignment type" className="ml-6 flex flex-wrap gap-1 rounded-lg border border-border/60 bg-muted/50 p-1">
                    {ASSIGNMENT_TYPES.map((option) => (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={type === option}
                        onClick={() => setType(option)}
                        className={cn(
                          'rounded-md px-3 py-1 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50',
                          type === option ? 'bg-background font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                )}
              </fieldset>
            )}

            {problem && (
              <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-[color-mix(in_oklab,var(--destructive)_50%,var(--foreground))]">
                {problem}
              </div>
            )}

            <DialogFooter className="mt-0">
              <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy} aria-busy={busy}>
                {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {busy ? 'Sending' : wantsDirect ? 'Assign now' : 'Request for HR approval'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

/* ─── The course picker ────────────────────────────────────────────────────── */

/**
 * A search box over a list of active courses, drawn inline (not a floating popup) so it sits inside the dialog's focus trap and scrolls with the wheel.
 * Arrow keys move through the courses that can be picked, Enter picks the highlighted one. Once a course is chosen the list gives way to the choice and a
 * Change button, which puts the cursor back in the box.
 */
function CoursePicker({
  value,
  onChange,
  takenIds,
  disabled,
  inputId,
  inputRef,
}: {
  value: CatalogCourse | null
  onChange: (course: CatalogCourse | null) => void
  takenIds: number[]
  disabled: boolean
  inputId: string
  inputRef: React.RefObject<HTMLInputElement | null>
}) {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  const listId = useId()

  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [highlight, setHighlight] = useState(0)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 300)
    return () => clearTimeout(timer)
  }, [search])

  const query = useQuery({
    queryKey: ['lms-team-course-picker', context.subInstituteId, debounced],
    queryFn: async () => (await lmsCatalogService.getCourses(context, { search: debounced || undefined, perPage: 20, status: 1 })).data ?? [],
    enabled: isLaravelContextReady(context) && value === null,
    staleTime: 30_000,
  })

  const courses = query.data ?? []
  const pickable = courses.filter((course) => !takenIds.includes(course.id))
  const active = pickable[Math.min(highlight, Math.max(0, pickable.length - 1))]

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-input bg-background px-3 py-2">
        <span className="min-w-0 text-sm text-foreground">
          <span className="block truncate font-medium">{value.display_name}</span>
          {(value.subject_code || value.subject_type) && <span className="block truncate text-xs text-muted-foreground">{value.subject_code || value.subject_type}</span>}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => {
            onChange(null)
            queueMicrotask(() => inputRef.current?.focus())
          }}
        >
          <X className="size-4" aria-hidden="true" />
          Change
        </Button>
      </div>
    )
  }

  return (
    <div className="grid gap-2">
      <Input
        ref={inputRef}
        id={inputId}
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active ? `${listId}-${active.id}` : undefined}
        autoComplete="off"
        placeholder="Search active courses"
        value={search}
        disabled={disabled}
        onChange={(event) => {
          setSearch(event.target.value)
          setHighlight(0)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setHighlight((current) => Math.min(current + 1, Math.max(0, pickable.length - 1)))
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            setHighlight((current) => Math.max(current - 1, 0))
          } else if (event.key === 'Enter' && active) {
            // Enter picks the highlighted course; it must not also submit the form around the box.
            event.preventDefault()
            onChange(active)
          }
        }}
      />

      <div
        id={listId}
        role="listbox"
        aria-label="Courses"
        aria-busy={query.isFetching}
        className="max-h-44 overflow-y-auto rounded-lg border border-border/80"
      >
        {query.isPending ? (
          <div className="space-y-2 p-3" aria-hidden="true">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : query.isError ? (
          <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span className="text-[color-mix(in_oklab,var(--destructive)_50%,var(--foreground))]">{errorText(query.error, 'Courses could not be loaded.')}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        ) : courses.length === 0 ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">{debounced ? `No active course matches "${debounced}".` : 'There are no active courses yet.'}</p>
        ) : (
          courses.map((course) => {
            const isTaken = takenIds.includes(course.id)
            const isActive = !isTaken && active?.id === course.id
            return (
              <div
                key={course.id}
                id={`${listId}-${course.id}`}
                role="option"
                aria-selected={isActive}
                aria-disabled={isTaken}
                // The mouse down is held so the box keeps focus: the pick then lands with the cursor still in the dialog.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => !isTaken && onChange(course)}
                className={cn(
                  'flex items-center justify-between gap-3 px-3 py-2 text-sm',
                  isTaken ? 'cursor-not-allowed text-muted-foreground' : 'cursor-pointer text-foreground hover:bg-surface-muted',
                  isActive && 'bg-surface-muted',
                )}
              >
                <span className="min-w-0 truncate">{course.display_name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{isTaken ? 'Already on their list' : course.subject_code || course.subject_type}</span>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
