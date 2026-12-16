/**
 * Field settings: the shapes that travel between this screen and the server (CONTRACT.md section 9, the wire shapes).
 *
 * Every success is the platform envelope `{ success: true, message, data }`; `platformRequest` unwraps it, so everything below is the `data`. A refusal is
 * `{ success: false, message, errors? }` and arrives as a PlatformApiError with the field messages in `fieldErrors`.
 *
 * Two things in here are rules of the product and not just shapes:
 *   - The nine types a person can ADD are FIELD_TYPES. `checkbox` and `file` still exist on old definitions and are still read and shown, but they are never
 *     offered for a new field: a `checkbox` holds one value (the old defect) and a `file` has no upload path yet.
 *   - A stored `pickmany` answer is `|a|b|` and a stored `yesno` answer is `yes` or `no`. The API sends and accepts those same strings.
 */

/** The types a person can pick when adding a field, in the order the tiles show them. */
export const FIELD_TYPES = ['text', 'textarea', 'number', 'date', 'yesno', 'dropdown', 'pickmany', 'phone', 'email'] as const
export type FieldType = (typeof FIELD_TYPES)[number]

/** Types that old definitions can still carry. Shown and read, never offered for a new field. */
export const LEGACY_FIELD_TYPES = ['checkbox', 'file'] as const
export type LegacyFieldType = (typeof LEGACY_FIELD_TYPES)[number]

export type AnyFieldType = FieldType | LegacyFieldType

/** True for a type a person may choose for a new field. */
export function isOfferedType(type: string): type is FieldType {
  return (FIELD_TYPES as readonly string[]).includes(type)
}

/** The types whose answer is one of a list of choices the administrator wrote. */
export function hasChoices(type: string): boolean {
  return type === 'dropdown' || type === 'pickmany' || type === 'checkbox'
}

/** The screens of a record that can show a custom field. */
export type SurfaceKey = 'create' | 'edit' | 'detail' | 'list'

/** What a list screen asks the server about, beside `list`: the fields a person may narrow the list by, and the ones a download carries. The editor does not offer these as screens. */
export type ListSurfaceKey = 'filter' | 'export'

/** `org`: this organisation only. `group`: this organisation and its branches. `platform`: offered to every organisation, each decides whether to use it. */
export type FieldScope = 'org' | 'group' | 'platform'

/** Who made the definition, from the point of view of the organisation asking. */
export type FieldOwner = 'this' | 'group' | 'platform'

export type FieldState = 'active' | 'hidden'

/** The ready-made formats of a short-text answer. `phone` and `email` are also types of their own. */
export const PRESETS = ['phone', 'email', 'pincode', 'pan'] as const
export type Preset = (typeof PRESETS)[number]

// ───────────────────────────────────────────────────────────────────────────── GET /catalogue

export interface CatalogueSurface {
  key: SurfaceKey
  /** What the person calls the screen: "Add employee". */
  label: string
}

export interface CatalogueSection {
  key: string
  label: string
}

export interface CatalogueEntity {
  /** Identity for the API. Never shown. */
  key: string
  /** "Employee". */
  label: string
  surfaces: CatalogueSurface[]
  sections: CatalogueSection[]
}

export interface CatalogueModule {
  key: string
  label: string
  entities: CatalogueEntity[]
}

export interface Catalogue {
  organisation: { id: number; name: string; branch_count: number }
  /** May this person add and change fields. */
  can_manage: boolean
  /** May this person offer a field to every organisation (a platform owner). */
  can_offer: boolean
  modules: CatalogueModule[]
}

// ───────────────────────────────────────────────────────────────────────────── GET /forms/{entity}

export interface FieldOptionRow {
  value: string
  label: string
  active: boolean
}

export interface FieldRow {
  id: number
  /** Identity inside one organisation. Never shown. */
  key: string
  label: string
  type: AnyFieldType
  required: boolean
  help_text: string | null
  /** The key of the section it lands in. */
  section: string | null
  state: FieldState
  scope: FieldScope
  owner: FieldOwner
  sensitive: boolean
  view_roles: string[]
  edit_roles: string[]
  options: FieldOptionRow[]
  number_min: string | null
  number_max: string | null
  preset: string | null
  /** Offered rows only: has this organisation switched it on. */
  org_on?: boolean
  /** How many saved answers there are. */
  answers: number
  /** May this organisation change the definition. */
  can_edit: boolean
}

export interface BuiltInField {
  label: string
}

export interface FormSectionRow {
  key: string
  label: string
  built_in: BuiltInField[]
  fields: FieldRow[]
}

