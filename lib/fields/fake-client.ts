/**
 * Field settings: a stand-in for the server, for tests. Nothing here is used by the product.
 *
 * `createFakeFieldsClient()` answers every route of `FieldsClient` from a small in-memory world, with the behaviour the contract promises (a new field lands in its
 * section, a hidden one moves to `hidden`, a move swaps neighbours, an offer makes the field a platform field and so on), records every call, and can be told
 * to fail the next call or to hold it until the test lets it go. Fixtures are in the same file so a test names what it needs and reads it back.
 */

import { PlatformApiError, type FieldsClient } from './client'
import { activeChoices, isAnswerable, normaliseAnswer, validateAnswers } from './validate'
import type {
  Catalogue,
  CatalogueEntity,
  FieldInput,
  FieldRow,
  FieldUpdate,
  FormView,
  ListSurfaceKey,
  ResolvedField,
  SurfaceKey,
} from './types'

// ───────────────────────────────────────────────────────────────────────────── fixtures

export const EMPLOYEE = 'tbluser'
export const LEAVE = 'tblleave_request'
export const LEAD = 'crm_leads'

function entity(key: string, label: string, noun: string, sections: Array<[string, string]>): CatalogueEntity {
  return {
    key,
    label,
    surfaces: [
      { key: 'create', label: `Add ${noun}` },
      { key: 'edit', label: `Edit ${noun}` },
    ],
    sections: sections.map(([sectionKey, sectionLabel]) => ({ key: sectionKey, label: sectionLabel })),
  }
}

export function catalogueFixture(over: Partial<Catalogue> = {}): Catalogue {
  return {
    organisation: { id: 7, name: 'ABC School', branch_count: 2 },
    can_manage: true,
    can_offer: false,
    modules: [
      {
        key: 'organization',
        label: 'Organisation',
        entities: [entity(EMPLOYEE, 'Employee', 'employee', [['personal', 'Personal details'], ['employment', 'Employment'], ['extra', 'Additional details']])],
      },
      { key: 'hrms', label: 'HRMS', entities: [entity(LEAVE, 'Leave request', 'leave request', [['main', 'Leave details']])] },
      {
        key: 'crm',
        label: 'Sales & Marketing',
        entities: [entity(LEAD, 'Lead', 'lead', [['main', 'Lead details']]), entity('crm_contacts', 'Contact', 'contact', [['main', 'Contact details']])],
      },
    ],
    ...over,
  }
}

/** A definition with every field filled, for a test to override. */
export function rowFixture(over: Partial<FieldRow> & Pick<FieldRow, 'id' | 'label' | 'type'>): FieldRow {
  return {
    key: over.label.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    required: false,
    help_text: null,
    section: 'personal',
    state: 'active',
    scope: 'org',
    owner: 'this',
    sensitive: false,
    view_roles: [],
    edit_roles: [],
    options: [],
    number_min: null,
    number_max: null,
    preset: null,
    answers: 0,
    can_edit: true,
    ...over,
  }
}

const choices = (labels: string[]) => labels.map((label) => ({ value: label.toLowerCase().replace(/[^a-z0-9]+/g, '_'), label, active: true }))

/** The employee's own fields in the order they are shown, plus one hidden and two the platform offers. */
export function employeeRowsFixture(): FieldRow[] {
  return [
    rowFixture({ id: 11, label: 'Emergency contact number', type: 'phone', help_text: 'Someone we can call at any hour', section: 'personal' }),
    rowFixture({ id: 12, label: 'Blood group', type: 'dropdown', required: true, options: choices(['A positive', 'B positive', 'O positive']), section: 'personal' }),
    rowFixture({ id: 13, label: 'Languages spoken', type: 'pickmany', options: choices(['English', 'Hindi', 'Gujarati']), section: 'extra' }),
    rowFixture({ id: 14, label: 'Union member since', type: 'date', scope: 'group', sensitive: true, section: 'employment' }),
    rowFixture({ id: 15, label: 'Old badge number', type: 'text', state: 'hidden', answers: 312, section: 'personal' }),
    rowFixture({ id: 21, label: 'Passport number', type: 'text', scope: 'platform', owner: 'platform', can_edit: false, section: null, org_on: false }),
    rowFixture({ id: 22, label: 'Vaccination status', type: 'yesno', scope: 'platform', owner: 'platform', can_edit: false, section: null, org_on: true }),
  ]
}

