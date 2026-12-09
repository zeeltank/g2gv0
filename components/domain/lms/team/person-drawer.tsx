'use client'

import React from 'react'
import { Plus, UserX } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { useTeamPerson, type ReminderLedger } from '@/hooks/use-team-learning'
import type { TeamCourse, TeamPersonDetail, TeamPersonRow } from '@/services/lms'
import {
  canRemindCourse,
  certificatePhrase,
  courseBadge,
  dueInfo,
  learningLine,
  plural,
  reminderKey,
} from '@/lib/lms/team-learning'
import { DuePhrase, ProgressLine, ReminderButton, ReminderNote, toneText } from './team-parts'

/**
 * THE PERSON DRAWER: one person's courses, with the two things a manager can do about them.
 *
 * The courses come from GET /lms/team/people/{id}, already ordered by what needs attention (overdue, then the other open courses by due date, then completed,
 * then requests still waiting for HR). The drawer is the shared Sheet, so Esc, the focus trap and returning focus to the row that opened it are Radix's. It never
 * shows a person the server did not return: a 404 (they left the team, or the link is old) is a message, not a stale copy of the row.
 */

/** Who a course is being requested for, and which courses they already have (so the picker can say so before the server has to). */
export interface RequestTarget {
  userId: number
  name: string
  existingCourseIds: number[]
}

