/**
 * The employee the drawer works with, built from the three places that each hold part of the record: the list row (what the directory already showed), the
 * directory's own single-person record, and the older edit payload. The shell builds it ONCE per change of any of the three (useMemo), never in the render body, so
 * the object the tabs receive keeps its identity while nothing changed.
 *
 * Which one wins where: the list row is the thinnest and loses to the directory record, which loses to the edit payload, as it always did. A few fields are never taken
 * from the wrong place: the photo stays the list row's servable address (the edit payload holds the bare stored file name, which the browser cannot load); the address
 * line is the street from a detail source, never the list row's "City, State" text; experience, centre and the schedule summary exist only on the directory record.
 */
import type { ScheduleSummaryData } from '@/services/hrms/schedules'
import type { DirectoryEmployeeDetail } from '@/services/organization/employee-directory'
import type { Employee } from '@/types/employee'

/** The directory's single-person record, with the key the back end adds to it (the shared type is not this track's to change). */
export type DirectoryRecord = DirectoryEmployeeDetail & { country_code?: string | null }

export type DrawerEmployee = Employee & {
  name_suffix?: string | null
  first_name?: string | null
  middle_name?: string | null
  last_name?: string | null
  gender?: string | null
  birthdate?: string | null
  joined_date?: string | null
  /** Present only once the directory's own read has answered WITH the key: absent means "not loaded", which is not the same as empty. */
  total_experience?: string | null
  address_2?: string | null
  city?: string | null
  state?: string | null
  pincode?: string | null
  /** Two letters, or null when none is recorded; absent when the server does not send the key. */
  country_code?: string | null
  allocated_standards?: string | null
  reporting_method?: string | null
  /** The step of the grade ladder the person holds, or null. Sent to HR and administrators only; absent on a server that has no grades. */
  grade_code?: string | null
  /** What the person's grade row says when it names no step of the ladder, or null. */
  grade_text?: string | null
  /** What this person is on, from the roster writer. Absent on a server that has not got it. */
  schedule_summary?: ScheduleSummaryData
  /** The first of the 21 roster columns: its presence says the record carries the week at all. */
  monday?: unknown
}

const text = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '')

/** The code the server stores for a status (`1` active, `0` not), from whatever the screen holds: the code itself, or the word the directory shows. */
export function statusCode(value: unknown): '0' | '1' {
  const word = String(value ?? '1').trim().toLowerCase()
  return word === '0' || word === 'inactive' || word === 'disabled' ? '0' : '1'
}

export function buildEmployee(
  row: Employee,
  directory: DirectoryRecord | null,
  legacy: Record<string, unknown> | null | undefined,
): DrawerEmployee {
  const detail: Record<string, unknown> = { ...(directory ?? {}), ...(legacy ?? {}) }
  const hasDetail = directory !== null || Boolean(legacy)

  const named = `${text(detail.first_name)} ${text(detail.last_name)}`.trim()
  const code = statusCode(hasDetail ? (detail.status ?? row.status_code) : row.status_code)

  const merged: Record<string, unknown> = {
    ...row,
    ...detail,
    id: row.id,
    full_name: (hasDetail && (named || text(detail.full_name))) || row.full_name,
    jobRole: text(detail.userJobrole) || text(directory?.jobrole) || row.jobRole,
    department_name: text(detail.userDepartment) || text(directory?.department_name) || row.department_name,
    image: row.image || text(directory?.image_url),
    status: code === '1' ? 'Active' : 'Inactive',
    status_code: Number(code),
    address: text(detail.address),
    location_id: directory?.location_id ?? row.location_id ?? null,
    location_name: directory?.location_name ?? row.location_name ?? null,
  }

  if (directory && 'total_experience' in directory) merged.total_experience = directory.total_experience ?? null
  else delete merged.total_experience

  if (directory?.schedule_summary) merged.schedule_summary = directory.schedule_summary
  else delete merged.schedule_summary

  if (directory && 'country_code' in directory) merged.country_code = directory.country_code ?? null
  else delete merged.country_code

  return merged as unknown as DrawerEmployee
}
