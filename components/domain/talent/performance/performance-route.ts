/**
 * Which tab of the Performance screen a menu address opens.
 *
 * Performance Reviews & Appraisals (menu 49) and Compensation (menu 50) are two
 * sidebar rows that mount the SAME screen. The Compensation row used to land on
 * Reviews, because the screen never looked at the address it was opened from.
 * It does now: this is the one place that maps an address to a tab.
 */

export type PerformanceRouteTab = 'reviews' | 'compensation'

const COMPENSATION_SEGMENT = 'compensation'
const REVIEWS_SEGMENT = 'performance-reviews-and-appraisals'

/** The tab an address asks for, or null when it names neither row (e.g. the screen is embedded). */
export function tabForPathname(pathname: string | null | undefined): PerformanceRouteTab | null {
  if (!pathname) return null
  const last = pathname.split('?')[0].split('#')[0].replace(/\/+$/, '').split('/').pop()?.toLowerCase()
  if (last === COMPENSATION_SEGMENT) return 'compensation'
  if (last === REVIEWS_SEGMENT) return 'reviews'
  return null
}
