import type { CommandCenterScope, DashboardView } from '@/services/competency/command-center'

/**
 * "MY DIRECT REPORTS" ON THE DASHBOARD - the words and the rules, with no screen in the way (DA4, 7 Dec 2026; owner decision: look only).
 *
 * A manager can switch the Dashboard from the whole organisation to their own direct reports. It is a VIEW: the server narrows the numbers it sends and grants nothing, so everything here
 * is about what to SAY and when to OFFER the switch, never about what a person may open. Every fact comes from the server's `scope` object (`view`, `my_reports_count`); an older server
 * sends neither, and then the switch is simply not offered and the page reads exactly as it did.
 *
 * Copy: sentence case, no exclamation marks, singular and plural agreeing.
 */

export const VIEW_OPTIONS: { value: DashboardView; label: string }[] = [
  { value: 'organisation', label: 'Whole organisation' },
  { value: 'my_reports', label: 'My direct reports' },
]

/** The query the request carries for a view: nothing for the whole organisation (the request is then byte-for-byte the one this screen always sent), `scope=my_reports` for the team. */
export function viewParams(view?: DashboardView | null): { scope?: 'my_reports' } {
  return view === 'my_reports' ? { scope: 'my_reports' } : {}
}

/** How many active direct reports the signed-in person has, as the server counted them. An absent, negative or non-numeric value (an older server) is 0. */
export function myReportsCount(scope: CommandCenterScope | null | undefined): number {
  const n = Number(scope?.my_reports_count)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

/** The people the figures on screen are about, as the server says it. An older server never says, and answers for the whole organisation. */
export function shownView(scope: CommandCenterScope | null | undefined): DashboardView {
  return scope?.view === 'my_reports' ? 'my_reports' : 'organisation'
}

/**
 * Is the switch offered? Only to someone who has direct reports. One exception, so that nobody is stranded: while the answer on screen IS the team's, the switch stays, because the
 * last report may have left since the page opened and the person still needs the way back to the whole organisation.
 */
export function showViewToggle(scope: CommandCenterScope | null | undefined): boolean {
  return myReportsCount(scope) > 0 || shownView(scope) === 'my_reports'
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/**
 * The one line under the switch while the team is shown. With nothing else narrowing it, it is the owner's sentence: "Showing your 4 direct reports." When a Center or another filter
 * leaves some of them out it says how many are in view ("Showing 2 of your 4 direct reports.") so the number never claims more than the figures cover.
 */
export function teamSentence(scope: CommandCenterScope | null | undefined): string | null {
  if (shownView(scope) !== 'my_reports') return null

  const all = myReportsCount(scope)
  const inView = typeof scope?.people_in_scope === 'number' ? scope.people_in_scope : all
  const lead = inView < all
    ? `Showing ${inView.toLocaleString()} of your ${all.toLocaleString()} direct reports.`
    : `Showing your ${all.toLocaleString()} direct ${plural(all, 'report', 'reports')}.`

  return `${lead} This narrows the view; it does not change what you may open.`
}

/** What the page says when nobody is in view: the old wording for the whole organisation, and plain words for a team with nobody in it. */
export function emptyViewCopy(scope: CommandCenterScope | null | undefined): { title: string; description: string } {
  if (shownView(scope) === 'my_reports') {
    return myReportsCount(scope) === 0
      ? {
          title: 'You have no direct reports',
          description: 'Nobody has you as their reporting manager in the Directory. Switch to the whole organisation to see everyone.',
        }
      : {
          title: 'None of your direct reports are in this view',
          description: 'The center or filters you chose match none of them. Choose "All" to widen it.',
        }
  }

  return {
    title: 'No active people in this view',
    description: scope?.filter_applied
      ? 'Nobody is assigned to this center, or the other filters leave nobody. Choose "All" to widen it.'
      : 'There are no active employees to assess for the current filters.',
  }
}
