/**
 * Field settings: how many custom fields a table shows as columns at a given screen width.
 *
 * A list screen keeps its own columns whole and adds the organisation's own questions only as far as they fit: measured on the Employee Directory, three extra columns fit
 * at 1440 only by squeezing "No center" and "Job Role" onto two lines each, and at 1024 they pushed Status and Action off the card. A column that does not fit is not lost: the
 * same answers are in the filters, in the download and on the record. The widths are the browser window's, not the card's, because the sidebar and the page margins are a
 * constant share of it.
 */

/** From this window width (px) up, this many custom columns, widest first. */
export const CUSTOM_COLUMNS_AT: ReadonlyArray<readonly [number, number]> = [
  [1600, 3],
  [1280, 2],
  [1100, 1],
]

export function customColumnsThatFit(viewportWidth: number): number {
  for (const [from, count] of CUSTOM_COLUMNS_AT) {
    if (viewportWidth >= from) return count
  }

  return 0
}
