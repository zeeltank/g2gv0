/**
 * The words of the workflow builder: what each scope, frequency, operator, module and role is called on screen.
 *
 * Everything the server sends as a KEY (`subject_department_head`, `catch_up`, `hr_manager`, `Asia/Kolkata`) is turned into a phrase a person who has never seen this
 * screen reads at once. The keys never reach the screen; the phrases never reach the server. Pure, no React. Tested in labels.test.ts.
 */
import type { AutomationScopeType, ConditionOperator, RegistryParam } from '@/lib/platform/automations'

/** The order scopes are offered in: from the narrowest to the widest. */
export const SCOPE_ORDER: readonly AutomationScopeType[] = ['personal', 'team', 'department', 'role', 'tenant']

export const SCOPE_LABEL: Readonly<Record<AutomationScopeType, string>> = {
  personal: 'Just me',
  team: 'My team',
  department: 'One department',
  role: 'People with one role',
  tenant: 'The whole organisation',
}

/**
 * One sentence under the choice: what a workflow of this scope can REACH. It mirrors what TargetResolver and DefinitionValidator allow on the server, so the sentence is
 * the rule and not a guess: a personal workflow reaches the owner only; a team the owner and the people who report to them; a department its people and head; a role or
 * the whole organisation anyone, and only those two may change shared records.
 */
export const SCOPE_REACH: Readonly<Record<AutomationScopeType, string>> = {
  personal: 'It can remind you and give you tasks. It reaches only you.',
  team: 'It can reach you and the people who report to you.',
  department: 'It can reach the people in the department you choose, and its head.',
  role: 'It is about the people who hold the role you choose, and it can reach anyone in the organisation and change shared records.',
  tenant: 'It can reach anyone in the organisation and change shared records.',
}

/** Shorter, for a template card: "For a department". */
export const SCOPE_CARD: Readonly<Record<AutomationScopeType, string>> = {
  personal: 'Just you',
  team: 'Your team',
  department: 'One department',
  role: 'People with one role',
  tenant: 'The whole organisation',
}

/** "1 person", "2 people", "1,204 people". `many` defaults to the singular with an s. */
export function countOf(n: number, one: string, many: string = `${one}s`): string {
  return `${new Intl.NumberFormat('en').format(n)} ${n === 1 ? one : many}`
}

export function peopleCount(n: number): string {
  return countOf(n, 'person', 'people')
}

