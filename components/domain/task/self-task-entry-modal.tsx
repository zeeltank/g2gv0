'use client'

import { useEffect, useState } from 'react'
import { ListTodo, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { SearchableSelect, type SearchableOption } from '@/components/ui/searchable-select'
import { Textarea } from '@/components/ui/textarea'
import { TimePicker } from '@/components/ui/time-picker'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { quickAddProjectFields, quickAddRefusal } from '@/lib/task/project-link'
import { taskService } from '@/services/task'
import type { ProjectRecord, TaskStatusOption } from '@/types/task-management'
import { TaskCustomerField, useTaskCustomer } from './task-customer'
import { addOneHourToClock } from './time-follow'

interface Props {
  isOpen: boolean
  onClose: () => void
  onCreated: (message: string) => void
  /** Pre-fills the date when opened from a calendar empty-date click. */
  initialDate?: string
  /** Pre-fills the start time when opened from a week/day-view time-slot click. */
  initialTimeStart?: string
  /** Already fetched by the calendar's own load() — no extra call for this form alone. */
  statusOptions: TaskStatusOption[]
}

const SYSTEM_STATUS_FALLBACK: Array<{ label: string; value: string }> = [
  { label: 'Pending', value: 'PENDING' },
  { label: 'In Progress', value: 'IN-PROGRESS' },
  { label: 'On Hold', value: 'ON HOLD' },
  { label: 'Completed', value: 'COMPLETED' },
]

/**
 * CRM's own "Calendar" activity type: an employee logging their own work for
 * a day, richer than the one-line QuickAddTaskBar but not the full
 * assign-to-someone-else CreateTaskModal (locked-in #5). Always self-assigned
 * - no assignee picker exists here, matching quickAdd's own backend reach.
 */
export function SelfTaskEntryModal({ isOpen, onClose, onCreated, initialDate, initialTimeStart, statusOptions }: Props) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [completionRemarks, setCompletionRemarks] = useState('')
  const [date, setDate] = useState('')
  const [timeStart, setTimeStart] = useState('')
  const [timeEnd, setTimeEnd] = useState('')
  const [status, setStatus] = useState('PENDING')
  const [projectId, setProjectId] = useState('')
  const [workstreamId, setWorkstreamId] = useState('')
  const [projects, setProjects] = useState<ProjectRecord[]>([])
  const [workstreamOptions, setWorkstreamOptions] = useState<SearchableOption[]>([])
  const [workstreamsLoading, setWorkstreamsLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const projectOptions: SearchableOption[] = projects.map((project) => ({ value: project.id, label: project.name }))
  // Which company this work was for, when the chosen project does not already say it (the Customer Portal's staff side).
  const customer = useTaskCustomer({ open: isOpen, projectId, originalProjectId: '', project: projects.find((project) => project.id === projectId) })

  // Reset-on-open, the same set-during-render pattern create-event-modal.tsx
  // and create-task-modal.tsx already use (this project's hooks lint forbids
  // reading a ref during render, so a plain boolean ref can't stand in here).
  const [seededOpen, setSeededOpen] = useState(false)
  if (isOpen && !seededOpen) {
    setSeededOpen(true)
    setTitle(''); setDescription(''); setCompletionRemarks('')
    setDate(initialDate ?? new Date().toISOString().slice(0, 10))
    setTimeStart(initialTimeStart ?? ''); setTimeEnd('')
    setStatus('PENDING')
    setProjectId(''); setWorkstreamId(''); setWorkstreamOptions([])
    setError('')
    customer.reset()
  } else if (!isOpen && seededOpen) {
    setSeededOpen(false)
  }

  useEffect(() => {
    if (!isOpen) return
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) return

    let active = true
    queueMicrotask(() => {
      if (!active) return
      taskService.getProjectRecords(context, { perPage: 100, includeArchived: true })
        .then((response) => {
          if (!active) return
          setProjects(response.data.projects)
        })
        .catch(() => { /* the form still works with no project picked */ })
    })
    return () => { active = false }
  }, [isOpen])

  useEffect(() => {
    if (!projectId) {
      queueMicrotask(() => { setWorkstreamOptions([]); setWorkstreamId('') })
      return
    }
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) return

    let active = true
    queueMicrotask(() => {
      if (!active) return
      setWorkstreamsLoading(true)
      taskService.getProjectRecord(context, projectId)
        .then((response) => {
          if (!active) return
          setWorkstreamOptions((response.data.workstreams ?? []).map((workstream) => ({ value: workstream.id, label: workstream.name })))
        })
        .catch(() => { if (active) setWorkstreamOptions([]) })
        .finally(() => { if (active) setWorkstreamsLoading(false) })
    })
    return () => { active = false }
  }, [projectId])

  const submit = async () => {
    const trimmed = title.trim()
    if (!trimmed || !date || submitting) return

    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) {
      setError('Your ERP session is unavailable. Please sign in again.')
      return
    }

    // Checked before anything is sent: a project id that is not a number must stop here, not travel as null.
    let projectFields: ReturnType<typeof quickAddProjectFields>
    try {
      projectFields = quickAddProjectFields(projectId, workstreamId)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'That project could not be identified.')
      return
    }

    setSubmitting(true); setError('')
    try {
      // ONE request: the task and its project are written together on the server. The old second request (POST /projects/{id}/tasks)
      // needs a role an Employee does not have, answered 403 for everyone, and its failure was swallowed into the green success banner.
      // A refusal now creates nothing, so the form stays open with the person's text and the server's sentence in red.
      const response = await taskService.quickAddMyTask(context, trimmed, date, {
        description: description.trim() || undefined,
        time_start: timeStart || undefined,
        time_end: timeEnd || undefined,
        status,
        remarks: completionRemarks.trim() || undefined,
        ...projectFields,
      })

      // The task is saved; a refused customer is said with the success, not lost.
      const customerNote = await customer.save([String(response.data.id)])
      onCreated([response.message, customerNote].filter(Boolean).join(' '))
      onClose()
    } catch (reason) {
      setError(quickAddRefusal(reason))
    } finally {
      setSubmitting(false)
    }
  }

  const statusChoices = statusOptions.length > 0
    ? statusOptions.filter((option) => option.active).map((option) => ({ label: option.name, value: option.is_system ? option.category : option.name }))
    : SYSTEM_STATUS_FALLBACK

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>Add Task</DialogTitle>
          <DialogDescription>Your own work for the day - not an assignment to someone else.</DialogDescription>
        </DialogHeader>

        {/*
         * Reported live: the form was a single vertical stack in a narrow
         * (sm:max-w-md) dialog, forcing a scroll to reach "Add Task" on any
         * normal-height window. Widening alone wouldn't have fixed that - 9
         * stacked field groups still scroll regardless of box width - so
         * this pairs the fields that are actually short enough to sit side
         * by side, same @container/form + container-query-grid mechanism
         * create-task-modal.tsx's own "Assign Task" already uses (that
         * form's `@2xl/form:grid-cols-12` is scaled for a MUCH larger field
         * set; a plain 2-up grid is this form's own equivalent, not a
         * smaller copy of the same 12-column system it doesn't need).
         * Title stays full-width (free text reads worse split narrow);
         * Description/Completion Remarks are the one exception to "textareas
         * don't pair well" - paired anyway because together they were the
         * single biggest remaining source of height (confirmed still
         * forcing a scroll at this point), both resizable by drag so
         * starting smaller costs nothing a user can't immediately undo.
         */}
        <div className="@container/form g2g-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto px-1">
          <div className="grid grid-cols-1 gap-3 @lg/form:grid-cols-2">
            <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3 text-sm">
              <span className="flex items-center gap-2 text-muted-foreground"><ListTodo className="size-4" />Activity type</span>
              <span className="font-medium">Task</span>
            </div>
            <div className="flex items-center justify-between rounded-lg border bg-muted/20 p-3 text-sm">
              <span className="flex items-center gap-2 text-muted-foreground"><User className="size-4" />Assigned to</span>
              <span className="font-medium">You</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="self-task-title">Title</Label>
            <Input id="self-task-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="What did you work on?" autoFocus />
          </div>

          {/* Description paired with Completion Remarks - both optional free
              text, and the biggest single source of the form's own height
              (still reported needing a scroll at this point: each stacked
              textarea alone was the same vertical cost as 4-5 compact field
              rows). Both resizable (the drag handle in Textarea's own
              corner), so starting at 2 rows loses nothing a user can't
              immediately reclaim by dragging. */}
          <div className="grid grid-cols-1 gap-3 @lg/form:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="self-task-description">Description</Label>
              <Textarea id="self-task-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={2} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="self-task-completion-remarks">Completion Remarks (optional)</Label>
              <Textarea id="self-task-completion-remarks" value={completionRemarks} onChange={(event) => setCompletionRemarks(event.target.value)} rows={2} />
            </div>
          </div>

          {/* Date paired with Status (both one compact control each); Start/End
              stay their own pair - TimePicker's two-dropdown layout is wider
              than the native <input type="time"> it replaces and doesn't fit
              a 3-up row even at this form's new width. */}
          <div className="grid grid-cols-1 gap-3 @lg/form:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="self-task-date">Date</Label>
              <Input id="self-task-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="self-task-status">Status</Label>
              <Select id="self-task-status" value={status} onChange={setStatus} options={statusChoices} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="self-task-start">Start (optional)</Label>
              <TimePicker
                value={timeStart}
                onChange={(next) => { setTimeStart(next); setTimeEnd(addOneHourToClock(next)) }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="self-task-end">End (optional)</Label>
              {/* See create-task-modal.tsx's identical fix: TimePicker shows
                  "09:00" as soon as it renders empty, but never commits that
                  to timeStart until the Start picker itself is touched -
                  editing only End used to save time_end with time_start left
                  null. */}
              <TimePicker
                value={timeEnd}
                onChange={(next) => { setTimeEnd(next); if (!timeStart) setTimeStart('09:00') }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 @lg/form:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Project (optional)</Label>
              <SearchableSelect
                value={projectId}
                onChange={setProjectId}
                options={projectOptions}
                placeholder="No project"
                searchPlaceholder="Search projects…"
              />
            </div>

            {projectId && (
              <div className="space-y-1.5">
                <Label>Workstream (optional)</Label>
                <SearchableSelect
                  value={workstreamId}
                  onChange={setWorkstreamId}
                  options={workstreamOptions}
                  placeholder={workstreamsLoading ? 'Loading…' : 'No workstream'}
                  searchPlaceholder="Search workstreams…"
                  disabled={workstreamsLoading}
                />
              </div>
            )}
          </div>

          <TaskCustomerField customer={customer} />
        </div>

        {/* Outside the scrolling form: a refusal (the project link included) must not sit below the fold while the button above it looks like it did nothing. */}
        {error && <p role="alert" className="shrink-0 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}

        <DialogFooter className="shrink-0">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={submitting || !title.trim() || !date}>
            {submitting ? 'Adding…' : 'Add Task'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