export interface FormView {
  entity: { key: string; label: string }
  surface: SurfaceKey
  organisation: { id: number; name: string }
  sections: FormSectionRow[]
  /** Fields the platform offers this organisation, switched on or off. */
  offered: FieldRow[]
  /** This organisation's own hidden fields. */
  hidden: FieldRow[]
}

// ───────────────────────────────────────────────────────────────────────────── writes

export interface FieldOptionInput {
  /** Present for a choice that already exists, absent for a new one. */
  value?: string
  label: string
}

/** `POST /fields`. */
export interface FieldInput {
  entity: string
  label: string
  type: FieldType
  required?: boolean
  help_text?: string | null
  section?: string | null
  /** A new field is made for this organisation or for it and its branches. Offering to the platform is a separate call. */
  scope?: 'org' | 'group'
  options?: FieldOptionInput[]
  number_min?: string | null
  number_max?: string | null
  preset?: string | null
  sensitive?: boolean
  view_roles?: string[]
  edit_roles?: string[]
}

/** `PUT /fields/{id}`: the same subset without entity, type and scope, which never change. */
export type FieldUpdate = Omit<FieldInput, 'entity' | 'type' | 'scope'>

export interface IdResult {
  id: number
}

export type MoveDirection = 'up' | 'down'

/** `POST /fields/{id}/offer?dry=1`. */
export interface OfferPreview {
  organisations: number
  key_clashes: Array<{ organisation: string | number }>
}

export interface OrgStateResult {
  id: number
  enabled: boolean
}

export interface ImpactResult {
  answers: number
}

// ───────────────────────────────────────────────────────────────────────────── GET /resolve/{entity}/{surface}

/** A field as one form needs it: the definition's useful half, whether this person may fill it, and (when a record was asked for) its answer. */
export interface ResolvedField {
  id: number
  key: string
  label: string
  type: AnyFieldType
  required: boolean
  editable: boolean
  /** The answer is hidden from this person: show "Hidden" and never send it back. */
  masked: boolean
  help_text: string | null
  section: string | null
  options: Array<{ value: string; label: string }>
  number_min: string | null
  number_max: string | null
  preset: string | null
  /** One plain sentence on why this person sees the field. */
  reason: string
  /** Only when a record was asked for. */
  value?: string | null
}

export interface ResolveResult {
  entity: string
  surface: SurfaceKey | ListSurfaceKey
  /** May this person change the fields of this kind of record in Field settings. A form shows "Add or change custom fields" only when it is true. */
  can_manage?: boolean
  /**
   * May this person see the records of this kind in general, not only their own. A list shows custom columns and filters only when it is true: somebody who may see only
   * their own record would otherwise be offered a column that is empty for everybody else, and a filter that is refused. Absent (an older server) reads as false.
   */
  can_view_all?: boolean
  fields: ResolvedField[]
}

// ───────────────────────────────────────────────────────────────────────────── /values

export interface ValueColumn {
  id: number
  key: string
  label: string
  type: AnyFieldType
}

/** `GET /values/{entity}?ids=1,2,3`: the answers of a list, one object per record id. */
export interface ValuesBatch {
  fields: ValueColumn[]
  values: Record<string, Record<string, string | null>>
}

/** One record's answers, field id to answer. */
export interface RecordValues {
  fields: ValueColumn[]
  values: Record<string, string | null>
}

/** `POST /values/{entity}/{id}`. */
export interface SaveValuesResult {
  saved: number
  /** Field ids the server did not store: a field this record may not have. */
  ignored: number[]
  /** Field id to why that answer was not stored. */
  invalid: Record<string, string>
  warnings: string[]
}

/** What a host's own reply gains after a 2xx, when the answers travelled with it. */
export type HostCustomFieldsReply = { saved: number; ignored: number[]; invalid: Record<string, string> } | { error: string }

/** The `custom_fields` object of a host request: field id to answer. */
export type CustomFieldsPayload = Record<string, string | null>

// ───────────────────────────────────────────────────────────────────────────── what a control needs

/**
 * What an input needs to know about a field. Both a ResolvedField (a form) and a FieldRow (the editor) satisfy it, and so does the editor's draft, which is how
 * the live preview uses the same component as the real form.
 */
export interface AnswerField {
  id: number
  label: string
  type: string
  required: boolean
  help_text: string | null
  options: ReadonlyArray<{ value: string; label: string; active?: boolean }>
  number_min: string | null
  number_max: string | null
  preset: string | null
  /** False when this person may not change the answer. Absent means true. */
  editable?: boolean
  /** True when the answer is hidden from this person. */
  masked?: boolean
}