const BUILT_INS: Record<string, Record<string, string[]>> = {
  [EMPLOYEE]: {
    personal: ['Full name', 'Date of birth', 'Gender', 'Marital status'],
    employment: ['Joining date', 'Department', 'Designation'],
    extra: [],
  },
}

// ───────────────────────────────────────────────────────────────────────────── the fake

interface StoredRow extends FieldRow {
  entity: string
}

export interface FakeCall {
  name: keyof FieldsClient
  args: unknown[]
}

export interface FakeFieldsClient extends FieldsClient {
  calls: FakeCall[]
  /** The calls to one route, in order. */
  callsTo(name: keyof FieldsClient): FakeCall[]
  /** The rows as the fake holds them now. */
  rows(entityKey?: string): FieldRow[]
  /** Answers by record: `answers[entity][record][fieldId]`. */
  answers: Record<string, Record<number, Record<number, string | null>>>
  /** Make the next call to this route fail with this. */
  failNext(name: keyof FieldsClient, cause: unknown): void
  /** Make the next call to this route wait. Returns the function that lets it go. */
  hold(name: keyof FieldsClient): () => void
  /** Answers to refuse on save: field id to the sentence. */
  refuse(fieldId: number, message: string): void
  /** Fields this person may not see the answer of. */
  maskField(fieldId: number): void
  /** What an offer preview reports. */
  offerPreview: { organisations: number; key_clashes: Array<{ organisation: string | number }> }
}

export interface FakeOptions {
  catalogue?: Catalogue
  rows?: Array<FieldRow & { entity?: string }>
  answers?: FakeFieldsClient['answers']
  /** False is a person who may see only their own record: a list gives them no custom columns and no filters. Default true. */
  canViewAll?: boolean
}

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

function unprocessable(message: string, errors: Record<string, string[]>) {
  return new PlatformApiError(message, 422, errors)
}

