import { dateText } from './date-text'

/**
 * WHAT THE EMPLOYEE PROFILE CARD SHOWS ABOUT A PERSON (QF9, 5 Dec 2026; owner point 21; decision DEC10 = "the Directory is the master").
 *
 * The card printed "N/A" for anything missing, "Full Time" for everyone and the manager from an OLD field that disagrees with the Directory for 4 of the 9 people with a manager
 * on tenant 6. The server now sends `employee.facts` - each fact a value or null - and this file words it: a value, or "Not recorded", plus one sentence under the card saying
 * what is missing and where it is added (HR / admin: in the Employee Directory; everyone else: ask HR).
 *
 * It also copes with an OLDER server that sends only the legacy strings (`emp_id`, `joined`, ... with "N/A" for missing): those are read back as "not recorded", so the new
 * screen never prints an "N/A".
 *
 * Pure, so each case is tested without mounting the card.
 */
export const NOT_RECORDED = 'Not recorded'

export interface CardFacts {
  employee_no: string | null
  joined_date: string | null
  joined_source: 'directory' | 'onboarding' | null
  tenure: string | null
  experience: string | null
  reports_to: string | null
  reports_to_id: number | null
  location: string | null
  location_source: 'center' | 'city' | null
}

/** The part of the profile payload the card reads. Every field is optional because the payload may come from an older server. */
export interface CardEmployee {
  facts?: CardFacts | null
  emp_id?: string | null
  joined?: string | null
  reports_to?: string | null
  experience?: string | null
  location?: string | null
}

export interface CardView {
  /** Each is the value to print, or null when nothing is recorded (the screen prints NOT_RECORDED, muted). */
  employeeId: string | null
  joined: string | null
  reportsTo: string | null
  experience: string | null
  location: string | null
  /** Labels of what is not recorded, in the order the card shows them. */
  missing: string[]
  /** The sentence under the card, or null when everything is recorded. */
  hint: string | null
  /** True when the hint should link to the Employee Directory (the viewer can edit it). */
  hintLinksToDirectory: boolean
}

const legacy = (value: string | null | undefined): string | null => {
  const text = String(value ?? '').trim()
  return text === '' || text.toUpperCase() === 'N/A' ? null : text
}

export function cardView(employee: CardEmployee, opts: { canEditDirectory: boolean }): CardView {
  const f = employee.facts

  const employeeId = f ? f.employee_no : legacy(employee.emp_id)
  const reportsTo = f ? f.reports_to : legacy(employee.reports_to)
  const experience = f ? f.experience : legacy(employee.experience)
  const location = f ? f.location : legacy(employee.location)

  let joined: string | null
  if (f) {
    const date = dateText(f.joined_date)
    joined = date ? (f.tenure ? `${date} · ${f.tenure}` : date) : null
  } else {
    joined = legacy(employee.joined)
  }

  const checks: Array<[string, string | null]> = [
    ['Employee ID', employeeId],
    ['Joined date', joined],
    ['Reports to', reportsTo],
    ['Experience', experience],
    ['Location', location],
  ]
  const missing = checks.filter(([, value]) => value === null).map(([label]) => label)

  const hint = missing.length === 0
    ? null
    : `${NOT_RECORDED}: ${missing.join(', ')}. ${opts.canEditDirectory ? 'Add them in the Employee Directory.' : 'Ask HR to add them.'}`

  return { employeeId, joined, reportsTo, experience, location, missing, hint, hintLinksToDirectory: missing.length > 0 && opts.canEditDirectory }
}
