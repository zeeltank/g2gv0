'use client'

/**
 * Field settings: the hook a form uses to show, fill, check and send its custom fields.
 *
 *   const custom = useCustomFields({ entity, surface: 'create' })
 *   …
 *   <CustomFieldsSection … fields={custom.fields} values={custom.values} onChange={custom.setValues} errors={custom.errors} />
 *   …
 *   await api.post('/employees', { ...body, custom_fields: custom.payload })     // the server's guard checks and stores them with the record
 *
 * ── WHAT `payload` IS ───────────────────────────────────────────────────────
 *
 * The `custom_fields` object of a host request: field id to answer. It holds only what the server may take:
 *   - a CREATE screen sends every answer that is not empty;
 *   - any other screen sends only the answers that CHANGED, so an untouched field is never rewritten (and a field the person cannot see is never blanked);
 *   - a field that is read-only for this person, hidden from them, or a `file` is never in it.
 * Whether an empty answer is allowed is checked on the server in the same request; `validate()` runs the same rules here first.
 *
 * ── DERIVED, NOT COPIED ─────────────────────────────────────────────────────
 *
 * What was loaded, what the person typed and what went wrong are each tagged with the request they belong to, and everything the caller sees is worked out from
 * those. Changing the entity, the screen or the record therefore shows "loading" at once and can never show the old form's fields or errors for a moment, and
 * there is no effect that copies state into state. `client` is read through a ref so a caller that builds one inline cannot start a fetch loop.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { describePlatformError, fieldMessages, fieldsClient, type FieldsClient } from './client'
import type { CustomFieldsPayload, ResolvedField, SaveValuesResult, SurfaceKey } from './types'
import { isAnswerable, normaliseAnswer, validateAnswers } from './validate'

export interface UseCustomFieldsOptions {
  /** The record kind, as the catalogue names it. Nothing loads while it is empty. */
  entity: string | null | undefined
  surface: SurfaceKey
  /** The record being edited. Absent on an Add screen. */
  recordId?: number | null
  /** False loads nothing and shows no fields. */
  enabled?: boolean
  client?: FieldsClient
}

/** Field id to answer. */
export type AnswerValues = Record<number, string | null>
/** Field id to the sentence that says what is wrong with it. */
export type AnswerErrors = Record<number, string>

/** What the server said, key to one sentence or a list of them. */
export type ServerMessages = Record<string, readonly string[] | string>

export interface AppliedErrors {
  /** The fields that now show a message, in the order they appear on the form. */
  ids: number[]
  /** The sections those fields are in, each once. A wizard uses them to jump to the step with the first problem. */
  sections: string[]
  /** The first of `ids`, to put focus on. */
  first: number | null
  /** Messages about custom fields that name no field this form has. */
  unplaced: string[]
}

export interface SaveOutcome {
  ok: boolean
  result: SaveValuesResult | null
  /** One sentence for a person when `ok` is false. */
  message: string | null
}

export interface UseCustomFields {
  /** The fields this person sees on this screen, in order, as the server resolved them. */
  fields: ResolvedField[]
  values: AnswerValues
  setValue: (id: number, value: string | null) => void
  /** Replaces the answers wholesale: for a section that edits the whole map at once. */
  setValues: (next: AnswerValues) => void
  errors: AnswerErrors
  loading: boolean
  /** Why the fields could not be loaded, or null. */
  error: string | null
  /** May this person change the fields of this kind of record (Field settings)? False until the fields have loaded. */
  canManage: boolean
  /** The `custom_fields` object for a host request. */
  payload: CustomFieldsPayload
  /** Has anything been changed since it was loaded or last saved. */
  dirty: boolean
  /** Runs the client-side checks, shows what they find and answers whether the form may be sent. */
  validate: () => boolean
  /** Puts the server's `custom_fields.<id>` messages next to their fields. Takes the `errors` object, or the failure that carries it. */
  applyServerErrors: (errors: ServerMessages | Error | null | undefined) => AppliedErrors
  /** Saves through the generic route, for a record that already exists (or one the host just made: pass its id). */
  save: (recordId?: number) => Promise<SaveOutcome>
}

const EMPTY_FIELDS: ResolvedField[] = []
const EMPTY_VALUES: AnswerValues = {}
const EMPTY_ERRORS: AnswerErrors = {}

interface Loaded {
  key: string
  fields: ResolvedField[]
  error: string | null
  canManage: boolean
}

interface Keyed<T> {
  key: string
  value: T
}

