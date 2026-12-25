'use client'

/**
 * "Customer (optional)" on the task form: the company a task is for, when nothing else says so. A task in an implementation plan, an organisation's project, a support
 * ticket or a customer's calendar event takes its customer from there: the form shows it and does not change it. A person who may not view organisations never sees
 * the field. The server lets a viewer set it on their own tasks only; on someone else's task it says so (`editable: false`) and the name is read-only here.
 *
 * `useTaskCustomer` holds it (the form asks it to save after the task is saved) and `TaskCustomerField` draws it.
 */

import { useEffect, useState } from 'react'
import { useOrganizationRights } from '@/components/domain/crm/organization-rights'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { errorMessage, isForbidden } from '@/lib/customer-products/format'
import type { OrganizationChoice } from '@/lib/task/project-organization'
import { ApiError } from '@/services/core'
import { customerProductsService } from '@/services/crm/customer-products'
import type { TaskCustomer, TaskCustomerSource } from '@/types/customer-products'
import { ProjectOrganizationField, useOrganizationPicker } from './project-organization-field'

/** Where a customer the form cannot change comes from, as the server words it. */
const FROM: Record<Exclude<TaskCustomerSource, 'manual'>, string> = {
  implementation: 'its implementation plan',
  project: 'its project',
  ticket: 'its support ticket',
  calendar: 'its calendar event',
}

interface Loaded {
  taskId: string
  customer: TaskCustomer | null
  /** Set when the read failed: 'hidden' (no right, or a server without it) or 'failed'. */
  problem?: 'hidden' | 'failed'
}

type View =
  | { kind: 'hidden' }
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'fixed'; name: string; from: string }
  | { kind: 'locked'; name: string }
  | { kind: 'pick' }

export function useTaskCustomer({ open, editTaskId, projectId, originalProjectId, project }: {
  open: boolean
  editTaskId?: string
  /** The project chosen in the form now, and the one the saved task is in. */
  projectId: string
  originalProjectId: string
  /** The chosen project's record, when the list holds it: its organisation is the task's customer. */
  project: { crm_organization_id: string | null; crm_organization_name: string | null } | undefined
}) {
  const rights = useOrganizationRights()
  const allowed = open && !rights.loading && rights.view
  const picker = useOrganizationPicker(allowed)
  const [choice, setChoice] = useState<OrganizationChoice | null>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    if (!allowed || !editTaskId) return
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) return
    let current = true
    customerProductsService.taskCustomer(context, editTaskId)
      .then((response) => {
        if (!current) return
        const data = response.data && typeof response.data === 'object' && 'editable' in response.data ? response.data : null
        setLoaded({ taskId: editTaskId, customer: data, ...(data ? {} : { problem: 'failed' as const }) })
        if (data?.source === 'manual' && data.organizationId) setChoice({ id: data.organizationId, name: data.organizationName ?? 'This organization' })
      })
      .catch((reason: unknown) => {
        if (!current) return
        const missing = isForbidden(reason) || (reason instanceof ApiError && reason.status === 404)
        setLoaded({ taskId: editTaskId, customer: null, problem: missing ? 'hidden' : 'failed' })
      })
    return () => { current = false }
  }, [allowed, editTaskId])

  const read = editTaskId && loaded?.taskId === editTaskId ? loaded : null

  const view = ((): View => {
    if (!allowed || picker.availability === 'unavailable') return { kind: 'hidden' }
    if (editTaskId) {
      if (!read) return { kind: 'loading' }
      if (read.problem === 'hidden') return { kind: 'hidden' }
      if (read.problem || !read.customer) return { kind: 'failed' }
    }
    const saved = read?.customer
    if (saved?.source === 'implementation') return { kind: 'fixed', name: saved.organizationName ?? 'This organization', from: FROM.implementation }
    if (project?.crm_organization_id) return { kind: 'fixed', name: project.crm_organization_name?.trim() || 'This organization', from: FROM.project }
    if (saved?.source === 'project' && projectId !== '' && projectId === originalProjectId) return { kind: 'fixed', name: saved.organizationName ?? 'This organization', from: FROM.project }
    if (saved?.source === 'ticket' || saved?.source === 'calendar') return { kind: 'fixed', name: saved.organizationName ?? 'This organization', from: FROM[saved.source] }
    if (saved && !saved.editable && (saved.source === 'manual' || saved.source === null)) return saved.organizationName ? { kind: 'locked', name: saved.organizationName } : { kind: 'hidden' }
    return { kind: 'pick' }
  })()

  /** Writes the hand-set customer of these saved tasks: '' when there was nothing to write or it was saved, else a sentence that says it was not. */
  const save = async (taskIds: string[]): Promise<string> => {
    if (view.kind !== 'pick') return ''
    const before = read?.customer?.source === 'manual' ? read.customer.organizationId : null
    const after = choice?.id ?? null
    if (before === after) return ''
    const context = getLaravelContext()
    let failure = ''
    for (const taskId of taskIds) {
      try {
        await customerProductsService.setTaskCustomer(context, taskId, after)
      } catch (reason) {
        failure ||= errorMessage(reason, 'the server refused it.')
      }
    }
    return failure ? `The customer was not saved: ${failure}` : ''
  }

  const reset = () => { setChoice(null); setLoaded(null) }

  return { view, choice, setChoice, picker, editing: Boolean(editTaskId), save, reset }
}

export function TaskCustomerField({ customer, className }: { customer: ReturnType<typeof useTaskCustomer>; className?: string }) {
  const { view } = customer
  if (view.kind === 'hidden') return null
  return (
    <div className={className}>
      {view.kind === 'pick' && (
        <ProjectOrganizationField
          value={customer.choice}
          onChange={customer.setChoice}
          picker={customer.picker}
          editing={customer.editing}
          label="Customer (optional)"
          noneText="No customer"
          labelClassName="mb-1.5 block text-xs font-medium"
          triggerClassName="h-10 rounded-lg"
        />
      )}
      {view.kind !== 'pick' && <span className="mb-1.5 block text-xs font-medium">Customer</span>}
      {view.kind === 'fixed' && (
        <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-sm">
          {view.name} <span className="text-muted-foreground">· from {view.from}; change it there.</span>
        </p>
      )}
      {view.kind === 'locked' && (
        <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-sm">
          {view.name} <span className="text-muted-foreground">· only the people on this task can change it.</span>
        </p>
      )}
      {view.kind === 'loading' && <p role="status" className="px-1 py-2 text-xs text-muted-foreground">Reading the customer…</p>}
      {view.kind === 'failed' && <p className="px-1 py-2 text-xs text-muted-foreground">The customer of this task could not be read. Saving leaves it as it is.</p>}
    </div>
  )
}
