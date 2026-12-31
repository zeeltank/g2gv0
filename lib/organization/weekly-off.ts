/**
 * The Employee Directory and each person's weekly off, as plain functions.
 *
 * Every row of `GET /api/employees-management` carries two members that come from the one working-days service payroll uses, so the directory and payroll cannot disagree about a person's week:
 *   - `weekly_off`: the days the person does not work each week, as three-letter names in week order (["Sat","Sun"]); null when the server cannot say.
 *   - `weekly_off_is_default`: true when the person has no schedule, so Sunday is counted as their weekly off by default, the way payroll counts it.
 * Both are absent on an older server, and then a row reads as a person the server could not say it for.
 *
 * Nothing here calls the network or draws anything, so every word can be pinned in a test. The days are shown exactly as the server named them; nothing is worked out here.
 */

/** The heading of the column. */
export const WEEKLY_OFF_HEADER = 'Weekly off'

/** Said for a person the server could not say it for (null, nothing, or something that is not a list of days). */
export const WEEKLY_OFF_UNKNOWN = '—'

/** Said for a person who has a schedule and no day off in it: the server sent a list with no day in it. */
export const WEEKLY_OFF_NONE = 'None'

/** The small word beside a day that is counted by default, and what it means (the tooltip of the cell and of the line in the grid). */
export const WEEKLY_OFF_DEFAULT_WORD = 'default'
export const WEEKLY_OFF_DEFAULT_TITLE = 'No schedule is set for this person, so Sunday is counted, the way payroll counts it.'

/** What a row of the directory says about the week. Both members are absent on a server that does not send them yet. */
export interface WeeklyOffRow {
  weekly_off?: string[] | null
  weekly_off_is_default?: boolean | null
}

/**
 * The days the server named, in its order and as it wrote them (trimmed; a blank or a thing that is not text is not a day). Null when it sent no list at all, which is not the same as a list
 * with no day in it: the first is "not known", the second is "no weekly off".
 */
export function weeklyOffDays(row: WeeklyOffRow): string[] | null {
  const sent: unknown = row.weekly_off

  if (!Array.isArray(sent)) return null

  return sent.filter((day): day is string => typeof day === 'string').map((day) => day.trim()).filter((day) => day !== '')
}

export interface WeeklyOffView {
  /** "Sat, Sun"; "None" for a person with no weekly off; "—" when the server could not say. */
  text: string
  /** The person has no schedule and Sunday is counted for them by default: the screen says so beside the days. Never true when there is no day to say it about. */
  isDefault: boolean
  /** What the default means, for the tooltip. Null for everybody else. */
  title: string | null
}

export function weeklyOffView(row: WeeklyOffRow): WeeklyOffView {
  const days = weeklyOffDays(row)

  if (days === null) return { text: WEEKLY_OFF_UNKNOWN, isDefault: false, title: null }
  if (days.length === 0) return { text: WEEKLY_OFF_NONE, isDefault: false, title: null }

  const isDefault = row.weekly_off_is_default === true

  return { text: days.join(', '), isDefault, title: isDefault ? WEEKLY_OFF_DEFAULT_TITLE : null }
}

/** The one muted line of a person's card in the grid view: "Weekly off: Sat, Sun", with "(default)" after a day that is counted by default. */
export function weeklyOffLine(row: WeeklyOffRow): string {
  const view = weeklyOffView(row)

  return `${WEEKLY_OFF_HEADER}: ${view.text}${view.isDefault ? ` (${WEEKLY_OFF_DEFAULT_WORD})` : ''}`
}
