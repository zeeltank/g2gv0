/**
 * The answers to an organisation's custom fields, for one record.
 *
 * ── WHY THIS IS SEPARATE FROM `lib/platform/fields.ts` ──────────────────────
 *
 * That file is the DEFINITIONS — what fields exist, managed on the Platform
 * Services console by an administrator. This one is the ANSWERS, read and written
 * by whatever form renders the record. They are different endpoints, different
 * audiences, and eventually different permissions, so a single module would mean
 * the employee form importing the administrator's create/delete calls.
 */

import { fieldsClient } from '@/lib/fields/client'
import { platformRequest } from './client'

/** A field as a form needs it: the definition, plus this record's answer. */
export interface CustomFieldEntry {
  id: number
  field_name: string
  field_label: string
  field_type: string
  field_message: string | null
  required: boolean
  sort_order: number
  /** `number` fields only. Null means no bound. */
  min_value: string | null
  max_value: string | null
  /** `text`/`textarea` fields only, delimiter-free — see the migration's note. */
  validation_pattern: string | null
  options: { display_text: string; display_value: string }[]
  /** Null means unanswered. */
  value: string | null
}

export interface CustomFieldForm {
  record_table: string
  record_id: number
  fields: CustomFieldEntry[]
}

export interface SaveResult {
  saved: number
  /**
   * Field ids the server declined to store — a stale form naming a field that has
   * since been deleted, or one belonging to another record type or organisation.
   * Reported rather than swallowed so the screen does not claim a full save.
   */
  ignored: number[]
  /**
   * Field id -> why that answer was not stored, e.g. "Below the minimum of 5." The
   * field keeps whatever value it had before — same reasoning as `ignored`, just for
   * a value that named a real field and failed that field's own rule.
   */
  invalid: Record<number, string>
}

export function fetchCustomFieldForm(
  recordTable: string,
  recordId: number,
): Promise<CustomFieldForm> {
  return platformRequest<CustomFieldForm>(`/fields/values/${recordTable}/${recordId}`)
}

/**
 * Saves one record's answers.
 *
 * THIS GOES TO THE NEW ROUTE (`POST /api/platform/field-settings/values/{entity}/{id}`, Field settings). The older one only knew an organisation's own fields, so an answer to a
 * field the platform offers, or one made for a whole group, would have been quietly ignored by every screen that still calls this function; the new one asks the record's own rule who
 * may change it, checks every answer against its field, and answers 422 (a thrown error here) when EVERY answer was refused, so a screen never says "Saved." over a refusal.
 */
export async function saveCustomFieldValues(
  recordTable: string,
  recordId: number,
  values: Record<number, string | null>,
): Promise<SaveResult> {
  const result = await fieldsClient.saveValues(recordTable, recordId, values as unknown as Record<string, string | null>)

  return { saved: result.saved, ignored: result.ignored, invalid: result.invalid as unknown as Record<number, string> }
}
