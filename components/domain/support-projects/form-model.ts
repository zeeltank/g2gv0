/**
 * The "New Support Project" form as data: what it starts with, what it needs, the note about the main project's dates, "Add everyone from <department>", and the request it sends. Pure, tested in
 * lib/support-projects-ui/form-model.test.ts.
 *
 * What a Support Project needs (CONTRACT D1, section 5): a name, the customer organisation and a manager. Everything else is optional: a main project (it may hang under one, and its window may be
 * over: that is a soft note, never a refusal, SP-16), departments (a flat company has none), the team, the dates. Nothing here names a department or a role: the choices all come from the
 * tenant (`/support-projects/options`).
 */

import { parseDay, formatLong, type Day } from '@/lib/gantt/dates'
import type { SupportProjectOptions, SupportProjectPayload } from '@/types/support-projects'

export interface FormState {
  name: string
  organisationId: string
  /** The organisation's name, kept so the picker can show it even when a later search no longer lists it. */
  organisationName: string
  /** The main project's id, or '' for none. */
  parentId: string
  managerId: string
  /** In the order they were added: the first is the primary department. */
  departmentIds: string[]
  memberIds: string[]
  start: string
  due: string
}

export type FieldKey = 'name' | 'organisation' | 'manager' | 'dates'

export function initialForm(seed: { managerId?: string; parentId?: string; organisationId?: string; organisationName?: string } = {}): FormState {
  return {
    name: '',
    organisationId: seed.organisationId ?? '',
    organisationName: seed.organisationName ?? '',
    parentId: seed.parentId ?? '',
    managerId: seed.managerId ?? '',
    departmentIds: [],
    memberIds: [],
    start: '',
    due: '',
  }
}

/** The form holds something the person typed or chose (closing it then asks first). The manager the form started with does not count. */
export function isDirty(form: FormState, initial: FormState): boolean {
  return form.name.trim() !== '' || form.organisationId !== initial.organisationId || form.parentId !== initial.parentId || form.managerId !== initial.managerId
    || form.departmentIds.length > 0 || form.memberIds.length > 0 || form.start !== '' || form.due !== ''
}

/** What is missing or wrong, worded for the person, keyed by the field it belongs to. */
export function problems(form: FormState): Partial<Record<FieldKey, string>> {
  const found: Partial<Record<FieldKey, string>> = {}
  if (form.name.trim() === '') found.name = 'Give the project a name.'
  if (form.organisationId === '') found.organisation = 'Choose the customer organisation this is for.'
  if (form.managerId === '') found.manager = 'Choose who is responsible for it.'
  const start = parseDay(form.start)
  const due = parseDay(form.due)
  if ((form.start !== '' && start === null) || (form.due !== '' && due === null)) found.dates = 'Enter a date as day, month and year.'
  else if (start !== null && due !== null && start > due) found.dates = 'The end date cannot be before the start date.'
  return found
}

/** The request. Only what was filled in is sent: no empty strings and no empty lists for a flat tenant. */
export function toPayload(form: FormState): SupportProjectPayload {
  return {
    name: form.name.trim(),
    crm_organization_id: form.organisationId,
    manager_id: form.managerId,
    ...(form.parentId !== '' ? { parent_project_id: form.parentId } : {}),
    ...(form.departmentIds.length > 0 ? { department_ids: form.departmentIds, primary_department_id: form.departmentIds[0] } : {}),
    ...(form.memberIds.length > 0 ? { member_ids: form.memberIds } : {}),
    ...(form.start !== '' ? { start_date: form.start } : {}),
    ...(form.due !== '' ? { due_date: form.due } : {}),
  }
}

/**
 * The soft note under "Main project": the main project's window is already over, or ends before this project does. A Support Project may run past it (D1), so this is information and the
 * Create button is never disabled by it. `today` is a day number (the caller reads the clock), so the sentence is the same in every time zone and testable.
 */
export function parentNote(main: { name: string; due?: string | null } | null | undefined, start: string, due: string, today: Day): string | null {
  const ends = parseDay(main?.due)
  if (!main || ends === null) return null
  const finish = parseDay(due) ?? parseDay(start) ?? today
  if (finish <= ends) return null
  return `${main.name} ${ends < today ? 'ended' : 'ends'} on ${formatLong(ends)}. This project may run past it.`
}

/**
 * "Add everyone from <department>": the people of the chosen departments who are not on the team yet, in the order the server lists them. A person with no department is never picked up by
 * accident, and a department with nobody left says so by returning nothing (the screen then hides the link).
 */
export function everyoneFrom(departmentIds: readonly string[], users: SupportProjectOptions['users'], memberIds: readonly string[]): string[] {
  if (departmentIds.length === 0) return []
  const chosen = new Set(departmentIds)
  const have = new Set(memberIds)
  const ids: string[] = []
  for (const user of users) {
    const id = String(user.id)
    if (user.department_id !== null && user.department_id !== undefined && chosen.has(String(user.department_id)) && !have.has(id) && !ids.includes(id)) ids.push(id)
  }
  return ids
}

/** The word for the link: the one department's name, or how many there are. */
export function departmentsWord(departmentIds: readonly string[], departments: SupportProjectOptions['departments']): string {
  const names = departmentIds.map((id) => departments.find((department) => String(department.id) === id)?.name).filter((name): name is string => !!name)
  if (names.length === 1) return names[0]
  return `${names.length} departments`
}
