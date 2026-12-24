/**
 * Master setup: the leave rules as a form edits them. Pure, so what hides, what resets and what counts as a change can be tested without a browser.
 *
 * ── WHAT THE FORM KEEPS AND WHAT IT SENDS ───────────────────────────────────
 *
 * The form keeps whatever the person typed (a carry-over limit stays in the box if they try "Expire" and change their mind), and `cleanPayload` is what is sent and compared:
 * a rule that does not apply is put back to its neutral value, so a change that only touched a hidden box is not a change.
 *
 * ── THE RULES THE SERVER ENFORCES, AS THE FORM'S OWN BEHAVIOUR ──────────────
 *
 *  - joining part-way through the year "by month" cannot go with days that arrive monthly;
 *  - "keep adding" needs a maximum; "carry over" needs a limit above zero; "allow below zero" needs a limit above zero (the server says so in a sentence when they are empty);
 *  - leave that is not paid has no "runs out" rule and cannot be cashed in; "cash in days" sends its three rules (switch, days to keep, most at a time) only while it is on.
 *
 * The numbers every rule starts from are the server's (`settings[].default`); the values below are only the neutral ones a missing setting falls back to.
 */

import type { EncashRuleKey } from '@/types/leave-encashment'
import type { AreaSetting, LeavePolicyPayload, LeaveTypeRules, PolicyPreset, ScopeRef } from '@/types/master-setup'

/** The organisation-wide rule. */
export const ORGANISATION_SCOPE: ScopeRef = { scope_type: 'organisation', scope_id: 0 }

export type RuleKey = keyof LeaveTypeRules

/** The rules that live under "More rules". */
export const MORE_RULE_KEYS = ['eligibility_after_months', 'min_days', 'max_days', 'notice_days', 'half_day', 'backdate_days'] as const satisfies readonly RuleKey[]

/**
 * The three rules of "Cash in days". They belong to a paid leave type and are sent only while days can be cashed in: switched off (or unpaid), all three are left out, so a change
 * that only touched a hidden box is not a change. `encash_max_days` empty is "no limit" and is sent as null.
 */
export const ENCASH_RULE_KEYS = ['encash', 'encash_keep_days', 'encash_max_days'] as const satisfies readonly EncashRuleKey[]

const NEUTRAL: LeaveTypeRules = {
  paid: true,
  arrives: 'yearly',
  amount: 0,
  joiner_proration: 'none',
  eligibility_after_months: 0,
  unused: 'expire',
  carry_cap: 0,
  max_balance: null,
  carry_expiry_months: null,
  runs_out: 'block',
  negative_limit: 0,
  min_days: null,
  max_days: null,
  notice_days: 0,
  half_day: false,
  backdate_days: 0,
  encash: false,
  encash_keep_days: 0,
  encash_max_days: null,
}

const RULE_KEYS = Object.keys(NEUTRAL) as RuleKey[]

/** Money-like numbers: days with at most two decimals. */
export function roundDays(value: number): number {
  return Math.round(value * 100) / 100
}

function readFlag(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  if (value === 1 || value === '1' || value === 'true') return true
  if (value === 0 || value === '0' || value === 'false') return false
  return fallback
}

