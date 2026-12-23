/**
 * Master setup: what the "What this does" panel and the year strip draw, worked out from the server's preview. Pure.
 *
 * The server does all the arithmetic (`POST .../preview`); nothing here recomputes a balance. This only picks the leave type the person is looking at, lays the 12 months out,
 * and sets "now" next to "new".
 */

import type { PreviewLeaveType, PreviewResult, StripPoint } from '@/types/master-setup'

/** The preview of one leave type, by the id the tabs use. */
export function leaveTypeOf(preview: PreviewResult | null | undefined, id: string | null): PreviewLeaveType | null {
  if (!preview || id === null) return null

  return preview.person.leave_types.find((type) => String(type.id) === id) ?? null
}

export interface StripBar {
  month: string
  balance: number
  /** The month the preview's day is in. */
  today: boolean
  /** The month a grant arrives in. */
  grant: boolean
}

export interface StripModel {
  bars: StripBar[]
  /** The tallest thing drawn, so the bars share one scale. Never below 1. */
  max: number
  /** Days already used this year, drawn above today's bar as the part of the allowance that is gone. */
  used: number
  grantDays: number | null
  grantDate: string | null
  /** The next grant arrives after the last month shown (the start of the next leave year): the strip marks it at its right edge. */
  grantAfter: boolean
  /** Days that move into the next year, and days that are lost at its end. */
  carry: number
  expire: number
  balanceNow: number
  entitlement: number
}

export function stripModel(type: PreviewLeaveType, asOf: string): StripModel {
  const grantMonth = type.next_grant ? type.next_grant.date.slice(0, 7) : null
  const todayMonth = asOf.slice(0, 7)
  const bars: StripBar[] = type.series.map((point: StripPoint) => ({
    month: point.month,
    balance: point.balance,
    today: point.month === todayMonth,
    grant: grantMonth !== null && point.month === grantMonth,
  }))

  const lastMonth = type.series.length > 0 ? type.series[type.series.length - 1].month : null
  const grantAfter = grantMonth !== null && lastMonth !== null && grantMonth > lastMonth

  const tallest = Math.max(1, type.entitlement_to_date, type.balance + type.used, type.year_end.carry_days, ...bars.map((bar) => bar.balance))

  return {
    bars,
    max: tallest,
    used: type.used,
    grantDays: type.next_grant ? type.next_grant.days : null,
    grantDate: type.next_grant ? type.next_grant.date : null,
    grantAfter,
    carry: type.year_end.carry_days,
    expire: type.year_end.expire_days,
    balanceNow: type.balance,
    entitlement: type.entitlement_to_date,
  }
}

export interface BalanceChange {
  now: number | null
  next: number
  /** True when a rule was in force and the new balance is not the same. */
  changed: boolean
}

/** "Now 12, New 21": the balance today under the rule in force next to the balance under the rule being written. */
export function balanceChange(now: PreviewResult | null | undefined, next: PreviewResult | null | undefined, id: string | null): BalanceChange | null {
  const after = leaveTypeOf(next, id)
  if (!after) return null

  const before = leaveTypeOf(now, id)

  return { now: before ? before.balance : null, next: after.balance, changed: before !== null && before.balance !== after.balance }
}

/** The strip of a list row, which has only the months and their balances. */
export function stripFromPoints(points: readonly StripPoint[]): StripModel {
  const bars: StripBar[] = points.map((point) => ({ month: point.month, balance: point.balance, today: false, grant: false }))

  return {
    bars,
    max: Math.max(1, ...bars.map((bar) => bar.balance)),
    used: 0,
    grantDays: null,
    grantDate: null,
    grantAfter: false,
    carry: 0,
    expire: 0,
    balanceNow: 0,
    entitlement: 0,
  }
}