export function PersonDrawer({
  open,
  row,
  today,
  reminders,
  onClose,
  onRequestCourse,
}: {
  open: boolean
  /** The row that opened the drawer. It stays after the drawer closes, so the sheet can finish sliding out with its content. */
  row: TeamPersonRow | null
  today: Date
  reminders: ReminderLedger
  onClose: () => void
  onRequestCourse: (target: RequestTarget) => void
}) {
  const state = useTeamPerson(open && row ? row.user_id : null)
  const person = state.person
  const name = person?.name ?? row?.name ?? ''
  const employeeNo = person?.employee_no ?? row?.employee_no ?? null
  const department = person?.department ?? row?.department ?? null
  const meta = [employeeNo, department].filter((part): part is string => Boolean(part && part.trim())).join(' · ')

  const courses = person?.courses ?? []
  const hasOpenCourse = courses.some((course) => canRemindCourse(course))
  const generalKey = row ? reminderKey(row.user_id) : ''

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <div className="border-b border-border/60 px-4 pb-4 pt-6 sm:px-6">
          <SheetHeader className="mb-4 gap-1 pr-8">
            <SheetTitle className="text-lg font-semibold leading-snug">{name || 'Person'}</SheetTitle>
            <SheetDescription>{meta || 'Courses and what is due'}</SheetDescription>
          </SheetHeader>

          {person && <PersonTotals person={person} />}

          {row && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <ReminderButton
                entry={reminders.entries[generalKey]}
                label={`Send reminder to ${name}`}
                disabled={Boolean(person) && !hasOpenCourse}
                disabledReason="Nothing is open to remind about"
                onSend={() => void reminders.send(row.user_id, null, name)}
              />
              <Button
                type="button"
                size="sm"
                disabled={!person}
                onClick={() => onRequestCourse({ userId: row.user_id, name, existingCourseIds: courses.map((course) => course.course_id) })}
              >
                <Plus className="size-4" aria-hidden="true" />
                Request a course
              </Button>
            </div>
          )}
          {row && <ReminderNote entry={reminders.entries[generalKey]} className="mt-2" />}
        </div>

        <div className="flex-1 px-4 py-2 sm:px-6">
          {state.loading ? (
            <DrawerSkeleton />
          ) : state.error ? (
            state.error.status === 404 ? (
              <div className="flex flex-col items-center gap-3 py-12 text-center">
                <UserX className="size-8 text-muted-foreground" aria-hidden="true" />
                <p className="text-sm font-medium text-foreground">{state.error.message}</p>
                <p className="max-w-xs text-sm text-muted-foreground">They may have moved to another team. Close this and refresh the list.</p>
                <Button type="button" variant="outline" size="sm" onClick={onClose}>
                  Close
                </Button>
              </div>
            ) : (
              <ErrorState className="my-6 py-10" title="Couldn't load this person's courses" description={state.error.message} retry={state.retry} />
            )
          ) : courses.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-foreground">Nothing is assigned to {name.split(' ')[0] || 'this person'} yet</p>
              <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">Request a course and HR will review it. It appears here once it is assigned.</p>
            </div>
          ) : (
            <ul className="divide-y divide-border/60">
              {courses.map((course) => (
                <CourseItem
                  key={course.assignment_id ?? course.course_id}
                  course={course}
                  personId={row?.user_id ?? person?.user_id ?? 0}
                  personName={name}
                  today={today}
                  reminders={reminders}
                />
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

/** "1 of 4 completed · 2 in progress, 1 not started · 2 overdue", and how many requests are waiting for HR. */
function PersonTotals({ person }: { person: TeamPersonDetail }) {
  const totals = person.totals
  const line = learningLine({
    assigned: totals?.assigned ?? 0,
    not_started: totals?.not_started ?? 0,
    in_progress: totals?.in_progress ?? 0,
    completed: totals?.completed ?? 0,
    overdue: totals?.overdue ?? 0,
    next_due_date: null,
  })
  const waiting = totals?.pending_approval ?? 0

  return (
    <div className="space-y-1 text-sm">
      <p className="tabular-nums text-foreground">
        {line.primary}
        {line.secondary && <span className="text-muted-foreground"> · {line.secondary}</span>}
        {line.overdue > 0 && <span className={cn('ml-1 whitespace-nowrap', toneText('overdue'))}> · {line.overdue} overdue</span>}
      </p>
      {waiting > 0 && (
        <p className="text-muted-foreground">
          {waiting} {plural(waiting, 'request is', 'requests are')} waiting for HR approval
        </p>
      )}
    </div>
  )
}

function CourseItem({
  course,
  personId,
  personName,
  today,
  reminders,
}: {
  course: TeamCourse
  personId: number
  personName: string
  today: Date
  reminders: ReminderLedger
}) {
  const badge = courseBadge(course, today)
  const completed = course.status === 'completed'
  const pending = course.status === 'pending_approval'
  const due = dueInfo(course.due_date, today)
  const certificate = certificatePhrase(course.certificate, today)
  const entry = reminders.entries[reminderKey(personId, course.course_id)]
  const title = course.title ?? 'Untitled course'

  return (
    <li className="space-y-3 py-4">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm font-medium leading-snug text-foreground">{title}</p>
        <StatusBadge variant={badge.variant} size="sm" className="shrink-0">
          {badge.label}
        </StatusBadge>
      </div>

      {pending ? (
        <p className="text-sm text-muted-foreground">
          {course.requested_by ? `Requested by ${course.requested_by}. ` : ''}HR has not decided yet.
          {course.due_date ? ` Requested due date ${due.dateLabel}.` : ''}
        </p>
      ) : (
        <>
          {completed ? (
            course.assignment_type && <p className="text-xs text-muted-foreground">{course.assignment_type}</p>
          ) : (
            <DuePhrase info={due} note={course.assignment_type ?? undefined} />
          )}
          <ProgressLine value={completed ? 100 : course.progress} tone={completed ? 'success' : 'primary'} label={`Progress in ${title}`} />
        </>
      )}

      {certificate && <p className={cn('text-xs', certificate.tone === 'overdue' || certificate.tone === 'soon' ? toneText(certificate.tone) : 'text-muted-foreground')}>{certificate.text}</p>}

      {course.version_note && <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">{course.version_note}</p>}

      {canRemindCourse(course) && (
        <div className="space-y-1">
          <ReminderButton
            entry={entry}
            variant="ghost"
            idleText="Remind"
            label={`Send reminder to ${personName} about ${title}`}
            onSend={() => void reminders.send(personId, course.course_id, personName)}
            className="-ml-2"
          />
          <ReminderNote entry={entry} />
        </div>
      )}
    </li>
  )
}

function DrawerSkeleton() {
  return (
    <div className="divide-y divide-border/60" role="status" aria-busy="true" aria-label="Loading courses">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="space-y-3 py-4" aria-hidden="true">
          <div className="flex items-start justify-between gap-3">
            <Skeleton className="h-4 w-48 max-w-full" />
            <Skeleton className="h-5 w-20" />
          </div>
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-1.5 w-full" />
        </div>
      ))}
    </div>
  )
}
