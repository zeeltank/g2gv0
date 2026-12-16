'use client'

/**
 * The product's own pieces that a Support Project page opens, behind one small table.
 *
 * The task editor, the task creator and the ticket form are the product's EXISTING components: this file only wraps each in the few props the page needs and hands them to the screens by name. The
 * screens take the table as a prop with the real pieces as the default, so a test can put a stand-in where a 2,000-line form would load a dozen services, and nothing in a screen's own logic is
 * different in the test.
 */

import { lazy, Suspense, type ComponentType } from 'react'
import { GanttView, type GanttViewProps } from '@/components/domain/gantt'
import { MyTaskDetailsDrawer } from '@/components/domain/task/my-task-details-drawer'
import { CreateTicketModal } from '@/components/domain/crm/create-ticket-modal'
import type { CrmPicklistValue } from '@/types/crm'

/** The heavy task form is fetched when it is first asked for, not with the page. */
const CreateTaskModal = lazy(() => import('@/components/domain/task/create-task-modal').then((module) => ({ default: module.CreateTaskModal })))

export interface TaskCreatorProps {
  projectId: string
  onClose: () => void
  /** `linkFailed`: the task was saved but could not be put into this project; the screen says so as a problem and not as a success. */
  onCreated: (message: string, linkFailed: boolean) => void
}

/** "+ Task": the product's task form with this project already chosen. The seeding path of that form is keyed on `initialTitle`, so an empty title is what asks it to take `initialProjectId`. */
export function ProductTaskCreator({ projectId, onClose, onCreated }: TaskCreatorProps) {
  return (
    <Suspense fallback={null}>
      <CreateTaskModal isOpen initialTitle="" initialProjectId={projectId} onClose={onClose} onCreated={(message, outcome) => onCreated(message, outcome?.linkFailed === true)} />
    </Suspense>
  )
}

export interface TaskDrawerProps {
  taskId: string | null
  open: boolean
  onClose: () => void
  onUpdated: () => void
}

export interface TicketFormProps {
  isOpen: boolean
  onClose: () => void
  /** Start a NEW ticket with this organisation chosen. */
  initialOrganizationId: string | null
  ticketStatuses: CrmPicklistValue[]
  ticketPriorities: CrmPicklistValue[]
  ticketSeverities: CrmPicklistValue[]
  ticketCategories: CrmPicklistValue[]
  /** `saved` is the new ticket when the form hands it back. */
  onSaved: (message: string, saved?: { id: string | number }) => void
}

/**
 * The product's ticket form. It takes everything above: `initialOrganizationId` and the second argument of `onSaved` (the saved ticket) were added to it on 16 Dec 2026, as two optional props, so a
 * ticket raised from a Support Project starts with the customer chosen and is linked to the project once it is saved. The Tickets tab still falls back to its picker when no ticket comes back.
 */
const TicketForm = CreateTicketModal as unknown as ComponentType<TicketFormProps & { ticket: null }>
export function ProductTicketForm(props: TicketFormProps) {
  return <TicketForm {...props} ticket={null} />
}

export interface DetailParts {
  Gantt: ComponentType<GanttViewProps>
  TaskCreator: ComponentType<TaskCreatorProps>
  TaskDrawer: ComponentType<TaskDrawerProps>
  TicketForm: ComponentType<TicketFormProps>
}

export const PRODUCT_PARTS: DetailParts = {
  Gantt: GanttView,
  TaskCreator: ProductTaskCreator,
  TaskDrawer: MyTaskDetailsDrawer,
  TicketForm: ProductTicketForm,
}
