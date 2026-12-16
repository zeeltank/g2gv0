'use client'

/**
 * Field settings: the hook a LIST screen uses to show custom fields as columns, to offer them as filters and to put them in a download.
 *
 *   const custom = useListFields({ entity: 'tbluser', recordIds: rows.map((row) => row.id), version, shown: 3 })
 *   …
 *   custom.shownColumns.map((field) => <th>{field.label}</th>)                 // a few as columns
 *   custom.filters.map((field) => <CustomFieldFilter field={field} … />)       // the ones this person may narrow the list by
 *   custom.textOf(row.id, field)                                                // what a cell says
 *   const read = await custom.answersFor(ids)                                   // every field, for a download
 *
 * ── WHAT A PERSON GETS ──────────────────────────────────────────────────────
 *
 * Only a person who may see the records of this kind in general is given anything (`can_view_all`): somebody who may see only their own record would be offered a
 * column that is empty for everybody else and a filter the server refuses. Everybody else gets empty lists, and the screen looks exactly as it did before there
 * were custom fields. The fields are the ones the server resolves for THIS person (their organisation's own, an offered one this organisation switched on,
 * never one their role may not see), in the order set in Field settings, and an answer hidden from them reads "Hidden".
 *
 * ── THE LIST MUST NEVER BREAK FOR THIS ──────────────────────────────────────
 *
 * Custom fields are an addition to a list, not a part of it: when they cannot be loaded the hook says why (`error`) and shows nothing, and the list carries on.
 *
 * ── ASK FOR WHAT IS ON SCREEN, AND FOR THE REST ONLY WHEN IT IS WANTED ──────
 *
 * An organisation may have forty fields on a record, and a table shows three of them. The answers of the people on screen are read in one call (500 people at a time,
 * the server's limit) for the `shown` fields only: for 500 people that is 1,500 answers and a millisecond or two on the server, where forty fields would be 20,000
 * answers and half a second. A download wants every field, so `answersFor` reads them when somebody clicks, for exactly the people being downloaded.
 *
 * `version` is for the screen to change whenever it read its list again: the same people with a changed answer would otherwise never be asked about. The answers
 * already loaded stay on screen until the new ones arrive, so a refresh does not blank the column.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { describePlatformError, fieldsClient, type FieldsClient } from './client'
import { formatAnswer, HIDDEN_WORD } from './display'
import type { ResolvedField } from './types'

/** The most record ids the server answers for in one call (`ValueStore::MAX_IDS`). */
export const IDS_PER_CALL = 500

export interface UseListFieldsOptions {
  /** The kind of record, as the catalogue names it (the Employee Directory's is `tbluser`). Nothing loads while it is empty. */
  entity: string | null | undefined
  /** The ids of the rows on screen. */
  recordIds: ReadonlyArray<number>
  /** How many fields the screen shows as columns: the answers of the first this many are read for the rows on screen. Absent: all of them. */
  shown?: number
  /** Change it whenever the screen read its list again. */
  version?: number
  /** False loads nothing. */
  enabled?: boolean
  client?: FieldsClient
}

/** What one cell says, or null when there is no answer. */
export type AnswerReader = (recordId: number | string, field: ResolvedField, form?: 'screen' | 'file') => string | null

export interface ListFields {
  /** Every field this person may see in a list, in order: a download carries all of them. */
  columns: ResolvedField[]
  /** The first `shown` of them: the columns of the table. */
  shownColumns: ResolvedField[]
  /** The fields this person may narrow the list by. */
  filters: ResolvedField[]
  /** Why custom fields could not be loaded, or null. */
  error: string | null
  /**
   * What one cell of the table says, or null when there is no answer. A choice reads as its label, a yes / no as Yes or No, and a hidden answer as "Hidden". `file` is
   * for a download: a date stays `2026-04-01`, which a spreadsheet can sort, where the screen says `1 Apr 2026`. Only the `shownColumns` of the people on screen are loaded.
   */
  textOf: AnswerReader
  /**
   * Reads the answers of EVERY field for these people (500 at a time) and resolves to a reader of them. For a download, when somebody asks for it. Rejects when the server
   * cannot be reached, so a file is never written with columns that are silently empty.
   */
  answersFor: (recordIds: ReadonlyArray<number>) => Promise<AnswerReader>
}

interface Definitions {
  entity: string
  columns: ResolvedField[]
  filters: ResolvedField[]
  error: string | null
}

