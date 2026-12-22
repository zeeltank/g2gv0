/**
 * The "Customer implementation" part of the project form as data: what the switch starts with, what it needs, the note about the main project's dates, and the fields it adds to the request.
 * Pure, tested in lib/task/project-form-model.test.ts.
 *
 * One concept (CONTRACT D1, D2): a project may be the set-up work for one customer. The stored flag is `project_kind` (`SUPPORT`), but the person sees a switch, "Customer implementation", and
 * never a "type". What such a project needs: a name, the customer organisation and a manager. Everything else is optional: the main project it is "Part of" (a STANDARD project of the same
 * organisation: the server holds that rule and answers 422 in a sentence, and its window may be over, which is a soft note and never a refusal), the description, the dates, the departments and
 * the team. An ordinary project keeps the rules it always had: a name, a summary, a manager and both dates. Nothing here names a department or a role.
 */

import { formatLong, parseDay, type Day } from '@/lib/gantt/dates'
import type { ProjectPayload, ProjectRecord } from '@/types/task-management'

/** What the switch and its two pickers hold. */
export interface ImplementationState {
  /** The "Customer implementation" switch. */
  on: boolean
  customerId: string
  /** The customer's name, kept so the picker can show it even when a later search no longer lists it. */
  customerName: string
  /** The main project's id ("Part of"), or '' for none. */
  parentId: string
  /** Its name, kept so the picker can name a main project the options no longer list (archived since, or not visible to this person). */
  parentName: string
}

export const NO_IMPLEMENTATION: Readonly<ImplementationState> = { on: false, customerId: '', customerName: '', parentId: '', parentName: '' }

/** The customer a project has: the key the merged API sends, or the CRM link every project has had since October (`crm_organization_id` and its denormalised name). */
export function customerOf(project: Pick<ProjectRecord, 'customer' | 'crm_organization_id' | 'crm_organization_name' | 'client_name'>): { id: string; name: string } | null {
  if (project.customer) return { id: String(project.customer.id), name: project.customer.name }
  if (project.crm_organization_id) return { id: String(project.crm_organization_id), name: project.crm_organization_name ?? project.client_name ?? '' }
  return null
}

/** The main project a project is part of, when it has one. */
export function parentOf(project: Pick<ProjectRecord, 'parent' | 'parent_project_id'>): { id: string; name: string } | null {
  if (project.parent) return { id: String(project.parent.id), name: project.parent.name }
  // A back end that sends only the id still says which project it is part of; the name is then the picker's to find.
  if (project.parent_project_id !== null && project.parent_project_id !== undefined && String(project.parent_project_id) !== '') return { id: String(project.parent_project_id), name: '' }
  return null
}

/** The stored kind says so. A project from a back end that does not send the kind is an ordinary project. */
export function isImplementation(project: Pick<ProjectRecord, 'project_kind'>): boolean {
  return project.project_kind === 'SUPPORT'
}

/** A department's primary flag, whichever of the two spellings arrived (`is_primary` from the project API, `primary` from the customer-implementation answers). */
export function isPrimaryDepartment(department: { is_primary?: boolean; primary?: boolean }): boolean {
  return department.is_primary === true || department.primary === true
}

/**
 * The form's starting point. A project being edited that is a customer implementation starts with the switch on and its customer and main project chosen; one that is not starts with it off
 * (the kind of a project never changes, so the switch is not offered then). A new project starts off, or on with a main project already chosen when it was started from that project's page.
 */
export function implementationFor(project: ProjectRecord | null | undefined, seed: { parentId?: string; parentName?: string } = {}): ImplementationState {
  if (project) {
    if (!isImplementation(project)) return { ...NO_IMPLEMENTATION }
    const customer = customerOf(project)
    const parent = parentOf(project)
    return { on: true, customerId: customer?.id ?? '', customerName: customer?.name ?? '', parentId: parent?.id ?? '', parentName: parent?.name ?? '' }
  }
  if (seed.parentId) return { on: true, customerId: '', customerName: '', parentId: seed.parentId, parentName: seed.parentName ?? '' }
  return { ...NO_IMPLEMENTATION }
}

/** What is missing on the first step, worded for the person. A customer implementation needs no summary: it can be written as the work gets known. */
export function basicsProblem(form: { name: string; description: string }, implementation: ImplementationState): string | null {
  if (form.name.trim() === '') return implementation.on ? 'Give the project a name.' : 'Project name and executive summary are required.'
  if (implementation.on && implementation.customerId === '') return 'Choose the customer organisation this is for.'
  if (!implementation.on && form.description.trim() === '') return 'Project name and executive summary are required.'
  return null
}

/** What is missing or wrong in the dates. An ordinary project needs both; a customer implementation may leave them out, but not put the end before the start. */
export function datesProblem(form: { start_date: string; due_date: string }, implementation: ImplementationState): string | null {
  if (!implementation.on && (!form.start_date || !form.due_date)) return 'Start date and target end date are required.'
  if (form.start_date && form.due_date && form.due_date < form.start_date) return 'Target end date cannot be earlier than the start date.'
  return null
}

/** The sentence for a save pressed with something missing or wrong, or null when nothing is. */
export function submitProblem(form: { name: string; description: string; manager_id: string; start_date: string; due_date: string }, implementation: ImplementationState): string | null {
  const missing = basicsProblem(form, implementation) !== null || !form.manager_id || (!implementation.on && (!form.start_date || !form.due_date))
  if (missing) return implementation.on ? 'Name, customer and project manager are required.' : 'Name, description, project manager, start date, and due date are required.'
  return datesProblem(form, implementation)
}

/**
 * The fields the switch adds to the request. Off adds nothing at all, so saving an ordinary project can never clear the customer or the main project it already has (the server leaves a
 * column alone when its key is not sent). On, a NEW project says what it is (`project_kind`, sent on create only: the stored kind never changes on update, D2) and names its customer; a
 * main project is named when one is chosen, and an edit that took it off sends `null`.
 */
export function implementationFields(implementation: ImplementationState, editing: boolean): Pick<ProjectPayload, 'project_kind' | 'crm_organization_id' | 'parent_project_id'> {
  if (!implementation.on) return {}
  if (editing) return { crm_organization_id: implementation.customerId, parent_project_id: implementation.parentId === '' ? null : implementation.parentId }
  return {
    project_kind: 'SUPPORT',
    crm_organization_id: implementation.customerId,
    ...(implementation.parentId !== '' ? { parent_project_id: implementation.parentId } : {}),
  }
}

/**
 * The soft note under "Part of": the main project's window is already over, or ends before this project does. A customer implementation may run past it (D1), so this is information and the
 * save button is never disabled by it. `today` is a day number (the caller reads the clock), so the sentence is the same in every time zone and testable.
 */
export function parentNote(main: { name: string; due?: string | null } | null | undefined, start: string, due: string, today: Day): string | null {
  const ends = parseDay(main?.due)
  if (!main || ends === null) return null
  const finish = parseDay(due) ?? parseDay(start) ?? today
  if (finish <= ends) return null
  return `${main.name} ${ends < today ? 'ended' : 'ends'} on ${formatLong(ends)}. This project may run past it.`
}