/** What each field holds when nothing has been typed: the stored answer, for the fields this person may fill. */
function seedOf(fields: readonly ResolvedField[]): AnswerValues {
  const seed: AnswerValues = {}
  for (const field of fields) {
    if (isAnswerable(field)) seed[field.id] = field.value ?? null
  }
  return seed
}

function payloadOf(fields: readonly ResolvedField[], values: AnswerValues, seed: AnswerValues, surface: SurfaceKey): CustomFieldsPayload {
  const out: CustomFieldsPayload = {}

  for (const field of fields) {
    const now = normaliseAnswer(field, values[field.id] ?? null)

    if (surface === 'create') {
      if (now !== null) out[String(field.id)] = now
    } else if (now !== normaliseAnswer(field, seed[field.id] ?? null)) {
      out[String(field.id)] = now
    }
  }

  return out
}

/** `custom_fields.12`, `values.12` or a bare `12` to 12. */
function fieldIdOf(key: string): number | undefined {
  const match = /^(?:custom_fields\.|values\.)?(\d+)$/.exec(key)
  return match ? Number(match[1]) : undefined
}

function aboutCustomFields(key: string): boolean {
  return key === 'custom_fields' || key.startsWith('custom_fields.') || key === 'values' || key.startsWith('values.')
}

function sentences(value: readonly string[] | string): string[] {
  return (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string' && item.trim() !== '')
}

export function useCustomFields(options: UseCustomFieldsOptions): UseCustomFields {
  const { entity, surface, recordId = null, enabled = true } = options
  const requestKey = enabled && entity ? `${entity}|${surface}|${recordId ?? ''}` : null

  const clientRef = useRef<FieldsClient>(options.client ?? fieldsClient)
  useEffect(() => {
    clientRef.current = options.client ?? fieldsClient
  })

  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [edits, setEdits] = useState<Keyed<AnswerValues> | null>(null)
  const [failures, setFailures] = useState<Keyed<AnswerErrors> | null>(null)

  // A form that is switched off (a dialog that closed) forgets what was typed and what was said about it: the same dialog opened again is a new opening, and must not show the sentence of
  // the last one under an empty box, or the fields it loaded then. Adjusted while rendering, the way React asks for state that follows a prop, so no effect copies state into state.
  const [openKey, setOpenKey] = useState<string | null>(requestKey)
  if (openKey !== requestKey) {
    setOpenKey(requestKey)

    if (requestKey === null) {
      setLoaded(null)
      setEdits(null)
      setFailures(null)
    }
  }

  useEffect(() => {
    if (!requestKey || !entity) return

    let cancelled = false

    Promise.resolve()
      .then(() => clientRef.current.resolveFields(entity, surface, recordId))
      .then((result) => {
        if (!cancelled) setLoaded({ key: requestKey, fields: result.fields ?? [], error: null, canManage: result.can_manage === true })
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoaded({ key: requestKey, fields: [], error: describePlatformError(cause, 'The custom fields could not be loaded.'), canManage: false })
      })

    return () => {
      cancelled = true
    }
  }, [requestKey, entity, surface, recordId])

  const current = requestKey !== null && loaded !== null && loaded.key === requestKey ? loaded : null
  const fields = current?.fields ?? EMPTY_FIELDS
  const loading = requestKey !== null && current === null
  const error = current?.error ?? null
  const canManage = current?.canManage ?? false

  const seed = useMemo(() => seedOf(fields), [fields])
  const edited = edits !== null && edits.key === requestKey ? edits.value : EMPTY_VALUES
  const values = useMemo<AnswerValues>(() => (edited === EMPTY_VALUES ? seed : { ...seed, ...edited }), [seed, edited])
  const errors = failures !== null && failures.key === requestKey ? failures.value : EMPTY_ERRORS

  const answerable = useMemo(() => fields.filter(isAnswerable), [fields])
  const payload = useMemo(() => payloadOf(answerable, values, seed, surface), [answerable, values, seed, surface])
  const dirty = useMemo(
    () => answerable.some((field) => normaliseAnswer(field, values[field.id] ?? null) !== normaliseAnswer(field, seed[field.id] ?? null)),
    [answerable, values, seed],
  )

  const setValue = useCallback(
    (id: number, value: string | null) => {
      if (requestKey === null) return

      setEdits((previous) => ({ key: requestKey, value: { ...(previous !== null && previous.key === requestKey ? previous.value : {}), [id]: value } }))
      setFailures((previous) => {
        if (previous === null || previous.key !== requestKey || !(id in previous.value)) return previous
        const rest = { ...previous.value }
        delete rest[id]
        return { key: requestKey, value: rest }
      })
    },
    [requestKey],
  )

  const setValues = useCallback(
    (next: AnswerValues) => {
      if (requestKey === null) return

      setEdits({ key: requestKey, value: next })
      // A sentence is about the answer that was typed when it was said. Once that answer is changed the sentence goes (the others stay), as it does for `setValue`; the section hands over
      // the whole map at every keystroke, so this is where "typing clears that field's message" has to happen for it.
      setFailures((previous) => {
        if (previous === null || previous.key !== requestKey) return previous

        const kept: AnswerErrors = {}
        let dropped = false

        for (const [id, sentence] of Object.entries(previous.value)) {
          const field = Number(id)

          if ((next[field] ?? null) === (values[field] ?? null)) kept[field] = sentence
          else dropped = true
        }

        return dropped ? { key: requestKey, value: kept } : previous
      })
    },
    [requestKey, values],
  )

  const validate = useCallback((): boolean => {
    if (requestKey === null) return true
    const found = validateAnswers(answerable, payload, surface).errors
    setFailures({ key: requestKey, value: found })
    return Object.keys(found).length === 0
  }, [answerable, payload, surface, requestKey])

  const applyServerErrors = useCallback(
    (raw: ServerMessages | Error | null | undefined): AppliedErrors => {
      const messages: Record<string, string[]> = {}

      if (raw instanceof Error) Object.assign(messages, fieldMessages(raw))
      else for (const [key, value] of Object.entries(raw ?? {})) messages[key] = sentences(value)

      const known = new Set(fields.map((field) => field.id))
      const found: AnswerErrors = {}
      const unplaced: string[] = []

      for (const [key, list] of Object.entries(messages)) {
        if (list.length === 0) continue
        const id = fieldIdOf(key)

        if (id !== undefined && known.has(id)) found[id] = list[0]
        else if (id !== undefined || aboutCustomFields(key)) unplaced.push(...list)
      }

      const ids = fields.filter((field) => field.id in found).map((field) => field.id)
      const sections: string[] = []
      for (const field of fields) {
        if (field.id in found && field.section && !sections.includes(field.section)) sections.push(field.section)
      }

      if (requestKey !== null && ids.length > 0) {
        setFailures((previous) => ({ key: requestKey, value: { ...(previous !== null && previous.key === requestKey ? previous.value : {}), ...found } }))
      }

      return { ids, sections, first: ids[0] ?? null, unplaced }
    },
    [fields, requestKey],
  )

  const save = useCallback(
    async (recordIdOverride?: number): Promise<SaveOutcome> => {
      const target = recordIdOverride ?? recordId

      if (!entity || !target || requestKey === null) {
        return { ok: false, result: null, message: 'There is no saved record to put these answers on yet.' }
      }

      if (!validate()) return { ok: false, result: null, message: 'Some answers need fixing before this can be saved.' }

      if (Object.keys(payload).length === 0) return { ok: true, result: { saved: 0, ignored: [], invalid: {}, warnings: [] }, message: null }

      try {
        const result = await clientRef.current.saveValues(entity, target, payload)
        const refused: AnswerErrors = {}
        for (const [id, message] of Object.entries(result.invalid ?? {})) refused[Number(id)] = message

        const stored = Object.keys(payload)
          .map(Number)
          .filter((id) => !(id in refused) && !(result.ignored ?? []).includes(id))

        // What was saved is now what is stored: it becomes the new starting point, so the form is no longer "changed".
        setLoaded((previous) =>
          previous !== null && previous.key === requestKey
            ? { ...previous, fields: previous.fields.map((field) => (stored.includes(field.id) ? { ...field, value: payload[String(field.id)] ?? null } : field)) }
            : previous,
        )
        setEdits((previous) => {
          if (previous === null || previous.key !== requestKey) return previous
          const rest = { ...previous.value }
          for (const id of stored) delete rest[id]
          return { key: requestKey, value: rest }
        })
        setFailures({ key: requestKey, value: refused })

        const refusedCount = Object.keys(refused).length

        return {
          ok: refusedCount === 0,
          result,
          message: refusedCount === 0 ? null : refusedCount === 1 ? 'One answer could not be saved.' : `${refusedCount} answers could not be saved.`,
        }
      } catch (cause) {
        applyServerErrors(cause instanceof Error ? cause : null)
        return { ok: false, result: null, message: describePlatformError(cause, 'The answers could not be saved. Check your connection and try again.') }
      }
    },
    [entity, recordId, requestKey, validate, payload, applyServerErrors],
  )

  return { fields, values, setValue, setValues, errors, loading, error, canManage, payload, dirty, validate, applyServerErrors, save }
}
