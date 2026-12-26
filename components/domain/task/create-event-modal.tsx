'use client'

import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { TimePicker } from '@/components/ui/time-picker'
import { localToday } from '@/lib/customer-products/format'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { taskService } from '@/services/task'
import { AttendeeEmailInput } from './attendee-email-input'
import { MemberPicker } from './member-picker'
import { RecurrenceRulePicker } from './recurrence-rule-picker'
import { addOneHourToDateTimeLocal } from './time-follow'
import { LinkedRecordPicker, type LinkedRecordType } from '@/components/domain/crm/linked-record-picker'
import type { RecurrenceRule } from '@/types/task-management'

interface Props {
  isOpen: boolean
  onClose: () => void
  onCreated: (message: string) => void
  /** Pre-fills start/end when opened from a calendar day-cell click. */
  initialDate?: string
  /** Pre-fills the "Link to a record" picker — e.g. opened from a CRM
   *  record's own Schedule tab (CrmScheduleTab). */
  initialLink?: { type: LinkedRecordType; id: string; label: string }
  /**
   * `event` (the default, and what the Task Calendar's "New Event" is): a meeting or call. `task` (a CRM record's "Add task", chain effort W5): the same event row, asked for as a task - a
   * title, a due date, an optional time and notes - because the assignment mirror makes a CRM-linked event the owner's task in My Tasks.
   */
  mode?: 'event' | 'task'
}

/** A task has no length, but the event it is stored as has to end: a task with a time is a short event. */
const TASK_MINUTES = 30

/**
 * What a task form's answers become: the event's start and end, as the server stores them (`yyyy-MM-dd HH:mm:ss`). No time is an all-day event on that date (the task then has a date and
 * no clock); a time is the start of a 30-minute event, which never runs past the end of that day.
 */
