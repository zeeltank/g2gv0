import { toQuotedCsv } from '@/lib/export-csv'
import type { Employee } from '@/types/employee'
import type { ResolvedField } from './types'
import type { AnswerReader } from './use-list-fields'

/** The columns every Employee Directory file has, in this order, before the organisation's own questions. */
export const DIRECTORY_CSV_HEADERS = ['Employee No', 'Name', 'Email', 'Mobile', 'Center', 'Department', 'Job Role', 'Status', 'Joined'] as const

/**
 * The Employee Directory's download: what is on screen, built from the rows already loaded, then one column for EVERY custom field the person may see (the table shows only
 * the first few). `answerOf` reads the answers the screen asked the server for when the file was asked for; without it the custom columns are empty.
 *
 * Names and the answers to custom fields are written by other people, so every cell is made safe first (`toQuotedCsv`): text that starts like a formula would otherwise be
 * run by Excel when somebody opens the file.
 */
export function employeeDirectoryCsv(rows: readonly Employee[], customColumns: readonly ResolvedField[], answerOf: AnswerReader | null, options: { grade?: boolean } = {}): string {
  // The Grade column is in the file only when it is on the screen (the viewer is HR or an administrator and the organisation has a ladder): right after Job Role, as on the screen.
  const headers = [...(options.grade ? [...DIRECTORY_CSV_HEADERS.slice(0, 7), 'Grade', ...DIRECTORY_CSV_HEADERS.slice(7)] : DIRECTORY_CSV_HEADERS), ...customColumns.map((field) => field.label)]

  return toQuotedCsv(
    headers,
    rows.map((e) => [
      e.employee_no,
      e.full_name,
      e.email,
      e.mobile,
      e.location_name || 'No center',
      e.department_name,
      e.jobRole,
      ...(options.grade ? [e.grade_words ?? ''] : []),
      e.status,
      e.join_Date,
      ...customColumns.map((field) => answerOf?.(e.id, field, 'file') ?? ''),
    ]),
  )
}
