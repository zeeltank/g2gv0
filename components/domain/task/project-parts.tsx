'use client'

/**
 * The product's own pieces that the Tickets tab of a project opens, behind one small table.
 *
 * The ticket form is the product's EXISTING component: this file only wraps it in the few props the tab needs and hands it to the screen by name. The tab takes the table as a prop with the
 * real piece as the default, so a test can put a stand-in where a 2,000-line form would load a dozen services, and nothing in the tab's own logic is different in the test.
 */

import type { ComponentType } from 'react'
import { CreateTicketModal } from '@/components/domain/crm/create-ticket-modal'
import type { CrmPicklistValue } from '@/types/crm'

/** The props the Task Management task panel is opened with (the Dependencies timeline hands one to it). */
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
 * The product's ticket form. It takes everything above: `initialOrganizationId` and the second argument of `onSaved` (the saved ticket) were added to it on 16 Dec 2026, as two optional props,
 * so a ticket raised from a project starts with the customer chosen and is linked to the project once it is saved. The Tickets tab still falls back to its picker when no ticket comes back.
 */
const TicketForm = CreateTicketModal as unknown as ComponentType<TicketFormProps & { ticket: null }>
export function ProductTicketForm(props: TicketFormProps) {
  return <TicketForm {...props} ticket={null} />
}

export interface TicketsParts {
  TicketForm: ComponentType<TicketFormProps>
}

export const PRODUCT_PARTS: TicketsParts = {
  TicketForm: ProductTicketForm,
}
