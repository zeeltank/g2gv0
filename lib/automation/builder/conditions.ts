/**
 * One condition of the "Only if" part (and of a step's own "only run this step if"): a fact, a way to compare it, and what to compare it with.
 *
 * The form holds every value as TEXT, the way a box holds it, and types it only when the request is made (a number from a number fact, yes or no from a yes/no fact, a list
 * from "is one of"). The server's own sentences are the source of what is wrong with a value ("Enter the value to compare with."); this file only decides what control to draw
 * and what to send.
 *
 * Pure, no React. Tested in conditions.test.ts.
 */
import type { ConditionDoc, ConditionOperator } from '@/lib/platform/automations'
import type { Fact } from './facts'
import { operatorsFor, takesList, takesNoValue, type FactType } from './labels'

/** The most conditions the server accepts in one list (DefinitionValidator::conditionList). */
export const MAX_CONDITIONS = 10

export interface ConditionDraft {
  /** A name for the row while it is on screen (a React key and an id). Never sent. */
  id: string
  field: string
  op: ConditionOperator | ''
  /** One value, for a comparison with one thing. */
  value: string
  /** Several values, for "is one of" and "is none of". */
  values: string[]
}

let sequence = 0

/** A name for a new row that no other row has had in this page's life. */
export function newRowId(prefix = 'c'): string {
  sequence += 1

  return `${prefix}${sequence}`
}

/** The control a value is typed into. */
export type ValueControl = 'none' | 'text' | 'number' | 'date' | 'yesno' | 'choice' | 'choices' | 'list'

export function valueControl(type: FactType, op: ConditionOperator | ''): ValueControl {
  if (op === '' || takesNoValue(op)) return 'none'
  if (type === 'bool') return 'yesno'
  if (type === 'enum') return takesList(op) ? 'choices' : 'choice'
  if (type === 'date') return 'date'
  if (type === 'number') return takesList(op) ? 'list' : 'number'

  return takesList(op) ? 'list' : 'text'
}

/** A comma-separated text as a list: "a, b ,, c" is ["a", "b", "c"]. */
export function splitList(text: string): string[] {
  return text.split(',').map((s) => s.trim()).filter((s) => s !== '')
}

export function blankCondition(fact: Fact | undefined): ConditionDraft {
  const type = fact?.type ?? 'string'
  const ops = operatorsFor(type)

  return { id: newRowId(), field: fact?.key ?? '', op: ops[0] ?? '', value: '', values: [] }
}

/** Another fact: the way to compare stays when it still makes sense for the new fact, and what was typed is cleared (it was about the old one). */
export function changeConditionField(row: ConditionDraft, fact: Fact | undefined): ConditionDraft {
  const ops = operatorsFor(fact?.type ?? 'string')
  const op = row.op !== '' && ops.includes(row.op) ? row.op : (ops[0] ?? '')

  return { ...row, field: fact?.key ?? '', op, value: '', values: [] }
}

/** Another way to compare: a single value and a list are carried across each other, and "is empty" needs none. */
export function changeConditionOp(row: ConditionDraft, op: ConditionOperator): ConditionDraft {
  if (takesNoValue(op)) return { ...row, op, value: '', values: [] }
  if (takesList(op) && !takesList(row.op)) return { ...row, op, values: row.value.trim() === '' ? [] : [row.value.trim()], value: '' }
  if (!takesList(op) && takesList(row.op)) return { ...row, op, value: row.values[0] ?? '', values: [] }

  return { ...row, op }
}

const numeric = (text: string): boolean => text.trim() !== '' && Number.isFinite(Number(text))

function typed(text: string, type: FactType): string | number | boolean {
  const t = text.trim()
  if (type === 'number' && numeric(t)) return Number(t)
  // Yes and no are answers; nothing chosen is NOT "no". Left empty it is sent empty, so the server asks for the value and the form says to choose yes or no.
  if (type === 'bool' && (t === 'true' || t === 'false')) return t === 'true'

  return t
}

/** What the server is sent for one condition. A value left empty is sent empty, so the server says "Enter the value to compare with." beside it. */
export function conditionToDoc(row: ConditionDraft, type: FactType): ConditionDoc {
  const op = row.op as ConditionOperator
  if (takesNoValue(row.op)) return { field: row.field, op }
  if (takesList(row.op)) return { field: row.field, op, value: row.values.map((v) => String(typed(v, type))) }

  return { field: row.field, op, value: typed(row.value, type) }
}

/** A stored condition as a row. A value that is a list becomes `values`; anything else becomes the text a box would hold. */
export function docToCondition(doc: Partial<ConditionDoc> | null | undefined): ConditionDraft {
  const d = doc ?? {}
  const op = typeof d.op === 'string' ? (d.op as ConditionOperator) : ''
  const raw = d.value
  const list = Array.isArray(raw) ? raw.map((v) => String(v)) : []
  const single = Array.isArray(raw) || raw === null || raw === undefined ? '' : String(raw)
  const field = typeof d.field === 'string' ? d.field : ''

  // "is one of" holds a list (a lone value is a list of one); every other way to compare holds one value (the first, if a list was stored).
  if (takesList(op)) return { id: newRowId(), field, op, value: '', values: list.length > 0 ? list : single !== '' ? [single] : [] }

  return { id: newRowId(), field, op, value: single !== '' ? single : (list[0] ?? ''), values: [] }
}

/** Ticks one choice of a list on or off, keeping the order the choices are offered in. */
export function toggleChoice(options: readonly string[], chosen: readonly string[], option: string): string[] {
  const has = chosen.includes(option)
  const next = new Set(has ? chosen.filter((c) => c !== option) : [...chosen, option])
  const ordered = options.filter((o) => next.has(o))
  // A value that is not one of the offered choices (an old definition) is kept, after the ones that are.
  const extra = [...next].filter((c) => !options.includes(c))

  return [...ordered, ...extra]
}
