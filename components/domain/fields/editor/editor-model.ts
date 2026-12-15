/**
 * Field settings editor: the rules of the screen that need no browser. The panel's draft and how it becomes a request, what is wrong with a draft, which
 * record and screen open first, and the sentences built from the catalogue. Pure, so each rule has a test that does not render anything.
 */

import { hasChoices, type AnswerField, type Catalogue, type CatalogueEntity, type CatalogueModule, type FieldInput, type FieldRow, type FieldScope, type FieldType, type FieldUpdate, type FormView, type SurfaceKey } from '@/lib/fields/types'
import { COPY, joinWords, LEGACY_TYPE_TITLE, TYPE_COPY } from './copy'

export const NAME_MAX = 50
export const HELP_MAX = 255

const NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)$/

// ───────────────────────────────────────────────────────────────────────────── the draft

export interface ChoiceDraft {
  /** A key for the list on screen, never sent. */
  id: string
  /** Present for a choice that already exists. */
  value?: string
  label: string
}

/** What the panel holds while a person types: text and booleans, nothing the server has to be asked about. */
export interface Draft {
  label: string
  type: string
  required: boolean
  scope: FieldScope
  help: string
  section: string
  choices: ChoiceDraft[]
  min: string
  max: string
  preset: string
  sensitive: boolean
  viewRoles: string[]
  editRoles: string[]
}

export function emptyDraft(section: string | null): Draft {
  return { label: '', type: 'text', required: false, scope: 'org', help: '', section: section ?? '', choices: [], min: '', max: '', preset: '', sensitive: false, viewRoles: [], editRoles: [] }
}

export function draftOf(row: FieldRow): Draft {
  return {
    label: row.label,
    type: row.type,
    required: row.required,
    scope: row.scope,
    help: row.help_text ?? '',
    section: row.section ?? '',
    choices: row.options.filter((option) => option.active).map((option) => ({ id: `kept-${option.value}`, value: option.value, label: option.label })),
    min: row.number_min ?? '',
    max: row.number_max ?? '',
    preset: row.preset ?? '',
    sensitive: row.sensitive,
    viewRoles: [...row.view_roles],
    editRoles: [...row.edit_roles],
  }
}

function choicesOf(draft: Draft): Array<{ value?: string; label: string }> {
  return draft.choices
    .map((choice) => ({ ...(choice.value ? { value: choice.value } : {}), label: choice.label.trim() }))
    .filter((choice) => choice.label !== '')
}

/** The body of `POST /fields`. A new field is made for this organisation or for it and its branches; offering it to the platform is a separate call. */
export function inputOf(draft: Draft, entity: string): FieldInput {
  const input: FieldInput = {
    entity,
    label: draft.label.trim(),
    type: draft.type as FieldType,
    required: draft.required,
    help_text: draft.help.trim() || null,
    scope: draft.scope === 'group' ? 'group' : 'org',
    sensitive: draft.sensitive,
    view_roles: draft.viewRoles,
    edit_roles: draft.editRoles,
  }

  if (draft.section) input.section = draft.section
  if (hasChoices(draft.type)) input.options = choicesOf(draft)
  if (draft.type === 'number') {
    input.number_min = draft.min.trim() || null
    input.number_max = draft.max.trim() || null
  }
  if (draft.type === 'text') input.preset = draft.preset || null

  return input
}

/** The body of `PUT /fields/{id}`: what can change. Never the record, the type or who gets it. */
export function updateOf(draft: Draft): FieldUpdate {
  const { entity: _entity, type: _type, scope: _scope, ...rest } = inputOf(draft, '')
  return rest
}

/** Has the person changed anything. The keys the list uses on screen do not count. */
export function isDraftDirty(draft: Draft, baseline: Draft): boolean {
  const plain = (value: Draft) => JSON.stringify({ ...value, label: value.label.trim(), help: value.help.trim(), choices: value.choices.map((choice) => [choice.value ?? null, choice.label.trim()]) })
  return plain(draft) !== plain(baseline)
}

export interface DraftProblems {
  label?: string
  /** The existing field the name clashes with, so the message can offer to open it. */
  takenId?: number
  options?: string
  number_min?: string
  number_max?: string
}

