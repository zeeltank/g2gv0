/**
 * THE TEN COMPETENCY DETAILS - their words, their limits, and the one rule for what a save may say about them (FO3, 5 Dec 2026; decision DEC12 = "store them";
 * gap GAP7 "forms silently throw data away").
 *
 * The Competency form has always shown ten fields the `competency` table has no column for - department, a proficiency-scale note, business link, learning resources,
 * assessment method, certifications, experience, SOP link, related competencies, tags. The server threw them away (QF4 hid them). They are stored now, in a 1:1 side table,
 * and travel in ONE block called `details`, in both directions:
 *
 *   read   `GET /competency-library/competency/{id}` and `.../detail` return `details: { department, proficiency_scale, ... }` (null = nothing recorded) ONLY when the
 *          server has the table. A record without the block comes from an older back end, from a back end whose migration has not run, or from a list row (the fallback when
 *          the single read fails) - and it must never be treated as "loaded and empty".
 *   write  the form sends `details` with ONLY the keys it has something to say about (see detailsForSave). The server leaves every key it is not sent exactly as stored.
 *
 * Why nested: the API already uses the flat names `proficiency_level` (the competency's CRITICALITY, the list column) and `department` (null on every list row). A flat
 * `proficiency_level` would pre-fill the "Proficiency scale note" box with "High", and a list row would look as if it had been loaded.
 *
 * Pure, so each case is tested without mounting a form.
 */

export const DETAIL_KEYS = [
  'department',
  'proficiency_scale',
  'business_link',
  'learning_resources',
  'assessment_method',
  'certifications',
  'experience_projects',
  'sop_link',
  'related_competencies',
  'tags',
] as const

export type DetailKey = (typeof DETAIL_KEYS)[number]

/** What the server returns in `details`: the text, or null when nothing is recorded. */
export type CompetencyDetailFields = Record<DetailKey, string | null>

/** What the form holds while it is open: always text. */
export type DetailValues = Record<DetailKey, string>

/** What a save carries: only the keys it has something to say about. An empty string means "clear it". */
export type DetailsPayload = Partial<Record<DetailKey, string>>

export interface DetailFieldSpec {
  key: DetailKey
  label: string
  /** The longest value the server keeps (it refuses longer ones; it never cuts). */
  max: number
  help?: string
  placeholder?: string
}

export const DEPARTMENT_FIELD: DetailFieldSpec = { key: 'department', label: 'Department', max: 191 }

/** Its own words, because the form also has a "Proficiency Scale" section for the five level descriptions. */
export const PROFICIENCY_NOTE_FIELD: DetailFieldSpec = {
  key: 'proficiency_scale',
  label: 'Proficiency scale note',
  max: 255,
  placeholder: 'e.g. 1-5 level scale',
  help: 'Optional. A short note on the scale this competency uses. What each level means is set in the Proficiency Scale section below.',
}

/** The block the form calls "Evidence and resources", in the order it shows them. Five of them also fill the competency panel's Attachments tab. */
export const EVIDENCE_FIELDS: DetailFieldSpec[] = [
  { key: 'business_link', label: 'Business link', max: 2000, placeholder: 'https://…' },
  { key: 'learning_resources', label: 'Learning resources', max: 2000, placeholder: 'Courses, guides, internal material' },
  { key: 'assessment_method', label: 'Assessment method', max: 2000, placeholder: 'e.g. Observation + MCQ' },
  { key: 'certifications', label: 'Certifications and qualifications', max: 2000 },
  { key: 'experience_projects', label: 'Experience and projects', max: 2000 },
  { key: 'sop_link', label: 'SOP and practice link', max: 2000 },
  { key: 'related_competencies', label: 'Related competencies', max: 2000, help: 'Comma separated.' },
  { key: 'tags', label: 'Tags', max: 2000, help: 'Comma separated.' },
]

/** Every field's label, for the panel. */
export const DETAIL_LABELS = Object.fromEntries(
  [DEPARTMENT_FIELD, PROFICIENCY_NOTE_FIELD, ...EVIDENCE_FIELDS].map((field) => [field.key, field.label]),
) as Record<DetailKey, string>

function emptyValues(): DetailValues {
  return Object.fromEntries(DETAIL_KEYS.map((key) => [key, ''])) as DetailValues
}

/** The form's starting values: the stored text, or '' for nothing recorded and for a record that carries no block. */
export function detailsFromRecord(loaded: Partial<CompetencyDetailFields> | null | undefined): DetailValues {
  const values = emptyValues()
  if (!loaded) return values
  for (const key of DETAIL_KEYS) values[key] = String(loaded[key] ?? '')
  return values
}

/**
 * Did the server send the `details` block? It is the proof that this server STORES these fields: only then may the form show the boxes for an existing record.
 * A list row never carries it (the list leaves the long fields out on purpose), so the fallback after a failed single read is hidden, not "loaded and empty".
 */
export function recordCarriesDetails(record: { details?: unknown } | null | undefined): boolean {
  const block = record?.details
  return typeof block === 'object' && block !== null
}

/**
 * What a save should say about the details, or undefined for "say nothing".
 *
 * `loaded` is the block the record arrived with (undefined = it carried none). Per key:
 *   the record did not carry the key + nothing typed -> not sent (leave the stored value alone: never turn "not loaded" into "clear it", which would erase it)
 *   the record did not carry the key + text typed    -> sent
 *   the record carried it + the text is unchanged     -> not sent (a stale form must not overwrite what a colleague saved in the meantime)
 *   the record carried it + the text changed          -> sent; an empty string clears it, on purpose
 * Same idea as experienceForSave (lib/organization/employee-record-fields.ts), one step stricter: an unchanged value is not re-sent either.
 */
export function detailsForSave(
  loaded: Partial<CompetencyDetailFields> | null | undefined,
  typed: Partial<Record<DetailKey, string>>,
): DetailsPayload | undefined {
  const out: DetailsPayload = {}
  for (const key of DETAIL_KEYS) {
    const text = String(typed[key] ?? '').trim()
    const carried = loaded != null && Object.prototype.hasOwnProperty.call(loaded, key)
    if (!carried) {
      if (text !== '') out[key] = text
      continue
    }
    const before = String(loaded[key] ?? '').trim()
    if (text !== before) out[key] = text
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** The rows the competency panel's Overview adds to Basic information, or none when the record carries no block (a row of dashes would claim "nothing recorded"). */
export function overviewRows(details: Partial<CompetencyDetailFields> | null | undefined): { key: DetailKey; label: string; value: string | null }[] {
  if (!details || typeof details !== 'object') return []
  const keys: DetailKey[] = ['department', 'proficiency_scale', 'related_competencies', 'tags']
  return keys.map((key) => {
    const value = String(details[key] ?? '').trim()
    return { key, label: DETAIL_LABELS[key], value: value === '' ? null : value }
  })
}