export function taskEventTimes(date: string, time: string | null): { start_at: string; end_at: string; all_day: boolean } {
  const clock = time && /^\d{2}:\d{2}/.test(time) ? time.slice(0, 5) : null
  if (!clock) return { start_at: `${date} 00:00:00`, end_at: `${date} 23:59:00`, all_day: true }
  const minutes = Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5)) + TASK_MINUTES
  const end = minutes >= 24 * 60 ? '23:59' : `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  return { start_at: `${date} ${clock}:00`, end_at: `${date} ${end}:00`, all_day: false }
}

/**
 * A genuine calendar Event (a meeting/call) — distinct from a Task.
 *
 * This is the ONLY place in the frontend that calls
 * POST /task-management/calendar/events. Without it, the backend's
 * task_management_calendar_events table has no way to ever be populated by a
 * real user — the calendar's "Add Task" button opens SelfTaskEntryModal
 * instead, which never reaches this endpoint at all.
 *
 * In `task` mode (a CRM record's "Add task") it asks for less: no location, attendees, repetition or reminder.
 */
export function CreateEventModal({ isOpen, onClose, onCreated, initialDate, initialLink, mode = 'event' }: Props) {
  const isTask = mode === 'task'
  const context = useMemo(() => getLaravelContext(), [])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [location, setLocation] = useState('')
  const [allDay, setAllDay] = useState(false)
  const [startAt, setStartAt] = useState('')
  const [endAt, setEndAt] = useState('')
  const [recurrence, setRecurrence] = useState<RecurrenceRule | null>(null)
  const [reminderMinutes, setReminderMinutes] = useState<number | null>(null)
  const [isPrivate, setIsPrivate] = useState(false)
  // Task mode only: the due date, and whether it has a time of day (and which).
  const [taskDate, setTaskDate] = useState('')
  const [withTime, setWithTime] = useState(false)
  const [taskTime, setTaskTime] = useState('09:00')
  // External-email invitees, collected before the event exists - sent as
  // individual invites once creation succeeds and a real event id exists.
  // An internal-user picker is left out of this create-time flow: this modal
  // stays a lightweight "set up the meeting" form, not an assignment form.
  const [attendeeEmails, setAttendeeEmails] = useState<string[]>([])
  // Internal employees, alongside (not replacing) external email invitees -
  // CRM's own Events form is employee-only; external email is this app's
  // existing superset, worth keeping rather than a regression to fix.
  const [attendeeUserIds, setAttendeeUserIds] = useState<string[]>([])
  const [employeeOptions, setEmployeeOptions] = useState<Array<{ id: string; name: string }>>([])
  const [linkedType, setLinkedType] = useState<LinkedRecordType | null>(null)
  const [linkedId, setLinkedId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    // A task has no attendees to pick, so it does not ask for the employees to pick them from.
    if (!isOpen || isTask) return
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) return

    let active = true
    queueMicrotask(() => {
      if (!active) return
      taskService.getProjectOptions(context)
        .then((response) => { if (active) setEmployeeOptions(response.data.users) })
        .catch(() => { /* the form still works with email invitees only */ })
    })
    return () => { active = false }
  }, [isOpen, isTask])

  // Reset the form the moment this opens — set-during-render (not inside an
  // effect), the same escape from the cascading-render lint rule
  // create-task-modal.tsx's own `seed`/`seededFrom` STATE pair already uses.
  // A plain boolean ref would read as cleaner but this project's hooks lint
  // forbids reading `.current` during render at all (refs may only be read
  // in effects/handlers) — state is the only render-safe way to compare
  // "have I already seeded this open".
  const [seededOpen, setSeededOpen] = useState(false)
  if (isOpen && !seededOpen) {
    setSeededOpen(true)
    const day = initialDate ?? new Date().toISOString().slice(0, 10)
    setTitle('')
    setDescription('')
    setLocation('')
    setAllDay(false)
    setStartAt(`${day}T10:00`)
    setEndAt(`${day}T11:00`)
    setRecurrence(null)
    setReminderMinutes(null)
    setIsPrivate(false)
    // The due date of a task starts on the person's own today (the event's default above is the UTC date, which is yesterday for the first hours of an Indian morning).
    setTaskDate(initialDate ?? localToday())
    setWithTime(false)
    setTaskTime('09:00')
    setAttendeeEmails([])
    setAttendeeUserIds([])
    setLinkedType(initialLink?.type ?? null)
    setLinkedId(initialLink?.id ?? null)
    setError('')
  } else if (!isOpen && seededOpen) {
    setSeededOpen(false)
  }

  const submit = async () => {
    const trimmed = title.trim()
    if (!trimmed || (isTask ? !taskDate : !startAt || !endAt)) return

    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) {
      setError('Your ERP session is unavailable. Please sign in again.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      if (isTask) {
        // The same event row, with only what a task has. The server makes the task in My Tasks from it (the assignment mirror), for the person it is created for: the caller.
        await taskService.createCalendarEvent(context, {
          title: trimmed,
          description: description.trim() || undefined,
          ...taskEventTimes(taskDate, withTime ? taskTime : null),
          visibility: isPrivate ? 'PRIVATE' : 'PUBLIC',
          linked_type: linkedType ?? undefined,
          linked_id: linkedId ?? undefined,
        })
        onCreated('Task added.')
        onClose()
        return
      }

      const response = await taskService.createCalendarEvent(context, {
        title: trimmed,
        description: description.trim() || undefined,
        location: location.trim() || undefined,
        // datetime-local has no seconds/zone; the server stores it as given.
        start_at: startAt.replace('T', ' '),
        end_at: endAt.replace('T', ' '),
        all_day: allDay,
        visibility: isPrivate ? 'PRIVATE' : 'PUBLIC',
        linked_type: linkedType ?? undefined,
        linked_id: linkedId ?? undefined,
      })

      let message = response.message
      if (recurrence) {
        const recurrenceResult = await taskService.upsertEventRecurrence(context, response.data.id, recurrence)
        message = `${message} ${recurrenceResult.data.created_count} more occurrence${recurrenceResult.data.created_count === 1 ? '' : 's'} created.`
      }
      if (reminderMinutes !== null) {
        await taskService.upsertEventReminder(context, response.data.id, reminderMinutes)
      }
      const attendeeCount = attendeeEmails.length + attendeeUserIds.length
      if (attendeeCount > 0) {
        await Promise.all([
          ...attendeeEmails.map((email) => taskService.inviteAttendee(context, response.data.id, undefined, email)),
          ...attendeeUserIds.map((userId) => taskService.inviteAttendee(context, response.data.id, userId)),
        ])
        message = `${message} ${attendeeCount} attendee${attendeeCount === 1 ? '' : 's'} invited.`
      }

      onCreated(message)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : isTask ? 'Unable to add that task.' : 'Unable to create that event.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden sm:max-w-xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>{isTask ? 'Add task' : 'New Event'}</DialogTitle>
          <DialogDescription>{isTask ? 'A task for you, about this record.' : 'A meeting or call on your calendar — separate from a task.'}</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
            <div className="space-y-1.5">
              <Label htmlFor="event-title">Title</Label>
              <Input id="event-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Weekly sync with design" autoFocus />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="event-description">{isTask ? 'Notes' : 'Description'}</Label>
              <Textarea id="event-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
            </div>

            {!isTask && (
              <div className="space-y-1.5">
                <Label htmlFor="event-location">Location</Label>
                <Input id="event-location" value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Conference Room A, or a meeting link" />
              </div>
            )}

            {!isTask && (
              <div className="flex items-center justify-between rounded-lg border p-3">
                <Label htmlFor="event-all-day" className="cursor-pointer">All day</Label>
                <Switch id="event-all-day" checked={allDay} onChange={(event) => setAllDay(event.target.checked)} />
              </div>
            )}

            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <Label htmlFor="event-private" className="cursor-pointer">Private</Label>
                <p className="text-xs text-muted-foreground">Hidden from everyone except you and anyone with elevated access.</p>
              </div>
              <Switch id="event-private" checked={isPrivate} onChange={(event) => setIsPrivate(event.target.checked)} />
            </div>

            {/* A task has a due date and, when the person wants one, a time of day: no "ends", no all-day switch. */}
            {isTask && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="task-due-date">Due date</Label>
                  <Input id="task-due-date" type="date" className="w-auto" value={taskDate} onChange={(event) => setTaskDate(event.target.value)} />
                </div>
                <div className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="task-with-time" className="cursor-pointer">Set a time</Label>
                    <Switch id="task-with-time" checked={withTime} onChange={(event) => setWithTime(event.target.checked)} />
                  </div>
                  {withTime && <TimePicker value={taskTime} onChange={setTaskTime} />}
                </div>
              </>
            )}

            {/* Date and time as separate inputs, matching CRM's own popup
                layout - not a single combined datetime-local field. Starts/
                Ends are each a FULL-width row, not a 2-column grid: squeezed
                into half the dialog, a date input plus TimePicker's
                clock-icon-and-two-dropdowns no longer fit side by side
                (confirmed live - the row overflowed and dragged the whole
                dialog into a horizontal scroll, cutting off unrelated rows). */}
            {!isTask && (<>
            <div className="space-y-1.5">
              <Label htmlFor="event-start-date">Starts</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input id="event-start-date" type="date" className="w-auto" value={startAt.slice(0, 10)} onChange={(event) => setStartAt(`${event.target.value}T${startAt.slice(11) || '00:00'}`)} />
                {!allDay && (
                  <TimePicker
                    value={startAt.slice(11)}
                    onChange={(next) => {
                      const nextStart = `${startAt.slice(0, 10)}T${next}`
                      setStartAt(nextStart)
                      setEndAt(addOneHourToDateTimeLocal(nextStart))
                    }}
                  />
                )}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="event-end-date">Ends</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input id="event-end-date" type="date" className="w-auto" value={endAt.slice(0, 10)} onChange={(event) => setEndAt(`${event.target.value}T${endAt.slice(11) || '23:59'}`)} />
                {!allDay && <TimePicker value={endAt.slice(11)} onChange={(next) => setEndAt(`${endAt.slice(0, 10)}T${next}`)} />}
              </div>
            </div>
            </>)}

            <LinkedRecordPicker
              context={context}
              type={linkedType}
              id={linkedId}
              onChange={(type, id) => { setLinkedType(type); setLinkedId(id) }}
              caption={initialLink ? `Linking to: ${initialLink.label}` : undefined}
            />

            {!isTask && (<>
            <RecurrenceRulePicker value={recurrence} onChange={setRecurrence} />

            <div className="space-y-1.5">
              <Label htmlFor="event-reminder">Reminder</Label>
              <Select
                value={reminderMinutes === null ? 'none' : String(reminderMinutes)}
                onChange={(value) => setReminderMinutes(value === 'none' ? null : Number(value))}
                options={[
                  { label: 'No reminder', value: 'none' },
                  { label: '5 minutes before', value: '5' },
                  { label: '30 minutes before', value: '30' },
                  { label: '1 hour before', value: '60' },
                  { label: '1 day before', value: '1440' },
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Invite employees</Label>
              <MemberPicker value={attendeeUserIds} options={employeeOptions} onChange={setAttendeeUserIds} placeholder="Invite an employee…" />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="event-attendee">Invite attendees (email)</Label>
              <AttendeeEmailInput value={attendeeEmails} onChange={setAttendeeEmails} />
            </div>
            </>)}

            {/* What a person is told about a task made here (the verified rules of the assignment mirror). */}
            {isTask && (
              <p data-add-task-help className="rounded-lg border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                The task is created for you. It shows in My Tasks when it is due within 7 days (a later one appears 7 days before; the Task Calendar shows it now). Change its title, date and time on this record, not in My Tasks.
                Completing the task marks the event Held.
              </p>
            )}

            {error &&<p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter className="shrink-0">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={submitting || !title.trim() || (isTask && !taskDate)}>
            {isTask ? (submitting ? 'Adding…' : 'Add task') : (submitting ? 'Creating…' : 'Create Event')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
