'use client'

/**
 * A CRM record's own slice of the Task-Management calendar — every Event
 * (call/meeting/follow-up) scheduled against THIS Lead/Contact/Organization/
 * Opportunity/Ticket, read through the new
 * `/task-management/calendar/events/linked/{type}/{id}` endpoint rather than
 * the whole date-range feed. No new table: this is a filtered view over
 * `task_management_calendar_events`, the same entity CreateEventModal and
 * EventDetailsDrawer already read and write — reused here rather than a
 * parallel CRM-only calendar, per this gap's own brief.
 */

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { CalendarClock, ListPlus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Spinner } from '@/components/ui/spinner'
import { CreateEventModal } from '@/components/domain/task/create-event-modal'
import { EventDetailsDrawer } from '@/components/domain/task/event-details-drawer'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { TASK_MY_TASKS_ACCESS_LINK } from '@/lib/gtg-navigation'
import { myTasksTaskHref } from '@/lib/task/task-link'
import { taskService } from '@/services/task'
import { companyActivityService } from '@/services/crm/contacts'
import type { CompanyActivityScope, PersonTag } from '@/types/crm'
import type { CalendarEvent } from '@/types/task-management'
import type { LinkedRecordType } from './linked-record-picker'
import { WhoChip } from './people/who-chip'

interface Props {
  linkedType: LinkedRecordType
  linkedId: string
  /** Shown in the create modal's caption ("Linking to: <recordLabel>"). */
  recordLabel: string
  /**
   * An organization's page only (S18): which events it lists, its own (`company`) or its own and its people's (`people`, each tagged with whose it is).
   * Left out, the tab reads the record's own events as it always did.
   */
  include?: CompanyActivityScope
}

function formatWhen(event: CalendarEvent): string {
  const start = new Date(event.start_at.replace(' ', 'T'))
  return event.all_day
    ? start.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
    : start.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function statusClasses(status: CalendarEvent['status']): string {
  if (status === 'Held') return 'bg-success/15 text-success'
  if (status === 'Cancelled') return 'bg-destructive/15 text-destructive'
  return 'bg-muted text-muted-foreground'
}

/** An event of the record as the server lists it: with the id of the task it already has in its owner's My Tasks (chain effort W5), or null. */
type ScheduleRow = CalendarEvent & PersonTag & { task_id?: string | null }

export function CrmScheduleTab({ linkedType, linkedId, recordLabel, include }: Props) {
  const [events, setEvents] = useState<ScheduleRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // What the person asked to add: a meeting or call (an event), or a task. The mode outlives the form closing, so the form does not change under its own closing animation.
  const [createOpen, setCreateOpen] = useState(false)
  const [createMode, setCreateMode] = useState<'event' | 'task'>('event')
  const startCreate = (mode: 'event' | 'task') => { setCreateMode(mode); setCreateOpen(true) }
  const [openEventId, setOpenEventId] = useState<string | null>(null)
  const { resolveAccessLink } = useSidebarNavigation()
  const myTasks = resolveAccessLink(TASK_MY_TASKS_ACCESS_LINK)
  const me = getLaravelContext().userId

  const load = useCallback(async () => {
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) {
      setError('Your ERP session is unavailable. Please sign in again.')
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const response = include && linkedType === 'ORGANIZATION'
        ? await companyActivityService.schedule(context, linkedId, include)
        : await taskService.getLinkedCalendarEvents(context, linkedType, linkedId)
      setEvents(response.data.entries)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load scheduled activities.')
    } finally {
      setLoading(false)
    }
  }, [linkedType, linkedId, include])

  useEffect(() => {
    // Deferred so this load's first setState lands after this render, same
    // reasoning every other CRM tab's own load effect already follows.
    queueMicrotask(() => { void load() })
  }, [load])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">Scheduled Activities</h3>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => startCreate('task')}>
            <ListPlus className="mr-1.5 size-4" aria-hidden="true" />
            Add task
          </Button>
          <Button size="sm" onClick={() => startCreate('event')}>
            <Plus className="mr-1.5 size-4" aria-hidden="true" />
            Schedule meeting/call
          </Button>
        </div>
      </div>

      {error && <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}

      {loading && (
        <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Spinner className="size-4" />
          Loading scheduled activities…
        </div>
      )}

      {!loading && events.length === 0 && !error && (
        <EmptyState
          icon={<CalendarClock className="size-8" aria-hidden="true" />}
          title="Nothing scheduled yet"
          description="Add a task, or book a call or meeting, against this record."
          action={(
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button size="sm" variant="outline" onClick={() => startCreate('task')}>
                <ListPlus className="mr-1.5 size-4" aria-hidden="true" />
                Add task
              </Button>
              <Button size="sm" onClick={() => startCreate('event')}>
                <Plus className="mr-1.5 size-4" aria-hidden="true" />
                Schedule meeting/call
              </Button>
            </div>
          )}
        />
      )}

      {!loading && events.length > 0 && (
        <div className="divide-y divide-border rounded-lg border border-border">
          {events.map((event) => {
            // The task this event already has in its owner's My Tasks. A link only for its owner (a task is opened by the person it is in the list of); anyone else is told it exists.
            const taskHref = event.task_id && event.owner_id === me ? myTasksTaskHref(myTasks, event.task_id) : null
            return (
              <div key={event.id} data-schedule-row={event.id} className="flex flex-wrap items-center transition-colors hover:bg-accent">
                <button
                  type="button"
                  onClick={() => setOpenEventId(event.id)}
                  className="flex min-w-0 flex-1 items-center justify-between gap-3 p-3 text-left"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{event.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{formatWhen(event)}</p>
                  </div>
                  <span className="flex shrink-0 items-center gap-2">
                    <WhoChip row={event} />
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusClasses(event.status)}`}>
                      {event.status}
                    </span>
                  </span>
                </button>
                {event.task_id && (
                  taskHref
                    ? <Link href={taskHref} data-task-link className="shrink-0 px-3 py-2 text-xs font-medium text-primary underline-offset-4 hover:underline">Task in My Tasks</Link>
                    : <span data-task-badge className="shrink-0 px-3 py-2 text-xs text-muted-foreground">{event.owner_id === me ? 'Task in My Tasks' : 'Task in the owner’s My Tasks'}</span>
                )}
              </div>
            )
          })}
        </div>
      )}

      <CreateEventModal
        isOpen={createOpen}
        mode={createMode}
        onClose={() => setCreateOpen(false)}
        onCreated={() => { setCreateOpen(false); void load() }}
        initialLink={{ type: linkedType, id: linkedId, label: recordLabel }}
      />
      <EventDetailsDrawer
        eventId={openEventId}
        open={openEventId !== null}
        onClose={() => setOpenEventId(null)}
        onUpdated={() => void load()}
      />
    </div>
  )
}
