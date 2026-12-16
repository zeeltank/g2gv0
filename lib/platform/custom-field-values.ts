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

import { fieldsClient, PlatformApiError } from '@/lib/fields/client'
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
 * may change it and checks every answer against its field.
 *
 * ── A SCREEN MUST NEVER SAY "Saved." OVER A REFUSED ANSWER ──────────────────
 *
 * The server answers 200 when it kept at least one answer, even if it refused another (the kept ones stay kept), and 422 only when it refused every one. Sixteen screens call this and
 * print "Saved." unless it throws, so it throws in BOTH cases, with one sentence a person can read: the question's name, what is wrong with the answer, and whether the others were
 * kept ("Budget: Above the maximum of 100. The other answers were saved."). The names are read only when something was refused. An answer the server `ignored` (a question the record
 * no longer has) is not a refusal.
 */
export async function saveCustomFieldValues(
  recordTable: string,
  recordId: number,
  values: Record<number, string | null>,
): Promise<SaveResult> {
  let result: Awaited<ReturnType<typeof fieldsClient.saveValues>>

  try {
    result = await fieldsClient.saveValues(recordTable, recordId, values as unknown as Record<string, string | null>)
  } catch (cause) {
    const refused = refusedAnswers(cause)
    if (refused === null) throw cause

    throw new PlatformApiError(await refusalSentence(recordTable, recordId, refused, 0), 422)
  }

  const invalid = Object.fromEntries(Object.entries(result.invalid ?? {}).map(([id, sentence]) => [Number(id), String(sentence)])) as Record<number, string>

  if (Object.keys(invalid).length > 0) {
    throw new PlatformApiError(await refusalSentence(recordTable, recordId, invalid, result.saved), 422)
  }

  return { saved: result.saved, ignored: result.ignored, invalid }
}

/** The refused answers named in a 422 (`custom_fields.<id>` or `values.<id>` to its first sentence), or null when the failure is about anything else. */
function refusedAnswers(cause: unknown): Record<number, string> | null {
  if (!(cause instanceof PlatformApiError) || cause.status !== 422) return null

  const refused: Record<number, string> = {}

  for (const [key, sentences] of Object.entries(cause.fieldErrors ?? {})) {
    const match = /^(?:custom_fields\.|values\.)(\d+)$/.exec(key)
    const first = Array.isArray(sentences) ? sentences[0] : undefined
    if (match && typeof first === 'string' && first.trim() !== '') refused[Number(match[1])] = first
  }

  return Object.keys(refused).length > 0 ? refused : null
}

/** "Budget: Above the maximum of 100. Source: Enter text." and, when some were kept, " The other answers were saved." */
async function refusalSentence(recordTable: string, recordId: number, refused: Record<number, string>, kept: number): Promise<string> {
  let names: Record<number, string> = {}

  try {
    const form = await fieldsClient.resolveFields(recordTable, 'edit', recordId)
    names = Object.fromEntries((form.fields ?? []).map((field) => [field.id, field.label]))
  } catch {
    // The sentences alone still say what is wrong.
  }

  const lines = Object.entries(refused).map(([id, sentence]) => (names[Number(id)] ? `${names[Number(id)]}: ${sentence}` : sentence))

  return kept > 0 ? `${lines.join(' ')} The other answers were saved.` : lines.join(' ')
}
