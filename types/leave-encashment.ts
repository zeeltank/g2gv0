/**
 * Leave encashment: the shapes the server sends and takes, exactly as the back-end contract writes them (docs/platform-services/master-setup/briefs/track-5-encashment.md).
 *
 * Base address `/api/leave/encashments`, the same token, context and permission model as `/api/leave/requests`. Days are counted in half days: `2.5` is two and a half days.
 *
 * The three settings of a leave type's rules (`encash`, `encash_keep_days`, `encash_max_days`) are added to `LeaveTypeRules` below instead of in `types/master-setup.ts`, which
 * belongs to the Master setup screens. They are optional because the server leaves all three out unless days can be cashed in.
 */

declare module '@/types/master-setup' {
  interface LeaveTypeRules {
    /** True only when days of this (paid) leave type can be cashed in. Absent otherwise. */
    encash?: boolean
    /** Days a person must keep: cashing in can never take the balance below this. */
    encash_keep_days?: number
    /** Most days a person can cash in at a time; null is no limit. */
    encash_max_days?: number | null
  }
}

/** The three keys of a leave type's rules that belong to cashing in days. */
export type EncashRuleKey = 'encash' | 'encash_keep_days' | 'encash_max_days'

export type EncashmentStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

/** One leave type a person can cash in days of, with the numbers the money line needs. */
export interface EncashmentLeaveType {
  leave_type_id: number | string
  leave_type: string
  /** Days the person has left today. */
  balance: number
  keep_days: number
  max_days: number | null
  /** Days that can be cashed in now, in half days; 0 when none can. */
  can_cash_in_now: number
  /** What one day is worth: basic pay for the payroll month divided by that month's days. */
  per_day: number
  /** The month the money lands in, as the server spells it ("Dec"), and its calendar year. */
  payroll_month: string
  payroll_year: number
  /** What cashing in the most would add to pay. */
  estimate_for_max?: number | null
}

export interface EncashmentOptions {
  /** False when the organisation has not turned the leave policy on. */
  engine_on: boolean
  leave_types: EncashmentLeaveType[]
  payroll: { month: string; year: number; locked: boolean } | null
  /** Why the list is empty, in words ("No leave can be cashed in yet."), or null. */
  reason: string | null
}

export interface EncashmentRow {
  id: number
  user_id: number | string
  employee_name: string
  employee_no: string | null
  department: string | null
  leave_type_id: number | string
  leave_type: string
  days: number
  status: EncashmentStatus
  reason: string | null
  created_at: string | null
  decided_by_name: string | null
  decided_at: string | null
  decision_note: string | null
  payroll_month: string | null
  payroll_year: number | null
  /** Whole units of money, set once approved. */
  amount: number | null
}

/** What a person sends to cash in days. */
export interface EncashmentRequestInput {
  leave_type_id: number | string
  days: number
  reason?: string
}
