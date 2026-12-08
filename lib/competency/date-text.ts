/**
 * A calendar date as "12 Oct 2026", with no locale and no time zone (so it reads the same on every machine and in every test).
 * Shared by the course-certificate wording (QF15) and the employee card (QF9).
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-10-12 06:42:06" or "2026-10-12T06:42:06Z" -> "12 Oct 2026"; null when it is not a date. */
export function dateText(value: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''))
  if (!m) return null
  const month = Number(m[2])
  if (month < 1 || month > 12) return null
  return `${Number(m[3])} ${MONTHS[month - 1]} ${m[1]}`
}
