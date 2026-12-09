/**
 * OLD BOOKMARKS OF MOVED MENU ROWS (S5, the database-driven LMS sidebar).
 *
 * The sidebar is whatever `tblmenumaster_g2g` says, and the LMS restructure moves leaves under new parents (Sessions & Calendar left "Training & Records"
 * for "Learn"). A row's `access_link` never changes, so every address built from it keeps working. The other kind of address is the numeric one,
 * `/module/{module id}/{menu id}/{row id}`, which older builds produced and people bookmarked: it names the leaf by id and the parent by whatever it was
 * THEN. After a move the parent in the address is wrong and nothing in the router knew what to do with a numeric address at all, so the shell fell back to
 * the first module.
 *
 * The rule here: the LAST number is the row, ids are unique across the whole table, so the row is found by id wherever the tree now holds it, and the
 * parent and module numbers are ignored (accept any parent id). The caller then redirects to the row's own access link.
 *
 * Only an address made of numbers is a legacy address. `/module/lms/training-and-records/sessions-and-calendar` is an access link and goes through the
 * normal lookup untouched. Pure: it reads the rights-filtered tree the sidebar already holds, so a row the caller cannot see resolves to nothing and the
 * redirect never leaks a screen the profile has no right to.
 */

import type { ActiveNav, NavModule, NavNode } from '@/lib/gtg-navigation'

/** The ids named in a numeric address: `/module/4`, `/module/4/75`, `/module/4/75/82`. Null for anything else, including every access-link address. */
export function legacyModuleIds(pathname: string): string[] | null {
  const path = pathname.split(/[?#]/)[0]
  const match = /^\/module\/(\d+)(?:\/(\d+))?(?:\/(\d+))?\/?$/.exec(path)
  if (!match) return null

  return match.slice(1).filter((id): id is string => typeof id === 'string')
}

export interface LegacyResolution {
  /** What the sidebar highlights and the content map resolves, built the way `useSidebarNavigation` builds it. */
  active: ActiveNav
  /** Where the address belongs now: the row's own access link. */
  accessLink: string
}

/**
 * The leaf an old numeric address points at, or null when the address is not a numeric one, names a row the caller's tree does not hold, or names a row that
 * is not a screen.
 *
 * Only a LEAF resolves (a row with an access link and nothing under it), and only from an address that names a row after the module (`/module/4/75/82`, or
 * `/module/4/82`). A module-only address (`/module/4`) and a group row (`/module/4/74`) are left to the shell exactly as before: they never opened a screen of their
 * own, and sending them somewhere new would be a change nobody asked for. The LAST number is the row.
 */
export function resolveLegacyModulePath(pathname: string, modules: readonly NavModule[]): LegacyResolution | null {
  const ids = legacyModuleIds(pathname)
  if (!ids || ids.length < 2) return null

  const targetId = ids[ids.length - 1]

  for (const root of modules) {
    if (root.id === targetId) return null

    const found = findWithParent(root.children, targetId, null)
    if (found) {
      if (!found.node.accessLink || found.node.children.length > 0) return null

      // The same keys `useSidebarNavigation` records: a level-2 row is its own menu, anything deeper takes its direct parent.
      return {
        active: { moduleId: root.id, menuId: found.parent ? found.parent.id : found.node.id, submenuId: found.node.id },
        accessLink: found.node.accessLink,
      }
    }
  }

  return null
}

function findWithParent(nodes: readonly NavNode[], id: string, parent: NavNode | null): { node: NavNode; parent: NavNode | null } | null {
  for (const node of nodes) {
    if (node.id === id) return { node, parent }

    const inside = findWithParent(node.children, id, node)
    if (inside) return inside
  }

  return null
}
