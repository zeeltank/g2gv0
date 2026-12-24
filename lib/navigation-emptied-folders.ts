import type { NavNode } from '@/lib/gtg-navigation'

/**
 * Drops a menu row that used to be a folder and now has nothing under it.
 *
 * The Organisation sidebar was flattened (Organization Setup, User Management and Compliance and Discipline no longer hold their screens), but the three folder rows
 * stay in tblmenumaster_g2g because other code reads them as sub-modules (the process-builder scope catalogue). A row with no children is drawn as a page, so each of the
 * three would show as a dead entry. A row counts as an emptied folder when it has no children and another row of the same module has an access link that starts with
 * its own link plus a slash: its screens are still there, one level up. Matching is by access link, never by id or name, so it holds on any host and for any tenant.
 * A real page is never touched: no other row sits under its link.
 */
export function dropEmptiedFolders(nodes: NavNode[]): NavNode[] {
  const links: string[] = []
  const collect = (list: NavNode[]) => {
    for (const node of list) {
      if (node.accessLink) links.push(node.accessLink)
      collect(node.children)
    }
  }
  collect(nodes)

  const isEmptiedFolder = (node: NavNode) => {
    const link = node.accessLink
    if (!link || node.children.length > 0) return false
    const prefix = link.endsWith('/') ? link : `${link}/`
    return links.some((other) => other !== link && other.startsWith(prefix))
  }

  const prune = (list: NavNode[]): NavNode[] =>
    list
      .filter((node) => !isEmptiedFolder(node))
      .map((node) => (node.children.length > 0 ? { ...node, children: prune(node.children) } : node))

  return prune(nodes)
}
