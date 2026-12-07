/**
 * THE THREE FACTS THE EMPLOYEE PROFILE CARD READS FROM THE EMPLOYEE DIRECTORY (QF13, 5 Dec 2026; owner point 21; decision DEC10 = "the Directory is the master"):
 * Employee ID, joining date and experience. Their words and the one rule the Add Employee and Edit Employee forms check, kept in one place so the two forms cannot drift.
 *
 * EXPERIENCE is a plain number of years - "5", "12" or "2.5". That is the server's own rule (EmployeeDirectoryController::rules: `^\d{1,2}(\.\d)?$`) and the shape of all 106 stored
 * values on dev and live (tbluser.total_experience is varchar(10)). Candidate experience is free text elsewhere and is never parsed into this field.
 *
 * Pure, so each case is tested without mounting a form.
 */
const EXPERIENCE_PATTERN = /^\d{1,2}(\.\d)?$/

export const EXPERIENCE_MESSAGE = 'Experience is a number of years, like 5 or 2.5.'
export const EXPERIENCE_HELP = 'Optional. Years of work experience, like 5 or 2.5.'

/** Add Employee: the box arrives with the organisation's next number already in it. */
export const EMPLOYEE_NO_HELP_NEW = 'Suggested for you. Clear it and the next number is used automatically.'
/** Edit Employee: the server refuses a number somebody else already holds. */
export const EMPLOYEE_NO_HELP_EDIT = 'Shown on the profile and in exports. It must be different for every person.'

/** What goes to the server: exactly what it validates. */
export function normalizeExperience(value: string | null | undefined): string {
  return String(value ?? '').trim()
}

/** The message to show under the box, or null when the value is fine. An empty box is fine - experience is optional. */
export function experienceError(value: string | null | undefined): string | null {
  const text = normalizeExperience(value)
  if (text === '') return null
  return EXPERIENCE_PATTERN.test(text) ? null : EXPERIENCE_MESSAGE
}

/**
 * What an EDIT should send for experience, or undefined for "send nothing".
 *
 * The Edit form carries the whole record on every save. The record the sheet loads from the legacy edit route does NOT carry `total_experience` (106 people have one), so a box that is
 * empty only because nothing was loaded must never turn into "clear it" - that would silently erase the stored value on the next save. `loaded` is what the Directory's own single read
 * returned: undefined = never loaded, null = loaded and empty, text = loaded.
 *   never loaded + nothing typed -> undefined (leave the stored value alone)
 *   anything else                -> the typed text, trimmed ('' clears it, on purpose)
 */
export function experienceForSave(loaded: string | null | undefined, typed: string | null | undefined): string | undefined {
  const text = normalizeExperience(typed)
  if (loaded === undefined && text === '') return undefined
  return text
}

/** A gentle nudge under the joining-date box while it is empty; nothing once a date is there (a future date is fine: a hire who has not started yet). */
export function joinedDateHint(value: string | null | undefined): string | null {
  return String(value ?? '').trim() === ''
    ? 'Add it if you know it - the profile shows the time with the organisation from this date.'
    : null
}
