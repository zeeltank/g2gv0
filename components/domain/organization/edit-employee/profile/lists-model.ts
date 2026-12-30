/**
 * The lists the Profile's pickers are drawn from (centers, departments, job roles, user profiles, managers), in one shape, from the two places that hold them.
 *
 * The directory's own reference data is the first choice: it carries each department's center and each job role's department, which the pairs need. The older edit payload
 * holds the same lists in other words (`jobrole`, `department`) and is the second choice, because it can fail for a person with no job role on the server and the form must stay
 * usable when only the reference data came back.
 */
import type { EmployeeProfileFullResponse } from '@/services/organization/employee-profile-service'
import type { GradeStep, ReferenceData } from '@/services/organization/employee-directory'
import type { RoleLink } from './profile-model'

export type CenterChoice = { id: number; name: string; code?: string | null }
export type DepartmentChoice = { id: number; name: string; location_id?: number | null }
export type RoleChoice = { id: string; name: string; department_id: string }
export type NamedChoice = { id: string; name: string }
export type ManagerChoice = { id: string; name: string; employee_no: string }
/** A step of the grade ladder: what is sent (`code`), what people read (`grade`) and the designation that goes with it. */
export type GradeChoice = GradeStep

export type Lists = {
  locations: CenterChoice[]
  departments: DepartmentChoice[]
  roles: RoleChoice[]
  userProfiles: NamedChoice[]
  managers: ManagerChoice[]
  /** The organisation's grade ladder, in order. Empty when it has none (or this server does not send one): then the Grade box is not drawn. */
  grades: GradeChoice[]
}

const words = (...parts: Array<string | null | undefined>) => parts.map((part) => (part ?? '').trim()).filter(Boolean).join(' ')
const text = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '')

export function listsOf(reference: ReferenceData | null, legacy: EmployeeProfileFullResponse | null): Lists {
  const departments: DepartmentChoice[] = (reference?.departments?.length ? reference.departments : (legacy?.departments ?? []))
    .map((entry: Record<string, unknown>) => ({
      id: Number(entry.id),
      name: text(entry.name) || text(entry.department) || `Department ${text(entry.id)}`,
      location_id: entry.location_id == null ? null : Number(entry.location_id),
    }))
    .filter((entry) => Number.isFinite(entry.id))

  const roles: RoleChoice[] = reference?.job_roles?.length
    ? reference.job_roles.map((role) => ({ id: String(role.id), name: role.name, department_id: role.department_id == null ? '' : String(role.department_id) }))
    : (legacy?.jobroleList ?? []).map((role: Record<string, unknown>) => ({
      id: text(role.id),
      name: text(role.jobrole) || text(role.name) || `Job role ${text(role.id)}`,
      department_id: role.department_id == null ? '' : text(role.department_id),
    })).filter((role) => role.id !== '')

  const userProfiles: NamedChoice[] = reference?.user_profiles?.length
    ? reference.user_profiles.map((profile) => ({ id: String(profile.id), name: profile.name }))
    : (legacy?.user_profiles ?? []).map((profile: Record<string, unknown>) => ({ id: text(profile.id), name: text(profile.name) })).filter((profile) => profile.id !== '')

  const managers: ManagerChoice[] = reference?.managers?.length
    ? reference.managers.map((person) => ({ id: String(person.id), name: words(person.first_name, person.last_name) || `Employee ${person.id}`, employee_no: person.employee_no ?? '' }))
    : (legacy?.employees ?? []).map((person: Record<string, unknown>) => ({
      id: text(person.id),
      name: words(text(person.first_name), text(person.last_name)) || text(person.full_name) || text(person.user_name) || `Employee ${text(person.id)}`,
      employee_no: text(person.employee_no),
    })).filter((person) => person.id !== '')

  return { locations: reference?.locations ?? [], departments, roles, userProfiles, managers, grades: reference?.grades ?? [] }
}

/** A job role as the form's pair check needs it. */
export const roleLinks = (lists: Lists): RoleLink[] => lists.roles.map(({ id, department_id }) => ({ id, department_id }))
