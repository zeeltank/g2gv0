/**
 * The organisation's masters for the Talent lifecycle forms, as plain data and
 * pure functions (no React, no session), so the mapping can be tested on its own.
 * The hook that fetches them is in ./org-reference.
 */

import type { ReferenceData } from '@/services/organization/employee-directory'

export interface OrgOption {
  value: string
  label: string
}

export interface OrgReference {
  departments: OrgOption[]
  /** Active work centres. EMPTY when the tenant has configured none. */
  locations: OrgOption[]
  jobRoles: Array<OrgOption & { department_id: string | null }>
  managers: OrgOption[]
}

export const EMPTY_ORG_REFERENCE: OrgReference = { departments: [], locations: [], jobRoles: [], managers: [] }

/** "Asha Rao (E-104)" - the employee number disambiguates two people with one name. */
function personLabel(person: { first_name: string | null; last_name: string | null; employee_no: string | null; id: number }) {
  const name = [person.first_name, person.last_name].filter(Boolean).join(' ').trim() || `Employee ${person.id}`
  return person.employee_no ? `${name} (${person.employee_no})` : name
}

/** The API shape, flattened to the option lists a Select takes. Pure, so it is testable. */
export function mapReferenceData(data: Partial<ReferenceData> | null | undefined): OrgReference {
  if (!data) return EMPTY_ORG_REFERENCE

  return {
    departments: (data.departments ?? [])
      .filter((item) => item.name)
      .map((item) => ({ value: String(item.id), label: item.name })),
    locations: (data.locations ?? [])
      .filter((item) => item.name)
      .map((item) => ({ value: String(item.id), label: item.name })),
    jobRoles: (data.job_roles ?? [])
      .filter((item) => item.name)
      .map((item) => ({
        value: String(item.id),
        label: item.name,
        department_id: item.department_id ? String(item.department_id) : null,
      })),
    managers: (data.managers ?? []).map((item) => ({ value: String(item.id), label: personLabel(item) })),
  }
}

/** The label for an id (or, when the value is not an id at all, the value itself). */
export function labelFor(options: OrgOption[], value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null
  const key = String(value)
  const match = options.find((option) => option.value === key)
  if (match) return match.label
  // A free-text value (older records stored a typed place) reads as itself.
  return /^\d+$/.test(key) ? null : key
}
