/**
 * ROW WINDOWING: ABOVE 200 ROWS ONLY THE ROWS ON SCREEN ARE IN THE PAGE (pure; no DOM).
 *
 * web-design-guidelines asks for virtual lists above 50 items; the contract's largest real project has 74 tasks, so below 200 rows every row is drawn (simpler, and a screen reader meets
 * the whole tree). Above it, the rows in view plus some overscan are drawn, with `aria-rowcount` on the grid and `aria-rowindex` on every row (APG treegrid: both are required when not
 * every row is in the page). A row that must stay mounted whatever the scroll (the one that holds focus, the one a popover is anchored to) is `pinned`.
 */

export const WINDOW_THRESHOLD = 200
export const OVERSCAN_ROWS = 10

export interface WindowInput {
  rowCount: number
  rowHeight: number
  /** `scrollTop` of the scroll container, which holds the sticky header as well as the rows. */
  scrollTop: number
  /** `clientHeight` of the scroll container. */
  viewportHeight: number
  headerHeight: number
  /** Rows that stay in the page wherever the scroll is. */
  pinned?: readonly number[]
  threshold?: number
  overscan?: number
}

export interface RowWindow {
  /** The indices of the rows to draw, ascending, each once. */
  indices: number[]
  /** Fewer rows than the whole list are drawn. */
  windowed: boolean
}

/** The first and last row index that overlap the scroll viewport (inclusive), before overscan. The rows start `headerHeight` down the content, under the sticky header. */
export function visibleSpan(input: WindowInput): { first: number; last: number } {
  const { rowCount, rowHeight } = input
  const top = Math.max(0, input.scrollTop)
  const bottom = Math.max(0, top + input.viewportHeight - input.headerHeight)
  const first = Math.min(rowCount - 1, Math.floor(top / rowHeight))
  const last = Math.min(rowCount - 1, Math.max(first, Math.ceil(bottom / rowHeight) - 1))
  return { first: Math.max(0, first), last }
}

export function rowWindow(input: WindowInput): RowWindow {
  const { rowCount } = input
  const threshold = input.threshold ?? WINDOW_THRESHOLD
  if (rowCount <= threshold) return { indices: Array.from({ length: Math.max(0, rowCount) }, (_, index) => index), windowed: false }

  const overscan = input.overscan ?? OVERSCAN_ROWS
  const { first, last } = visibleSpan(input)
  const from = Math.max(0, first - overscan)
  const to = Math.min(rowCount - 1, last + overscan)
  const wanted = new Set<number>()
  for (let index = from; index <= to; index += 1) wanted.add(index)
  for (const index of input.pinned ?? []) if (Number.isInteger(index) && index >= 0 && index < rowCount) wanted.add(index)
  return { indices: [...wanted].sort((a, b) => a - b), windowed: true }
}

/** The `scrollTop` that brings row `index` fully into view with the least movement (a row hidden under the sticky header counts as out of view). */
export function scrollTopForRow(input: { index: number; rowHeight: number; scrollTop: number; viewportHeight: number; headerHeight: number }): number {
  const { index, rowHeight, headerHeight, viewportHeight } = input
  const rowTop = index * rowHeight
  const rowBottom = rowTop + rowHeight
  const visibleHeight = Math.max(rowHeight, viewportHeight - headerHeight)
  if (rowTop < input.scrollTop) return rowTop
  if (rowBottom > input.scrollTop + visibleHeight) return rowBottom - visibleHeight
  return input.scrollTop
}