export function createFakeFieldsClient(options: FakeOptions = {}): FakeFieldsClient {
  const catalogue = options.catalogue ?? catalogueFixture()
  const source: Array<FieldRow & { entity?: string }> = options.rows ?? employeeRowsFixture()
  const store: StoredRow[] = source.map((row) => ({ ...row, entity: row.entity ?? EMPLOYEE }))
  const answers: FakeFieldsClient['answers'] = options.answers ?? {}
  const calls: FakeCall[] = []
  const failures = new Map<string, unknown[]>()
  const holds = new Map<string, Array<Promise<void>>>()
  const refused = new Map<number, string>()
  const masked = new Set<number>()
  let nextId = 100

  const entityOf = (key: string): CatalogueEntity => {
    const found = catalogue.modules.flatMap((module) => module.entities).find((candidate) => candidate.key === key)
    if (!found) throw new PlatformApiError('That record is not known.', 404)
    return found
  }
  const find = (id: number): StoredRow => {
    const row = store.find((candidate) => candidate.id === id)
    if (!row) throw new PlatformApiError('That field does not exist.', 404)
    return row
  }
  const strip = ({ entity: _entity, ...row }: StoredRow): FieldRow => structuredClone(row)

  /** Every route goes through here: log it, wait if held, fail if told to. */
  async function route<T>(name: keyof FieldsClient, args: unknown[], run: () => T): Promise<T> {
    calls.push({ name, args })
    const held = holds.get(name)?.shift()
    if (held) await held
    const failure = failures.get(name)?.shift()
    if (failure !== undefined) throw failure
    return run()
  }

  function form(entityKey: string, surface: SurfaceKey): FormView {
    const record = entityOf(entityKey)
    const mine = store.filter((row) => row.entity === entityKey)

    return {
      entity: { key: record.key, label: record.label },
      surface,
      organisation: { id: catalogue.organisation.id, name: catalogue.organisation.name },
      sections: record.sections.map((section) => ({
        key: section.key,
        label: section.label,
        built_in: (BUILT_INS[entityKey]?.[section.key] ?? []).map((label) => ({ label })),
        fields: mine.filter((row) => row.state === 'active' && row.scope !== 'platform' && row.section === section.key).map(strip),
      })),
      offered: mine.filter((row) => row.scope === 'platform').map(strip),
      hidden: mine.filter((row) => row.state === 'hidden' && row.scope !== 'platform').map(strip),
    }
  }

  const editable = (surface: SurfaceKey | ListSurfaceKey) => surface === 'create' || surface === 'edit'

  const client: FakeFieldsClient = {
    calls,
    answers,
    offerPreview: { organisations: 12, key_clashes: [{ organisation: 'North campus' }] },
    callsTo: (name) => calls.filter((call) => call.name === name),
    rows: (entityKey) => store.filter((row) => !entityKey || row.entity === entityKey).map(strip),
    failNext: (name, cause) => void failures.set(name, [...(failures.get(name) ?? []), cause]),
    hold: (name) => {
      let release: () => void = () => {}
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      holds.set(name, [...(holds.get(name) ?? []), gate])
      return release
    },
    refuse: (fieldId, message) => void refused.set(fieldId, message),
    maskField: (fieldId) => void masked.add(fieldId),

    getCatalogue: (...args) => route('getCatalogue', args, () => structuredClone(catalogue)),

    getForm: (entityKey, surface) => route('getForm', [entityKey, surface], () => form(entityKey, surface)),

    createField: (input: FieldInput) =>
      route('createField', [input], () => {
        entityOf(input.entity)
        const label = input.label.trim()
        if (store.some((row) => row.entity === input.entity && row.scope !== 'platform' && row.label.toLowerCase() === label.toLowerCase())) {
          throw unprocessable('This could not be saved.', { label: [`You already have a field called "${label}".`] })
        }
        const id = nextId++
        const row: StoredRow = {
          ...rowFixture({ id, label, type: input.type }),
          entity: input.entity,
          key: slug(label),
          required: input.required ?? false,
          help_text: input.help_text ?? null,
          section: input.section ?? entityOf(input.entity).sections[0]?.key ?? null,
          scope: input.scope ?? 'org',
          sensitive: input.sensitive ?? false,
          view_roles: input.view_roles ?? [],
          edit_roles: input.edit_roles ?? [],
          options: (input.options ?? []).map((option) => ({ value: option.value ?? slug(option.label), label: option.label, active: true })),
          number_min: input.number_min ?? null,
          number_max: input.number_max ?? null,
          preset: input.preset ?? null,
        }
        store.push(row)
        return { id }
      }),

    updateField: (id: number, input: FieldUpdate) =>
      route('updateField', [id, input], () => {
        const row = find(id)
        if (input.label !== undefined) row.label = input.label.trim()
        if (input.required !== undefined) row.required = input.required
        if (input.help_text !== undefined) row.help_text = input.help_text
        if (input.section !== undefined) row.section = input.section
        if (input.sensitive !== undefined) row.sensitive = input.sensitive
        if (input.view_roles !== undefined) row.view_roles = input.view_roles
        if (input.edit_roles !== undefined) row.edit_roles = input.edit_roles
        if (input.number_min !== undefined) row.number_min = input.number_min
        if (input.number_max !== undefined) row.number_max = input.number_max
        if (input.preset !== undefined) row.preset = input.preset
        if (input.options !== undefined) {
          // A choice left out is hidden, never deleted: it stays on the definition as inactive.
          const kept = new Set(input.options.map((option) => option.value).filter(Boolean))
          const next = row.options.map((option) => (kept.has(option.value) ? option : { ...option, active: false }))
          for (const option of input.options) {
            const existing = option.value ? next.find((candidate) => candidate.value === option.value) : undefined
            if (existing) existing.label = option.label
            else next.push({ value: option.value ?? slug(option.label), label: option.label, active: true })
          }
          row.options = next
        }
        return { id }
      }),

    hideField: (id) =>
      route('hideField', [id], () => {
        find(id).state = 'hidden'
        return { id }
      }),

    showField: (id) =>
      route('showField', [id], () => {
        find(id).state = 'active'
        return { id }
      }),

    moveField: (id, direction) =>
      route('moveField', [id, direction], () => {
        const row = find(id)
        const peers = store.filter((candidate) => candidate.entity === row.entity && candidate.section === row.section && candidate.state === 'active' && candidate.scope !== 'platform')
        const at = peers.indexOf(row)
        const other = peers[direction === 'up' ? at - 1 : at + 1]
        if (other) {
          const a = store.indexOf(row)
          const b = store.indexOf(other)
          ;[store[a], store[b]] = [store[b], store[a]]
        }
        return { id }
      }),

    previewOffer: (id) => route('previewOffer', [id], () => structuredClone(client.offerPreview)),

    offerField: (id) =>
      route('offerField', [id], () => {
        const row = find(id)
        row.scope = 'platform'
        row.owner = 'platform'
        row.org_on = true
        return { id }
      }),

    setOrgState: (id, enabled) =>
      route('setOrgState', [id, enabled], () => {
        find(id).org_on = enabled
        return { id, enabled }
      }),

    getImpact: (id) => route('getImpact', [id], () => ({ answers: find(id).answers })),

    resolveFields: (entityKey, surface, record) =>
      route('resolveFields', [entityKey, surface, record], () => {
        entityOf(entityKey)
        const fields: ResolvedField[] = store
          .filter((row) => row.entity === entityKey && row.state === 'active' && (row.scope !== 'platform' || row.org_on))
          // A filter is never offered for an answer this person sees only as hidden (the server refuses it: it would read the answer out a guess at a time).
          .filter((row) => !(surface === 'filter' && masked.has(row.id)))
          .map((row) => ({
            id: row.id,
            key: row.key,
            label: row.label,
            type: row.type,
            required: row.required && editable(surface),
            editable: editable(surface) && !masked.has(row.id),
            masked: masked.has(row.id),
            help_text: row.help_text,
            section: row.section ?? 'extra',
            options: activeChoices(row.options).map(({ value, label }) => ({ value, label })),
            number_min: row.number_min,
            number_max: row.number_max,
            preset: row.preset,
            reason: 'Yours: made by this organisation.',
            ...(record ? { value: masked.has(row.id) ? null : (answers[entityKey]?.[record]?.[row.id] ?? null) } : {}),
          }))
        const viewsAll = options.canViewAll !== false

        return { entity: entityKey, surface, can_view_all: viewsAll, fields: surface === 'filter' && !viewsAll ? [] : fields }   // like the server, it does not say `can_manage` unless asked to (a test adds it)
      }),

    getValues: (entityKey, ids, only) =>
      route('getValues', only && only.length > 0 ? [entityKey, ids, only] : [entityKey, ids], () => {
        const wanted = (id: number) => !only || only.length === 0 || only.includes(id)

        return {
          fields: store.filter((row) => row.entity === entityKey && row.state === 'active' && wanted(row.id)).map((row) => ({ id: row.id, key: row.key, label: row.label, type: row.type })),
          values: Object.fromEntries(ids.map((id) => [String(id), Object.fromEntries(Object.entries(answers[entityKey]?.[id] ?? {}).filter(([fieldId]) => wanted(Number(fieldId))))])),
        }
      }),

    getRecordValues: (entityKey, id) =>
      route('getRecordValues', [entityKey, id], () => ({
        fields: store.filter((row) => row.entity === entityKey && row.state === 'active').map((row) => ({ id: row.id, key: row.key, label: row.label, type: row.type })),
        values: Object.fromEntries(Object.entries(answers[entityKey]?.[id] ?? {})),
      })),

    saveValues: (entityKey, id, values) =>
      route('saveValues', [entityKey, id, values], () => {
        const resolved = store.filter((row) => row.entity === entityKey && row.state === 'active')
        const check = validateAnswers(resolved.filter(isAnswerable), values, 'edit')
        const invalid: Record<string, string> = {}
        const ignored: number[] = [...check.ignored]
        let saved = 0

        for (const [key, raw] of Object.entries(values)) {
          const fieldId = Number(key)
          const row = resolved.find((candidate) => candidate.id === fieldId)
          if (!row) continue
          const problem = refused.get(fieldId) ?? check.errors[fieldId]
          if (problem) {
            invalid[key] = problem
            continue
          }
          const forRecord = ((answers[entityKey] ??= {})[id] ??= {})
          forRecord[fieldId] = normaliseAnswer(row, raw)
          saved += 1
        }

        if (saved === 0 && Object.keys(invalid).length > 0) throw unprocessable('Nothing was saved.', Object.fromEntries(Object.entries(invalid).map(([key, message]) => [`values.${key}`, [message]])))

        return { saved, ignored, invalid, warnings: [] }
      }),
  }

  return client
}