/** Record id to field id to answer. */
type AnswerMap = Record<string, Record<string, string | null>>

interface Answers {
  entity: string
  values: AnswerMap
  error: string | null
}

const NONE: ResolvedField[] = []

function chunked(ids: readonly number[]): number[][] {
  const out: number[][] = []

  for (let at = 0; at < ids.length; at += IDS_PER_CALL) out.push(ids.slice(at, at + IDS_PER_CALL))

  return out
}

/** The answers of these people for these fields, a page of them per call, put together. */
async function fetchAnswers(client: FieldsClient, entity: string, ids: readonly number[], fields: readonly number[]): Promise<AnswerMap> {
  const parts = await Promise.all(chunked(ids).map((part) => client.getValues(entity, part, fields)))
  const values: AnswerMap = {}

  for (const part of parts) Object.assign(values, part.values)

  return values
}

/** A reader over some answers. */
function readerOf(values: AnswerMap | undefined): AnswerReader {
  return (recordId, field, form = 'screen') => {
    const stored = values?.[String(recordId)]?.[String(field.id)]

    if (stored === undefined || stored === null || stored.trim() === '') return null
    if (field.masked) return HIDDEN_WORD
    if (form === 'file' && field.type === 'date') return stored

    return formatAnswer(field, stored)
  }
}

export function useListFields({ entity, recordIds, shown, version = 0, enabled = true, client = fieldsClient }: UseListFieldsOptions): ListFields {
  const clientRef = useRef<FieldsClient>(client)
  useEffect(() => {
    clientRef.current = client
  })

  const [definitions, setDefinitions] = useState<Definitions | null>(null)
  const [answers, setAnswers] = useState<Answers | null>(null)

  const on = Boolean(enabled && entity)
  const kind = entity ?? ''

  useEffect(() => {
    if (!on) return

    let alive = true

    Promise.all([clientRef.current.resolveFields(kind, 'list'), clientRef.current.resolveFields(kind, 'filter')])
      .then(([list, filter]) => {
        if (!alive) return
        const all = list.can_view_all === true
        setDefinitions({ entity: kind, columns: all ? list.fields : NONE, filters: all ? filter.fields : NONE, error: null })
      })
      .catch((cause: unknown) => {
        if (alive) setDefinitions({ entity: kind, columns: NONE, filters: NONE, error: describePlatformError(cause) })
      })

    return () => {
      alive = false
    }
  }, [on, kind])

  const mine = definitions !== null && definitions.entity === kind ? definitions : null
  const columns = mine?.columns ?? NONE
  const shownColumns = shown === undefined || shown >= columns.length ? columns : columns.slice(0, Math.max(0, shown))
  // Strings, so the effect below depends on WHICH people and WHICH fields and not on the identity of arrays a caller builds on every render.
  const idsKey = recordIds.join(',')
  const fieldsKey = shownColumns.map((field) => field.id).join(',')
  const wantsAnswers = on && fieldsKey !== '' && idsKey !== ''

  useEffect(() => {
    if (!wantsAnswers) return

    let alive = true

    fetchAnswers(clientRef.current, kind, idsKey.split(',').map(Number), fieldsKey.split(',').map(Number))
      .then((values) => {
        if (alive) setAnswers({ entity: kind, values, error: null })
      })
      .catch((cause: unknown) => {
        if (alive) setAnswers((before) => ({ entity: kind, values: before?.entity === kind ? before.values : {}, error: describePlatformError(cause) }))
      })

    return () => {
      alive = false
    }
  }, [wantsAnswers, kind, idsKey, fieldsKey, version])

  const held = answers !== null && answers.entity === kind ? answers : null

  // The same function until the answers change, so a table that is built from it is rebuilt only when it has something new to say.
  const textOf = useCallback<AnswerReader>((recordId, field, form) => readerOf(held?.values)(recordId, field, form), [held])

  const answersFor = useCallback(
    async (ids: ReadonlyArray<number>): Promise<AnswerReader> => {
      if (columns.length === 0 || ids.length === 0) return readerOf(undefined)

      return readerOf(await fetchAnswers(clientRef.current, kind, ids, columns.map((field) => field.id)))
    },
    [kind, columns],
  )

  return { columns, shownColumns, filters: mine?.filters ?? NONE, error: mine?.error ?? held?.error ?? null, textOf, answersFor }
}