/** "a", "a and b", "a, b and c". */
export function joinWithAnd(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`

  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/** A key as words: `in_progress` is "In progress". Used for an enum option the server only sends as a key. */
export function humanize(key: string): string {
  const words = key.replace(/[_.-]+/g, ' ').trim()

  return words === '' ? '' : words.charAt(0).toUpperCase() + words.slice(1)
}

// ─── modules and roles ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const MODULE_LABEL: Readonly<Record<string, string>> = {
  platform: 'Everyday steps',
  lms: 'Learning',
  competency: 'Capability',
  hrms: 'People and HR',
  talent: 'Talent',
  task: 'Tasks',
  organization: 'Organisation',
  crm: 'Sales and marketing',
}

/** The name of a module's group in a list. An unknown module is its key in words, so a new module shows up before anyone has named it. */
export function moduleLabel(key: string): string {
  return MODULE_LABEL[key] ?? humanize(key)
}

const ROLE_LABEL: Readonly<Record<string, string>> = {
  employee: 'Employee',
  reporting_manager: 'Reporting manager',
  department_head: 'Department head',
  hr_executive: 'HR executive',
  hr_manager: 'HR manager',
  administrator: 'Administrator',
  executive: 'Executive',
  auditor: 'Auditor',
  recruiter: 'Recruiter',
}

/** A role key (the server's `RoleKey`) as the role is called. */
export function roleLabel(key: string): string {
  return ROLE_LABEL[key] ?? humanize(key)
}

// ─── conditions ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What kind of value a fact holds. The server's `FieldDef` types, plus `text` for an unknown one. */
export type FactType = 'string' | 'number' | 'date' | 'bool' | 'enum'

const BASE_WORDS: Readonly<Record<ConditionOperator, string>> = {
  '=': 'is',
  '!=': 'is not',
  '>': 'is more than',
  '>=': 'is at least',
  '<': 'is less than',
  '<=': 'is at most',
  in: 'is one of',
  not_in: 'is none of',
  contains: 'contains',
  is_empty: 'is empty',
  is_not_empty: 'is not empty',
}

/** The operators that make sense for a kind of fact, in the order they are offered. */
export function operatorsFor(type: FactType): readonly ConditionOperator[] {
  switch (type) {
    case 'number':
      return ['=', '!=', '>', '>=', '<', '<=', 'is_empty', 'is_not_empty']
    case 'date':
      return ['=', '!=', '>', '>=', '<', '<=', 'is_empty', 'is_not_empty']
    case 'bool':
      return ['=', '!=']
    case 'enum':
      return ['=', '!=', 'in', 'not_in', 'is_empty', 'is_not_empty']
    default:
      return ['=', '!=', 'contains', 'in', 'not_in', 'is_empty', 'is_not_empty']
  }
}

/** "is more than", and for a date "is after": the same operator reads differently for a date. */
export function operatorLabel(op: ConditionOperator, type: FactType = 'string'): string {
  if (type === 'date') {
    if (op === '>') return 'is after'
    if (op === '>=') return 'is on or after'
    if (op === '<') return 'is before'
    if (op === '<=') return 'is on or before'
  }

  return BASE_WORDS[op]
}

/** The operators that take no value. */
export function takesNoValue(op: string): boolean {
  return op === 'is_empty' || op === 'is_not_empty'
}

/** The operators whose value is a list. */
export function takesList(op: string): boolean {
  return op === 'in' || op === 'not_in'
}

// ─── time ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** 0 is "no time", 60 is "1 hour", 90 is "1 hour 30 minutes", 1440 is "1 day". */
export function minutesInWords(total: number): string {
  if (!Number.isFinite(total) || total <= 0) return 'no time'
  const days = Math.floor(total / 1440)
  const hours = Math.floor((total % 1440) / 60)
  const minutes = total % 60
  const parts: string[] = []
  if (days > 0) parts.push(countOf(days, 'day'))
  if (hours > 0) parts.push(countOf(hours, 'hour'))
  if (minutes > 0) parts.push(countOf(minutes, 'minute'))

  return parts.join(' ')
}

const ZONE_NAME: Readonly<Record<string, string>> = {
  'Asia/Kolkata': 'India',
  'Asia/Dubai': 'United Arab Emirates',
  'Asia/Singapore': 'Singapore',
  'Asia/Kathmandu': 'Nepal',
  'Asia/Karachi': 'Pakistan',
  'Asia/Dhaka': 'Bangladesh',
  'Asia/Colombo': 'Sri Lanka',
  'Europe/London': 'United Kingdom',
  'Europe/Berlin': 'Central Europe',
  'America/New_York': 'US Eastern',
  'America/Chicago': 'US Central',
  'America/Los_Angeles': 'US Pacific',
  'Australia/Sydney': 'Sydney',
  'Pacific/Auckland': 'New Zealand',
  UTC: 'Universal time, no daylight saving',
}

/**
 * A time zone as a person knows it, with the zone's own name beside it: "India (Asia/Kolkata)". A zone nobody named is shown by its own name. The one zone whose own name is
 * an abbreviation people do not read (`UTC`) is shown in words only: the abbreviation is jargon.
 */
export function zoneLabel(zone: string): string {
  const name = ZONE_NAME[zone]
  if (name === undefined) return zone
  if (zone === 'UTC') return name

  return name === zone ? zone : `${name} (${zone})`
}

/**
 * Today's date in a zone as `YYYY-MM-DD`: the default first date of a schedule. It is a date to start from, never a time the workflow will run (the server works those out).
 * Built from the parts, not from a locale's idea of a date, so it is the same in every browser.
 */
export function todayIn(zone: string, now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
    const date = `${part('year')}-${part('month')}-${part('day')}`

    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : now.toISOString().slice(0, 10)
  } catch {
    return now.toISOString().slice(0, 10)
  }
}

// ─── the hint under a detail ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** "From 0 to 365.", "At least 1.", "At most 20.": what a number may be. */
export function rangeHint(def: Pick<RegistryParam, 'min' | 'max'>): string | undefined {
  if (def.min !== null && def.max !== null) return `From ${def.min} to ${def.max}.`
  if (def.min !== null) return `At least ${def.min}.`
  if (def.max !== null) return `At most ${def.max}.`

  return undefined
}

/** The line under a number: what the server says about it, and then how far it may go. The range is said whether or not the server also wrote a sentence. */
export function paramHint(def: Pick<RegistryParam, 'help' | 'min' | 'max'>): string | undefined {
  const parts = [def.help.trim() === '' ? undefined : def.help.trim(), rangeHint(def)].filter((part): part is string => part !== undefined)

  return parts.length === 0 ? undefined : parts.join(' ')
}
