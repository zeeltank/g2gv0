import {
  ENTERPRISE_BRAIN_KNOWLEDGE_GRAPH_ACCESS_LINK,
  GUIDED_SETUP_ACCESS_LINK,
  READINESS_GATES_ACCESS_LINK,
  SHIFT_MASTER_ACCESS_LINK,
  type NavNode,
} from '@/lib/gtg-navigation'

/**
 * Screens that are no longer drawn in the sidebar or offered by "Find a screen", by their `access_link` (never by id: dev and live disagree on ids).
 *
 *   Organisation > Guided Setup
 *   Organisation > Organization Setup > Shift Master   (shifts are now managed from HRIT: Manage Employee Attendance > Shifts; its address redirects there)
 *   Organisation > Readiness Gates
 *   Organisation > Knowledge Graph - Enterprise Brain
 *
 * THIS IS A CODE-ONLY HIDE, ON PURPOSE. The four menu rows stay in the database with `status 1`: a Role & Permissions save deletes the rights of every row that is not
 * status 1 (see lib/crm/people-sidebar.test.ts, which records the same rule for the Contacts rows), and the Shift Master row anchors the rights of /api/shifts. Nothing here
 * touches a right: the screens still open by address for whoever already holds them, and `resolveAccessLink` / `parseRoutePath` still read the FULL tree.
 */
export const SIDEBAR_HIDDEN_SCREEN_LINKS: ReadonlySet<string> = new Set([
  GUIDED_SETUP_ACCESS_LINK,
  SHIFT_MASTER_ACCESS_LINK,
  READINESS_GATES_ACCESS_LINK,
  ENTERPRISE_BRAIN_KNOWLEDGE_GRAPH_ACCESS_LINK,
])

/**
 * The tree without the hidden screens, at any depth.
 *
 *  - A hidden row is dropped only when it is a LEAF, so nothing else can disappear with it (the same rule as the Contacts fold).
 *  - A group that is left with nothing in it, and has no screen of its own, is dropped too, so no empty heading is drawn.
 *  - Nothing is changed in place, and when there is nothing to hide the SAME objects come back (cheap for `useMemo`).
 *
 * Generic in the node type, so a list of modules (`NavModule`) comes back as a list of modules.
 */
export function withoutHiddenScreens<T extends NavNode>(nodes: T[], hidden: ReadonlySet<string> = SIDEBAR_HIDDEN_SCREEN_LINKS): T[] {
  let changed = false
  const out: T[] = []

  for (const node of nodes) {
    if (node.children.length === 0) {
      if (node.accessLink && hidden.has(node.accessLink)) {
        changed = true
        continue
      }
      out.push(node)
      continue
    }

    const children = withoutHiddenScreens(node.children, hidden)
    if (children === node.children) {
      out.push(node)
      continue
    }

    changed = true
    if (children.length === 0 && !node.accessLink) continue
    out.push({ ...node, children })
  }

  return changed ? out : nodes
}
