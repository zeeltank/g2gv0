/**
 * Field settings: how a stored answer reads to a person. Pure, so a list column, a read-only form and a download can all say the same thing.
 */

import { splitPickMany } from './validate'
import type { AnswerField } from './types'

/** What a person sees where an answer is hidden from them. */
export const HIDDEN_WORD = 'Hidden'

/** What a person sees where nothing has been answered. */
export const NOT_SET_WORD = 'Not set'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `2026-04-01` to `1 Apr 2026`. Anything that is not a date-only text is returned as it is. */
export function formatDay(stored: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(stored)
  if (!match) return stored
  const month = MONTHS[Number(match[2]) - 1]
  return month ? `${Number(match[3])} ${month} ${match[1]}` : stored
}

/** The text of a stored answer, or null when there is none. A choice reads as its label; a choice that no longer exists reads as what was stored. */
export function formatAnswer(field: Pick<AnswerField, 'type'> & { options: ReadonlyArray<{ value: string; label: string }> }, stored: string | null | undefined): string | null {
  if (stored === null || stored === undefined || stored.trim() === '') return null

  const labelOf = (value: string) => field.options.find((option) => option.value === value)?.label ?? value

  switch (field.type) {
    case 'yesno':
      return stored === 'yes' ? 'Yes' : stored === 'no' ? 'No' : stored
    case 'dropdown':
    case 'checkbox':
      return labelOf(stored)
    case 'pickmany':
      return splitPickMany(stored).map(labelOf).join(', ') || null
    case 'date':
      return formatDay(stored)
    default:
      return stored
  }
}
