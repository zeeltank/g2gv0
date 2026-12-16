/**
 * THE STATUS ENCODING OF THE GANTT (CONTRACT D8, research C Part 1.2, dataviz).
 *
 * One neutral bar series. A task's state is told by a SHAPE (an icon), an OUTLINE and a WORD, and by a hue only where the hue repeats what the shape and the word already say:
 *
 *   completed    a check in a circle, a lighter bar                  the word "completed"
 *   in progress  a half-filled circle, an accent outline             "in progress"
 *   pending      a dashed circle, the neutral bar                    "pending"
 *   on hold      a pause in a circle, a dashed outline               "on hold"
 *   late         an alert in a circle, a red outline, "Late 3d" in the bar
 *
 * Green and amber are not used for state at all: on the light theme they measure 2.30:1 and 2.14:1 against a white row, below the 3:1 that WCAG 1.4.11 asks of a graphic that is needed to
 * understand the content. Red is the one status hue (4.53:1 on white), and it never stands alone: the icon, the outline and the word say "late" too (WCAG 1.4.1).
 *
 * Pure: no DOM, no React. The icons are drawn by `status-icon.tsx`.
 */

export type StatusKind = 'completed' | 'in-progress' | 'pending' | 'on-hold'

/** The server spells a status in capitals with a hyphen or a space (`IN-PROGRESS`, `ON HOLD`); anything it does not know is pending, the quietest reading. */
export function statusKind(status: string | null | undefined): StatusKind {
  const normal = typeof status === 'string' ? status.trim().toUpperCase().replace(/[-_]+/g, ' ') : ''
  if (normal === 'COMPLETED') return 'completed'
  if (normal === 'IN PROGRESS') return 'in-progress'
  if (normal === 'ON HOLD') return 'on-hold'
  return 'pending'
}

/** The word a screen reader and the legend use. Lower case: it sits inside a sentence. */
export const STATUS_WORDS: Readonly<Record<StatusKind, string>> = {
  completed: 'completed',
  'in-progress': 'in progress',
  pending: 'pending',
  'on-hold': 'on hold',
}

/** The same words as a person reads them on a button or a legend, with the server's own spelling as the value of a filter. */
export const STATUS_FILTER_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'IN-PROGRESS', label: 'In progress' },
  { value: 'ON HOLD', label: 'On hold' },
  { value: 'COMPLETED', label: 'Completed' },
]

/** The status of a ticket row: its own word, lower case and without the server's capitals or hyphens (`OPEN` is `open`, `IN-PROGRESS` is `in progress`). */
export function ticketStatusWord(status: string | null | undefined): string {
  const text = typeof status === 'string' ? status.trim().toLowerCase().replace(/[-_]+/g, ' ') : ''
  return text === '' ? 'open' : text
}
