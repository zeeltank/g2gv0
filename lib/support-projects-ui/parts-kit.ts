/**
 * Stand-ins for the product's own pieces that a Support Project page opens (the Gantt, the task panel, the task form, the ticket form), for the tests of that page. They are what the page's `parts`
 * prop takes, so the page's own logic runs unchanged: only a 2,000-line form that would load a dozen services is replaced by a small stand-in that records what it was given and lets a test press
 * "save". Imported only by tests.
 */

import type { ReactNode } from 'react'
import { h } from '../scaffolds/h'
import type { DetailParts, TaskCreatorProps, TaskDrawerProps, TicketFormProps } from '../../components/domain/support-projects/parts'
import type { GanttViewProps } from '../../components/domain/gantt'

export interface Recorded {
  /** Every props object the Gantt stand-in was given, newest last. */
  gantt: GanttViewProps[]
  /** How many times the Gantt stand-in was mounted (a changed `key` mounts a new one: the Gantt then asks the server again). */
  ganttMounts: number
  creators: TaskCreatorProps[]
  drawers: TaskDrawerProps[]
  forms: TicketFormProps[]
}

export function fakeParts(): { parts: DetailParts; seen: Recorded } {
  const seen: Recorded = { gantt: [], ganttMounts: 0, creators: [], drawers: [], forms: [] }
  // React is loaded by the test through the kit; the stand-ins are plain functions of props that return elements, so they need no hooks except the one that counts mounts.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const React = require('react') as typeof import('react')
  /* eslint-enable @typescript-eslint/no-require-imports */

  const Gantt = (props: GanttViewProps) => {
    seen.gantt.push(props)
    React.useEffect(() => { seen.ganttMounts += 1 }, [])
    return h('div', { 'data-gantt': props.params.projectId ?? '', 'data-scale': props.scale, 'data-read-only': props.readOnlyReason ?? '' },
      h('div', { 'data-gantt-toolbar': '' }, props.actions as ReactNode),
      h('div', { 'data-gantt-empty': '' }, props.empty as ReactNode),
      h('button', { type: 'button', 'data-gantt-open': '', onClick: () => props.onOpenTask('501') }, 'Open task 501'))
  }

  const TaskCreator = (props: TaskCreatorProps) => {
    seen.creators.push(props)
    return h('div', { role: 'dialog', 'aria-label': 'New task', 'data-task-creator': props.projectId },
      h('button', { type: 'button', onClick: () => props.onCreated('Task created successfully.', false) }, 'Save the task'),
      h('button', { type: 'button', onClick: () => props.onCreated('Task saved. It could not be put into this project.', true) }, 'Save the task, link refused'),
      h('button', { type: 'button', onClick: props.onClose }, 'Close the task form'))
  }

  const TaskDrawer = (props: TaskDrawerProps) => {
    seen.drawers.push(props)
    if (!props.open) return null
    return h('div', { role: 'dialog', 'aria-label': 'Task', 'data-task-drawer': props.taskId ?? '' },
      h('button', { type: 'button', onClick: props.onUpdated }, 'Save a change to the task'),
      h('button', { type: 'button', onClick: props.onClose }, 'Close the task'))
  }

  const TicketForm = (props: TicketFormProps) => {
    seen.forms.push(props)
    if (!props.isOpen) return null
    return h('div', { role: 'dialog', 'aria-label': 'New ticket', 'data-ticket-form': props.initialOrganizationId ?? '' },
      h('button', { type: 'button', onClick: () => props.onSaved('Ticket created successfully.', { id: '90' }) }, 'Save the ticket'),
      h('button', { type: 'button', onClick: () => props.onSaved('Ticket created successfully.') }, 'Save the ticket, no number handed back'),
      h('button', { type: 'button', onClick: props.onClose }, 'Close the ticket form'))
  }

  return { parts: { Gantt, TaskCreator, TaskDrawer, TicketForm } as unknown as DetailParts, seen }
}
