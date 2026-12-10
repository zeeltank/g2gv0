import { COMPETENCY_FRAMEWORK_ACCESS_LINK, COMPETENCY_LIBRARY_ACCESS_LINK } from '@/lib/gtg-navigation'
import type { ApprovalRequest } from '@/services/competency'

/**
 * Where the button on an approval-queue row goes (FO10, 5 Dec 2026; audit point #12).
 *
 * It used to push `/module/m2/<screen>/<screen>` - a path that is not in the menu, so "Open record" opened nothing. A screen's real route is built from menu-row ids that differ between
 * deployments, so the only safe way is the screen's ACCESS LINK resolved through the sidebar (`useSidebarNavigation().resolveAccessLink`), exactly as the Command Center does.
 *
 * `resolveAccessLink` answers '/dashboard' when the person's profile cannot see the screen. A button that lands on the home page looks broken, so then there is no button at all.
 *
 * The Competency Library opens the competency named by `competency_id` (read in source, 10 Dec 2026: cm-competency-library.tsx reads it with useCompetencyFocus and opens that competency's panel
 * once through useOpenCompetencyFromAddress, which also works for a competency that is waiting for approval: `GET /competency-library/competency/{id}` does not filter on the approval status).
 * The name rides along in `competency`, the same two parameters the other screens already send, and a reviewer reaches the record from a PENDING card as well as from a decided one.
 */
export interface RecordDestination {
  accessLink: string
  /** Appended to the resolved path. */
  query: string
  label: string
}

type QueueRow = Pick<ApprovalRequest, 'source' | 'subject_type' | 'subject_id' | 'subject_name'>

export function recordDestination(item: QueueRow): RecordDestination | null {
  if (item.source === 'mapping-review' || item.subject_type === 'role-mapping') {
    // The role-mapping reviews are actioned on the Framework screen's Workflow & Review tab.
    return { accessLink: COMPETENCY_FRAMEWORK_ACCESS_LINK, query: '?tab=workflow', label: 'Review in Role Mapping' }
  }

  if (item.subject_type === 'framework') {
    return { accessLink: COMPETENCY_FRAMEWORK_ACCESS_LINK, query: '?tab=framework', label: 'Open in Frameworks' }
  }

  if (item.subject_type === 'competency') {
    const params = new URLSearchParams({ competency_id: String(item.subject_id) })
    if (item.subject_name) params.set('competency', item.subject_name)
    return { accessLink: COMPETENCY_LIBRARY_ACCESS_LINK, query: `?${params.toString()}`, label: 'Open in Competency Library' }
  }

  return null
}

/** The path this person can open, or null when their profile cannot see that screen (or there is nowhere to go). */
export function recordHref(destination: RecordDestination | null, resolveAccessLink: (accessLink: string) => string): string | null {
  if (!destination) return null

  const resolved = resolveAccessLink(destination.accessLink)
  if (!resolved || resolved === '/dashboard') return null

  return `${resolved}${destination.query}`
}