function readNumber(value: unknown, fallback: number): number {
  if (value === null || value === undefined || value === '') return fallback
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function readNullable(value: unknown, fallback: number | null): number | null {
  if (value === undefined) return fallback
  if (value === null || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function readChoice<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

const ARRIVES = ['yearly', 'monthly'] as const
const PRORATION = ['none', 'by_month', 'by_day'] as const
const UNUSED = ['expire', 'carry_cap', 'keep_adding'] as const
const RUNS_OUT = ['block', 'unpaid_extra', 'allow_negative'] as const

/** One leave type's rules from anything the server or a preset sent: every rule present, an unknown choice replaced by the fallback, nothing invented. */
export function readRules(raw: unknown, fallback: LeaveTypeRules = NEUTRAL): LeaveTypeRules {
  const source = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}

  return {
    paid: readFlag(source.paid, fallback.paid),
    arrives: readChoice(source.arrives, ARRIVES, fallback.arrives),
    amount: readNumber(source.amount, fallback.amount),
    joiner_proration: readChoice(source.joiner_proration, PRORATION, fallback.joiner_proration),
    eligibility_after_months: readNumber(source.eligibility_after_months, fallback.eligibility_after_months),
    unused: readChoice(source.unused, UNUSED, fallback.unused),
    carry_cap: readNumber(source.carry_cap, fallback.carry_cap),
    max_balance: readNullable(source.max_balance, fallback.max_balance),
    carry_expiry_months: readNullable(source.carry_expiry_months, fallback.carry_expiry_months),
    runs_out: readChoice(source.runs_out, RUNS_OUT, fallback.runs_out),
    negative_limit: readNumber(source.negative_limit, fallback.negative_limit),
    min_days: readNullable(source.min_days, fallback.min_days),
    max_days: readNullable(source.max_days, fallback.max_days),
    notice_days: readNumber(source.notice_days, fallback.notice_days),
    half_day: readFlag(source.half_day, fallback.half_day),
    backdate_days: readNumber(source.backdate_days, fallback.backdate_days),
    encash: readFlag(source.encash, fallback.encash ?? false),
    encash_keep_days: readNumber(source.encash_keep_days, fallback.encash_keep_days ?? 0),
    encash_max_days: readNullable(source.encash_max_days, fallback.encash_max_days ?? null),
  }
}

/** What a rule is before anyone sets it: the server's defaults over the neutral values. */
export function defaultRules(settings: readonly AreaSetting[]): LeaveTypeRules {
  const defaults: Record<string, unknown> = {}
  for (const setting of settings) {
    if ((RULE_KEYS as string[]).includes(setting.key) && setting.default !== undefined) defaults[setting.key] = setting.default
  }

  return readRules(defaults, NEUTRAL)
}

/** An example's rules over the defaults. */
export function rulesFromPreset(preset: PolicyPreset, settings: readonly AreaSetting[]): LeaveTypeRules {
  return cleanRules(readRules(preset.rules, defaultRules(settings)))
}

/** A rule changed, with the one consequence that has to show at once: monthly days cannot be pro rata by month. */
export function withRule<K extends RuleKey>(rules: LeaveTypeRules, key: K, value: LeaveTypeRules[K]): LeaveTypeRules {
  const next: LeaveTypeRules = { ...rules, [key]: value }

  if (key === 'arrives' && value === 'monthly' && next.joiner_proration === 'by_month') next.joiner_proration = 'none'

  return next
}

/** Which rows of the form apply to these rules. */
export function applicable(rules: LeaveTypeRules) {
  return {
    /** "By month" is only valid when days arrive once a year. */
    proratedByMonth: rules.arrives === 'yearly',
    carryCap: rules.unused === 'carry_cap',
    maxBalance: rules.unused === 'keep_adding',
    carryExpiry: rules.unused !== 'expire',
    runsOut: rules.paid,
    negativeLimit: rules.paid && rules.runs_out === 'allow_negative',
    /** "Cash in days" is for paid leave only. */
    encashChoice: rules.paid,
    /** The keep and most boxes show while days can be cashed in. */
    encashDays: rules.paid && rules.encash === true,
  }
}

/** The rules as they are sent and compared: whatever does not apply is put back to neutral. */
export function cleanRules(rules: LeaveTypeRules): LeaveTypeRules {
  const out: LeaveTypeRules = { ...rules, amount: roundDays(rules.amount) }
  const show = applicable(out)

  if (!show.proratedByMonth && out.joiner_proration === 'by_month') out.joiner_proration = 'none'
  if (!show.carryCap) out.carry_cap = 0
  if (!show.maxBalance) out.max_balance = null
  if (!show.carryExpiry) out.carry_expiry_months = null
  if (!show.runsOut) out.runs_out = 'block'
  if (!show.negativeLimit) out.negative_limit = 0

  if (show.encashDays) {
    out.encash = true
    out.encash_keep_days = roundDays(out.encash_keep_days ?? 0)
    out.encash_max_days = out.encash_max_days === null || out.encash_max_days === undefined ? null : roundDays(out.encash_max_days)
  } else {
    delete out.encash
    delete out.encash_keep_days
    delete out.encash_max_days
  }

  return out
}

/** A whole policy as the form holds it, every leave type read through `readRules`. */
export function readLeavePayload(raw: unknown, defaults: LeaveTypeRules = NEUTRAL, fallbackMonth = 0): LeavePolicyPayload {
  const source = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const types = source.leave_types !== null && typeof source.leave_types === 'object' ? (source.leave_types as Record<string, unknown>) : {}
  const leave_types: Record<string, LeaveTypeRules> = {}

  for (const [id, rules] of Object.entries(types)) {
    // A leave type the server sent as an empty list or a flag is not a rule.
    if (rules !== null && typeof rules === 'object' && !Array.isArray(rules)) leave_types[id] = readRules(rules, defaults)
  }

  return { cycle_start_month: readNumber(source.cycle_start_month, fallbackMonth), leave_types }
}

/** What is sent to the server and compared with what was saved. */
export function cleanPayload(payload: LeavePolicyPayload): LeavePolicyPayload {
  const leave_types: Record<string, LeaveTypeRules> = {}
  for (const [id, rules] of Object.entries(payload.leave_types)) leave_types[id] = cleanRules(rules)

  return { cycle_start_month: payload.cycle_start_month, leave_types }
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${stable(inner)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/** True when two policies say the same thing once what does not apply is put aside. */
export function samePayload(a: LeavePolicyPayload, b: LeavePolicyPayload): boolean {
  return stable(cleanPayload(a)) === stable(cleanPayload(b))
}

/** The leave type ids that have rules, in the order the payload lists them. */
export function startedIds(payload: LeavePolicyPayload): string[] {
  return Object.keys(payload.leave_types)
}

/** A leave type's rules put in or taken out. */
export function withLeaveType(payload: LeavePolicyPayload, id: string, rules: LeaveTypeRules | null): LeavePolicyPayload {
  const leave_types = { ...payload.leave_types }
  if (rules === null) delete leave_types[id]
  else leave_types[id] = rules

  return { ...payload, leave_types }
}

/** The rules under "More rules" that are not what a fresh rule starts with. */
export function moreRulesSet(rules: LeaveTypeRules, defaults: LeaveTypeRules): RuleKey[] {
  return MORE_RULE_KEYS.filter((key) => rules[key] !== defaults[key])
}

/** Days one person gets in a year, so "124 people x 21 days a year" is the arithmetic of the rule. */
export function daysPerYear(rules: LeaveTypeRules): number {
  return roundDays(rules.arrives === 'monthly' ? rules.amount * 12 : rules.amount)
}

/** Reads a typed number: digits with at most two decimals. Anything else is not a number yet. */
export function parseDays(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed) && !/^\.\d{1,2}$/.test(trimmed)) return null

  return Number(trimmed)
}

/** True while what is typed could still become a number ("", "2", "2.", "2.5"). */
export function isDaysTyping(text: string): boolean {
  return /^\d*\.?\d{0,2}$/.test(text)
}

/**
 * The month a new policy's leave year starts in: the server's default when it lists one. April is the product's own financial year and is what leave has always used here, so it is
 * the last resort, not a list of anything.
 */
export function cycleMonthDefault(settings: readonly AreaSetting[]): number {
  const found = settings.find((setting) => setting.key === 'cycle_start_month')?.default
  const month = typeof found === 'number' || typeof found === 'string' ? Number(found) : NaN

  return Number.isInteger(month) && month >= 1 && month <= 12 ? month : 4
}

/** Unused days changed. Choosing a mode that needs a number starts it at the server's default, so the box is not empty when it appears. */
export function chooseUnused(rules: LeaveTypeRules, value: LeaveTypeRules['unused'], defaults: LeaveTypeRules): LeaveTypeRules {
  const next = withRule(rules, 'unused', value)

  if (value === 'carry_cap' && next.carry_cap <= 0 && defaults.carry_cap > 0) next.carry_cap = defaults.carry_cap
  if (value === 'keep_adding' && next.max_balance === null && defaults.max_balance !== null) next.max_balance = defaults.max_balance

  return next
}

/** "When days run out" changed, with the same courtesy for the limit below zero. */
export function chooseRunsOut(rules: LeaveTypeRules, value: LeaveTypeRules['runs_out'], defaults: LeaveTypeRules): LeaveTypeRules {
  const next = withRule(rules, 'runs_out', value)

  if (value === 'allow_negative' && next.negative_limit <= 0 && defaults.negative_limit > 0) next.negative_limit = defaults.negative_limit

  return next
}

/**
 * "Days can be cashed in" switched. Switching it on starts the two numbers from the server's defaults when the rule does not hold them (a rule started from an example is sent
 * without them), so the boxes are not empty or zero when they appear; numbers the person already typed are kept.
 */
export function chooseEncash(rules: LeaveTypeRules, on: boolean, defaults: LeaveTypeRules): LeaveTypeRules {
  if (!on) return { ...rules, encash: false }

  return {
    ...rules,
    encash: true,
    encash_keep_days: rules.encash_keep_days ?? defaults.encash_keep_days ?? 0,
    encash_max_days: rules.encash_max_days === undefined ? (defaults.encash_max_days ?? null) : rules.encash_max_days,
  }
}

/** The leave type id a server path such as `leave_types.12.amount` is about, or null. */
export function leaveTypeOfPath(path: string): string | null {
  const found = /^leave_types\.([^.]+)(\.|$)/.exec(path)

  return found ? found[1] : null
}
