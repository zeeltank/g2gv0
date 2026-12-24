/**
 * Leave encashment: what the server sent, read into the shapes the page uses. Pure.
 *
 * The server's numbers can arrive as text ("12.50", a decimal column) and a list can come as an array or as `{ data: [...] }`. Everything is read into numbers and plain
 * text here, once, so the page never draws "NaN" or "undefined", and a row it cannot make sense of is left out instead of half drawn.
 */

import type { EncashmentLeaveType, EncashmentOptions, EncashmentRow, EncashmentStatus } from '@/types/leave-encashment'

const STATUSES: readonly EncashmentStatus[] = ['pending', 'approved', 'rejected', 'cancelled']

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function number(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback
  const read = Number(value)

  return Number.isFinite(read) ? read : fallback
}

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const read = Number(value)

  return Number.isFinite(read) ? read : null
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : ''
}

function nullableText(value: unknown): string | null {
  const read = text(value)

  return read === '' ? null : read
}

function readLeaveType(raw: unknown): EncashmentLeaveType | null {
  const source = record(raw)
  const id = source.leave_type_id

  if ((typeof id !== 'number' && typeof id !== 'string') || String(id).trim() === '') return null

  return {
    leave_type_id: id,
    leave_type: text(source.leave_type),
    balance: number(source.balance),
    keep_days: number(source.keep_days),
    max_days: nullableNumber(source.max_days),
    can_cash_in_now: Math.max(0, number(source.can_cash_in_now)),
    per_day: Math.max(0, number(source.per_day)),
    payroll_month: text(source.payroll_month),
    payroll_year: number(source.payroll_year),
    estimate_for_max: nullableNumber(source.estimate_for_max),
  }
}

/** The answer of `GET /options`. Anything missing is "nothing can be cashed in". */
export function readOptions(body: unknown): EncashmentOptions {
  const data = record(record(body).data)
  const list = Array.isArray(data.leave_types) ? data.leave_types : []
  const payroll = record(data.payroll)

  return {
    engine_on: data.engine_on === true,
    leave_types: list.map(readLeaveType).filter((type): type is EncashmentLeaveType => type !== null),
    payroll: Object.keys(payroll).length === 0 ? null : { month: text(payroll.month), year: number(payroll.year), locked: payroll.locked === true },
    reason: nullableText(data.reason),
  }
}

function readRow(raw: unknown): EncashmentRow | null {
  const source = record(raw)
  const id = number(source.id, NaN)
  const status = text(source.status)

  if (!Number.isFinite(id) || !(STATUSES as readonly string[]).includes(status)) return null

  return {
    id,
    user_id: typeof source.user_id === 'number' || typeof source.user_id === 'string' ? source.user_id : '',
    employee_name: text(source.employee_name),
    employee_no: nullableText(source.employee_no),
    department: nullableText(source.department),
    leave_type_id: typeof source.leave_type_id === 'number' || typeof source.leave_type_id === 'string' ? source.leave_type_id : '',
    leave_type: text(source.leave_type),
    days: number(source.days),
    status: status as EncashmentStatus,
    reason: nullableText(source.reason),
    created_at: nullableText(source.created_at),
    decided_by_name: nullableText(source.decided_by_name),
    decided_at: nullableText(source.decided_at),
    decision_note: nullableText(source.decision_note),
    payroll_month: nullableText(source.payroll_month),
    payroll_year: nullableNumber(source.payroll_year),
    amount: nullableNumber(source.amount),
  }
}

/** The rows of `GET /`, newest first as the server sent them. */
export function readRows(body: unknown): EncashmentRow[] {
  const data = record(body).data
  const list = Array.isArray(data) ? data : Array.isArray(record(data).data) ? (record(data).data as unknown[]) : []

  return list.map(readRow).filter((row): row is EncashmentRow => row !== null)
}

/** The sentence an approval can come back with about the pay line (`data.note`), or null. */
export function readNote(body: unknown): string | null {
  return nullableText(record(record(body).data).note)
}

/** The sentence a server answer carries (`message`), or null. */
export function readMessage(body: unknown): string | null {
  return nullableText(record(body).message)
}
