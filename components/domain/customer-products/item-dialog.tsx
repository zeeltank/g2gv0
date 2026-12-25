'use client'

/** Adding or editing one line of an implementation: what it is, what the customer reads, and whether it follows a task. */

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, NativeSelect } from '@/components/shared/scaffolds'
import { errorMessage, ITEM_STATE, ITEM_STATE_OPTIONS } from '@/lib/customer-products/format'
import { customerProductsService } from '@/services/crm/customer-products'
import type { LaravelContext } from '@/lib/laravel-context'
import type { CustomerProductDetail, ImplementationItem, ImplementationItemState, ItemChanges, ItemCreatePayload, UnlistedTask } from '@/types/customer-products'

/** How a new line gets its work: none, a new task, or a task already in the project. */
type Work = 'none' | 'create' | 'link'

export interface ItemDialogRequest {
  /** The line to edit; null adds one. */
  item: ImplementationItem | null
  /** A project task to put in the list. */
  task?: UnlistedTask
}

export function ItemDialog({ request, onClose, context, customerProductId, unlisted, employees, onSaved }: {
  request: ItemDialogRequest | null
  onClose: () => void
  context: LaravelContext
  customerProductId: string
  unlisted: UnlistedTask[]
  employees: { id: string; name: string }[]
  onSaved: (detail: CustomerProductDetail, message: string) => void
}) {
  return (
    <Dialog open={request !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-lg">
        {request && <ItemForm request={request} onClose={onClose} context={context} customerProductId={customerProductId} unlisted={unlisted} employees={employees} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  )
}

function ItemForm({ request, onClose, context, customerProductId, unlisted, employees, onSaved }: {
  request: ItemDialogRequest
  onClose: () => void
  context: LaravelContext
  customerProductId: string
  unlisted: UnlistedTask[]
  employees: { id: string; name: string }[]
  onSaved: (detail: CustomerProductDetail, message: string) => void
}) {
  const { item, task } = request
  const [title, setTitle] = useState(item?.title ?? task?.title ?? '')
  const [label, setLabel] = useState(item?.customerLabel ?? '')
  const [note, setNote] = useState(item?.customerNote ?? '')
  const [dueDate, setDueDate] = useState(item?.dueDate ?? '')
  const [visible, setVisible] = useState(item?.customerVisible ?? false)
  const [needsCustomer, setNeedsCustomer] = useState(item?.needsCustomer ?? false)
  const [state, setState] = useState<ImplementationItemState>(item?.state ?? 'upcoming')
  const [work, setWork] = useState<Work>(task ? 'link' : 'none')
  const [taskId, setTaskId] = useState(task?.id ?? '')
  const [assigneeId, setAssigneeId] = useState('')
  const [taskDue, setTaskDue] = useState('')
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)

  const chooseTask = (id: string) => {
    setTaskId(id)
    const found = unlisted.find((row) => row.id === id)
    if (found && !title.trim()) setTitle(found.title)
  }

  /** Only what changed: sending an untouched due date would stop a task-backed line following its task's date. */
  const changes = (): ItemChanges => {
    if (!item) return {}
    const next: ItemChanges = {}
    if (title.trim() !== item.title) next.title = title.trim()
    if (label.trim() !== (item.customerLabel ?? '')) next.customerLabel = label.trim() || null
    if (note.trim() !== (item.customerNote ?? '')) next.customerNote = note.trim() || null
    if (dueDate !== (item.dueDate ?? '')) next.dueDate = dueDate || null
    if (visible !== item.customerVisible) next.customerVisible = visible
    if (needsCustomer !== item.needsCustomer) next.needsCustomer = needsCustomer
    if (item.stateSource === 'manual' && state !== item.state) next.state = state
    return next
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const found = !title.trim() ? 'Give the step a name.'
      : !item && work === 'create' && (!assigneeId || !taskDue) ? 'A new task needs a person and a due date.'
        : !item && work === 'link' && !taskId ? 'Choose the task to link.'
          : ''
    if (found) { setProblem(found); return }

    const edited = changes()
    if (item && Object.keys(edited).length === 0) { onClose(); return }

    setProblem('')
    setSaving(true)
    try {
      let response
      if (item) {
        response = await customerProductsService.updateItem(context, item.id, edited)
      } else {
        const payload: ItemCreatePayload = {
          title: title.trim(),
          customerLabel: label.trim() || null,
          customerNote: note.trim() || null,
          customerVisible: visible,
          needsCustomer,
          dueDate: dueDate || null,
          ...(work === 'link' ? { taskId } : {}),
          ...(work === 'create' ? { createTask: { assigneeId, dueDate: taskDue } } : {}),
        }
        response = await customerProductsService.addItem(context, customerProductId, payload)
      }
      onSaved(response.data, response.message || 'Saved.')
    } catch (error) {
      setProblem(errorMessage(error, 'The step could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex min-h-0 flex-1 flex-col">
      <DialogHeader className="shrink-0">
        <DialogTitle>{item ? 'Edit step' : 'Add step'}</DialogTitle>
        <DialogDescription>{item?.stateSource === 'task' ? `Its status follows the task${item.taskTitle ? ` “${item.taskTitle}”` : ''}.` : 'The customer sees it only when you tick “Customer sees it”.'}</DialogDescription>
      </DialogHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
        {!item && (
          <Field label="Work">
            {(control) => (
              <NativeSelect {...control} value={work} onChange={(event) => { setWork(event.target.value as Work); setTaskId('') }}>
                <option value="none">No task (set the status by hand)</option>
                <option value="create">Create a task for it</option>
                {unlisted.length > 0 && <option value="link">Link a task of the project</option>}
              </NativeSelect>
            )}
          </Field>
        )}
        {!item && work === 'link' && (
          <Field label="Project task" required>
            {(control) => (
              <NativeSelect {...control} value={taskId} onChange={(event) => chooseTask(event.target.value)}>
                <option value="">Choose a task</option>
                {unlisted.map((row) => <option key={row.id} value={row.id}>{row.title}{row.assigneeName ? ` (${row.assigneeName})` : ''}</option>)}
              </NativeSelect>
            )}
          </Field>
        )}
        {!item && work === 'create' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Assign to" required>
              {(control) => (
                <NativeSelect {...control} value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)}>
                  <option value="">Choose a person</option>
                  {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                </NativeSelect>
              )}
            </Field>
            <Field label="Task due date" required>{(control) => <Input {...control} type="date" value={taskDue} onChange={(event) => setTaskDue(event.target.value)} />}</Field>
          </div>
        )}
        <Field label="Name" required>{(control) => <Input {...control} value={title} maxLength={191} onChange={(event) => setTitle(event.target.value)} />}</Field>
        <Field label="What the customer reads" hint="Leave empty to show the name.">{(control) => <Input {...control} value={label} maxLength={191} onChange={(event) => setLabel(event.target.value)} />}</Field>
        <Field label="Note for the customer">{(control) => <Textarea {...control} value={note} maxLength={1000} rows={3} onChange={(event) => setNote(event.target.value)} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Due date">{(control) => <Input {...control} type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />}</Field>
          {item && item.stateSource === 'manual' && (
            <Field label="Status">
              {(control) => (
                <NativeSelect {...control} value={state} onChange={(event) => setState(event.target.value as ImplementationItemState)}>
                  {ITEM_STATE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </NativeSelect>
              )}
            </Field>
          )}
          {item && item.stateSource === 'task' && (
            <div className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-foreground">Status</span>
              <span className="flex h-8 items-center text-muted-foreground">{ITEM_STATE[item.state].label}</span>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm text-foreground"><Checkbox size="sm" checked={visible} onCheckedChange={setVisible} /> Customer sees it</label>
          <label className="flex items-center gap-2 text-sm text-foreground"><Checkbox size="sm" checked={needsCustomer} onCheckedChange={setNeedsCustomer} /> Needs something from the customer</label>
        </div>
      </div>
      {/* Outside the scrolling form, so it is always seen. */}
      {problem && <p role="alert" className="mt-3 shrink-0 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{problem}</p>}
      <DialogFooter className="shrink-0 pt-4">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving…' : item ? 'Save' : 'Add step'}</Button>
      </DialogFooter>
    </form>
  )
}