/** What is wrong with a draft, in sentences, before anything is sent. `taken` is every definition on this record, hidden ones too. */
export function draftProblems(draft: Draft, context: { record: string; taken: ReadonlyArray<{ id: number; label: string }>; selfId: number | null }): DraftProblems {
  const problems: DraftProblems = {}
  const label = draft.label.trim()

  if (label === '') problems.label = COPY.nameRequired
  else {
    const clash = context.taken.find((other) => other.id !== context.selfId && other.label.trim().toLowerCase() === label.toLowerCase())
    if (clash) {
      problems.label = COPY.nameTaken(clash.label, context.record)
      problems.takenId = clash.id
    }
  }

  if (hasChoices(draft.type)) {
    const names = draft.choices.map((choice) => choice.label.trim().toLowerCase()).filter((name) => name !== '')
    if (names.length === 0) problems.options = COPY.choicesNeeded
    else if (new Set(names).size !== names.length) problems.options = COPY.choicesTwin
  }

  if (draft.type === 'number') {
    const min = draft.min.trim()
    const max = draft.max.trim()
    if (min !== '' && !NUMBER.test(min)) problems.number_min = COPY.numberNeeded
    if (max !== '' && !NUMBER.test(max)) problems.number_max = COPY.numberNeeded
    if (!problems.number_min && !problems.number_max && min !== '' && max !== '' && Number(min) > Number(max)) problems.number_min = COPY.minMaxOrder
  }

  return problems
}

/** True when `draftProblems` found anything. */
export function hasProblems(problems: DraftProblems): boolean {
  return Object.keys(problems).some((key) => key !== 'takenId')
}

/** The field the live preview draws: the real input, built from what has been typed so far. */
export function previewOf(draft: Draft): AnswerField {
  return {
    id: 0,
    label: draft.label.trim() || COPY.previewName,
    type: draft.type,
    required: draft.required,
    help_text: draft.help.trim() || null,
    options: choicesOf(draft).map((choice, index) => ({ value: choice.value ?? `new-${index}`, label: choice.label, active: true })),
    number_min: draft.min.trim() || null,
    number_max: draft.max.trim() || null,
    preset: draft.preset || null,
  }
}

// ───────────────────────────────────────────────────────────────────────────── words built from the catalogue

export function typeTitle(type: string): string {
  return (TYPE_COPY as Record<string, { title: string }>)[type]?.title ?? LEGACY_TYPE_TITLE[type] ?? type
}

/** The screens a field shows on, as a person names them: "Add employee and Edit employee". The list of a record is a column, not a screen. */
export function screensOf(entity: CatalogueEntity | null | undefined): string {
  if (!entity) return ''
  const forms = entity.surfaces.filter((surface) => surface.key !== 'list')
  return joinWords((forms.length > 0 ? forms : entity.surfaces).map((surface) => surface.label))
}

/** The label of the first screen of a record, for "Open Add employee". */
export function firstScreen(entity: CatalogueEntity | null | undefined): { key: SurfaceKey; label: string } | null {
  const forms = entity?.surfaces.filter((surface) => surface.key !== 'list') ?? []
  return forms[0] ?? entity?.surfaces[0] ?? null
}

/** The small labels on a row: only what is unusual about the field. */
export function chipsOf(row: FieldRow): string[] {
  const chips: string[] = []
  if (row.required) chips.push(COPY.chipRequired)
  if (row.sensitive) chips.push(COPY.chipSensitive)
  if (row.scope === 'group') chips.push(COPY.chipBranches)
  if (row.scope === 'platform') chips.push(COPY.chipPlatform)
  if (row.state === 'hidden') chips.push(COPY.chipHidden)
  return chips
}

// ───────────────────────────────────────────────────────────────────────────── what opens first

/** The modules the page shows: all of them, or only the one a page pins. */
export function modulesFor(catalogue: Catalogue | null, moduleKey: string | null): CatalogueModule[] {
  if (!catalogue) return []
  return moduleKey ? catalogue.modules.filter((module) => module.key === moduleKey) : catalogue.modules
}

/** The record that opens first: the one asked for, else the employee, else the first. */
export function defaultEntity(entities: readonly CatalogueEntity[], wanted?: string | null): CatalogueEntity | null {
  return (
    entities.find((entity) => entity.key === wanted) ??
    entities.find((entity) => entity.key === 'tbluser') ??
    entities.find((entity) => entity.label.trim().toLowerCase() === 'employee') ??
    entities[0] ??
    null
  )
}

/** Every definition on a form, by id: the active ones in their sections, the hidden ones and the ones the platform offers. */
export function rowsById(form: FormView | null): Map<number, FieldRow> {
  const rows = new Map<number, FieldRow>()
  if (!form) return rows
  for (const section of form.sections) for (const row of section.fields) rows.set(row.id, row)
  for (const row of form.hidden) rows.set(row.id, row)
  for (const row of form.offered) rows.set(row.id, row)
  return rows
}

/** How many custom fields are on the form (hidden and offered ones are not). */
export function fieldCount(form: FormView | null): number {
  return form?.sections.reduce((total, section) => total + section.fields.length, 0) ?? 0
}
