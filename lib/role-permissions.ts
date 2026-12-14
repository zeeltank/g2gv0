/**
 * Role & Permissions tree model.
 *
 * Turns the Modules -> Menus -> Submenus payload of ajax_groupwiserights_g2g
 * (tblmenumaster_g2g, a module with menus and screens beneath them to whatever
 * depth the table goes) into an editable tree, and back into the flat rows
 * tblgroupwise_rights_g2g stores.
 *
 * Every row of the payload has to come out in that flat list: a Save replaces
 * the role's rights with exactly what it sends, so a row the tree leaves out is
 * a row whose rights the Save deletes.
 *
 * The cascade rules encoded here mirror what the sidebar endpoint does when it
 * later reads these rows: a node whose parent has no can_view is dropped from
 * the menu entirely, so granting a right on a child has to grant view on its
 * ancestors, and revoking view on a parent has to clear the branch below it.
 * Without that, the screen would happily save rights that produce an empty
 * sidebar.
 */

import type {
  MenuRightFlags,
  MenuRightPayload,
  MenuRightsModuleNode,
  MenuRightsSubmenuNode,
  RoleProfile,
} from '@/services/navigation/menu-rights'

export type ActionKey = 'view' | 'add' | 'edit' | 'delete' | 'dashboard' | 'mobile'

export const ACTION_KEYS: ActionKey[] = ['view', 'add', 'edit', 'delete', 'dashboard', 'mobile']

/** Actions that make no sense without view, and so are cleared when view goes. */
const VIEW_DEPENDENT: ActionKey[] = ['add', 'edit', 'delete']

export type PermissionActions = Record<ActionKey, boolean>

export interface PermissionNode {
  /** tblmenumaster_g2g.id, as a string for React keys. */
  id: string
  label: string
  /** 1 = module, 2 = menu, 3 and deeper = a screen beneath a menu (or beneath another screen). */
  level: number
  /** MDI class from tblmenumaster_g2g.icon; many rows have none. */
  icon: string | null
  accessLink: string | null
  actions: PermissionActions
  children: PermissionNode[]
}

function toActions(flags: MenuRightFlags): PermissionActions {
  return {
    view: flags.can_view === 1,
    add: flags.can_add === 1,
    edit: flags.can_edit === 1,
    delete: flags.can_delete === 1,
    dashboard: flags.dashboard_right === 1,
    mobile: flags.is_mobile === 1,
  }
}

function toNode(node: MenuRightsSubmenuNode, level: number, children: PermissionNode[]): PermissionNode {
  return {
    id: String(node.id),
    label: node.label,
    level,
    icon: node.icon || null,
    accessLink: node.access_link,
    actions: toActions(node),
    children,
  }
}

/** The rows beneath a row, and the rows beneath those, to whatever depth the server sends them. */
function toBranch(rows: MenuRightsSubmenuNode[] | undefined, level: number): PermissionNode[] {
  return (rows ?? []).map((row) => toNode(row, level, toBranch(row.submenus, level + 1)))
}

export function toPermissionTree(modules: MenuRightsModuleNode[]): PermissionNode[] {
  return modules.map((module) => toNode(module, 1, toBranch(module.menus, 2)))
}

export function flattenTree(nodes: PermissionNode[]): PermissionNode[] {
  return nodes.flatMap((node) => [node, ...flattenTree(node.children)])
}

function toFlags(node: PermissionNode): MenuRightFlags {
  return {
    can_view: node.actions.view ? 1 : 0,
    can_add: node.actions.add ? 1 : 0,
    can_edit: node.actions.edit ? 1 : 0,
    can_delete: node.actions.delete ? 1 : 0,
    dashboard_right: node.actions.dashboard ? 1 : 0,
    is_mobile: node.actions.mobile ? 1 : 0,
  }
}

/** Every node of the tree as a tblgroupwise_rights_g2g row; the API drops the all-zero ones. */
export function toRightsPayload(nodes: PermissionNode[]): MenuRightPayload[] {
  return flattenTree(nodes).map((node) => ({ menu_id: Number(node.id), ...toFlags(node) }))
}

/**
 * The server's answer with every row's rights replaced by the ones in `tree`, matched on id.
 *
 * A save is told to the cache with this before the refetch that confirms it comes back, so the
 * matrix keeps showing what was just saved instead of flashing back to the rights it had before.
 * Anything the tree does not know (labels, icons, order) is kept from `original`.
 */
export function withFlagsFrom(original: MenuRightsModuleNode[], tree: PermissionNode[]): MenuRightsModuleNode[] {
  const byId = new Map(flattenTree(tree).map((node) => [Number(node.id), node]))
  const restamp = <Row extends MenuRightsSubmenuNode>(row: Row): Row => {
    const source = byId.get(row.id)
    const stamped = source ? { ...row, ...toFlags(source) } : row
    return row.submenus ? { ...stamped, submenus: row.submenus.map(restamp) } : stamped
  }

  return original.map((module) => ({ ...restamp(module), menus: (module.menus ?? []).map(restamp) }))
}

function cloneTree(nodes: PermissionNode[]): PermissionNode[] {
  return nodes.map((node) => ({
    ...node,
    actions: { ...node.actions },
    children: cloneTree(node.children),
  }))
}

/** The chain from a module down to `nodeId`, root first. Empty if not found. */
function findPath(nodes: PermissionNode[], nodeId: string): PermissionNode[] {
  for (const node of nodes) {
    if (node.id === nodeId) return [node]
    const childPath = findPath(node.children, nodeId)
    if (childPath.length) return [node, ...childPath]
  }
  return []
}

function setBranch(node: PermissionNode, action: ActionKey, value: boolean) {
  node.actions[action] = value
  if (!value && action === 'view') {
    VIEW_DEPENDENT.forEach((dependent) => {
      node.actions[dependent] = false
    })
  }
  node.children.forEach((child) => setBranch(child, action, value))
}

function clearBranch(node: PermissionNode) {
  node.children.forEach((child) => {
    ACTION_KEYS.forEach((action) => {
      child.actions[action] = false
    })
    clearBranch(child)
  })
}

/**
 * Applies one action to one node, then repairs the branch: ancestors gain view
 * so the node stays reachable, and losing view clears everything underneath.
 */
export function applyAction(nodes: PermissionNode[], nodeId: string, action: ActionKey, value: boolean): PermissionNode[] {
  const next = cloneTree(nodes)
  const path = findPath(next, nodeId)
  if (!path.length) return next

  const target = path[path.length - 1]
  target.actions[action] = value

  if (value) {
    // Anything granted implies view, on this node and on every ancestor.
    target.actions.view = true
    path.slice(0, -1).forEach((ancestor) => {
      ancestor.actions.view = true
    })
  } else if (action === 'view') {
    VIEW_DEPENDENT.forEach((dependent) => {
      target.actions[dependent] = false
    })
    clearBranch(target)
  }

  return next
}

/** "Select all" / "Deselect all" for a single row, cascading down its subtree. */
export function applyNodeAll(nodes: PermissionNode[], nodeId: string, value: boolean): PermissionNode[] {
  const next = cloneTree(nodes)
  const path = findPath(next, nodeId)
  if (!path.length) return next

  const target = path[path.length - 1]
  ACTION_KEYS.forEach((action) => {
    target.actions[action] = value
  })

  if (value) {
    path.slice(0, -1).forEach((ancestor) => {
      ancestor.actions.view = true
    })
  } else {
    clearBranch(target)
  }

  return next
}

/** Column header checkbox: one action across an entire module subtree. */
export function applyModuleColumn(nodes: PermissionNode[], moduleId: string, action: ActionKey, value: boolean): PermissionNode[] {
  const next = cloneTree(nodes)
  const moduleNode = next.find((node) => node.id === moduleId)
  if (!moduleNode) return next

  setBranch(moduleNode, action, value)
  if (value && action !== 'view') {
    setBranch(moduleNode, 'view', true)
  }

  return next
}

export function isNodeFullySelected(node: PermissionNode): boolean {
  return ACTION_KEYS.every((action) => node.actions[action])
}

/** Header checkbox state for a column: every row in the module has the action. */
export function isColumnChecked(module: PermissionNode, action: ActionKey): boolean {
  return flattenTree([module]).every((node) => node.actions[action])
}

/** Screens under a module - every row beneath it, at any depth, not the module itself. */
export function countScreens(module: PermissionNode): number {
  return flattenTree(module.children).length
}

export function countGrantedScreens(module: PermissionNode): number {
  return flattenTree(module.children).filter((node) => node.actions.view).length
}

/* ══════════════════════════════════════════════════════════════════════════
   What the screen says about a whole role
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * "N of M screens granted" for the role as a whole: every menu row counts, modules included, and a
 * row is granted when it has View. That is how the server counts `granted_screens` in the roles
 * list, so the two agree for a role with no unsaved edits. (A module's own header counts only the
 * screens under it, as it always has.)
 */
export function summarizeGrants(modules: PermissionNode[]): { granted: number; total: number } {
  const rows = flattenTree(modules)
  return { granted: rows.filter((node) => node.actions.view).length, total: rows.length }
}

/**
 * True when no row of the tree has View, so whoever holds the role will see an empty menu. An empty
 * tree (not loaded, or no menus) is not "granting nothing": callers check the tree has rows first.
 */
export function grantsNothing(modules: PermissionNode[]): boolean {
  return flattenTree(modules).every((node) => !node.actions.view)
}

export function peopleLabel(count: number): string {
  return `${count} ${count === 1 ? 'person' : 'people'}`
}

/** Statuses that mean the server has answered for good: asking again gets the same reply (the app-wide query policy already stops retrying on them). */
const FINAL_STATUSES = [401, 403, 404, 422]

/**
 * What to tell somebody when the list of roles could not be loaded, and whether a Retry button could help.
 *
 * A 403 is the likely one - their role has no View on this screen, or lost it while the page was open - and it gets one fixed, plain sentence and no
 * Retry. The other final answers (401, 404, 422) show the server's own sentence and no Retry either. Anything else (a 500, a dropped connection) can
 * pass, so it gets a Retry; it shows the server's sentence when the server gave one, and not a browser's "Failed to fetch".
 */
export function describeRolesFailure(status: number | null, serverMessage?: string | null): { message: string; canRetry: boolean } {
  if (status === 403) {
    return { message: 'You do not have access to Role and Permissions. Ask an administrator to give your role View on this screen.', canRetry: false }
  }
  const message = (status !== null && serverMessage?.trim()) || 'Could not load roles'
  return { message, canRetry: status === null || !FINAL_STATUSES.includes(status) }
}

/** The line shown after a save: "Saved", plus how many rows the server had to give View because an action on them needs it. */
export function saveNoticeText(normalized: number | undefined): string {
  const rows = Number(normalized ?? 0)
  if (!(rows > 0)) return 'Saved'
  return `Saved. ${rows} ${rows === 1 ? 'row was' : 'rows were'} given View because an action needs it.`
}

/** The reason a role cannot be deleted right now, in the server's own words, or null when it can. */
export function deleteBlockedReason(role: Pick<RoleProfile, 'protected' | 'member_count'>): string | null {
  if (role.protected) return 'This is a built-in role and cannot be deleted.'
  if (role.member_count > 0) {
    const holders = role.member_count === 1 ? '1 person still holds' : `${role.member_count} people still hold`
    return `${holders} this role. Move them to another role first.`
  }
  return null
}

/* ══════════════════════════════════════════════════════════════════════════
   Searching the matrix
   ══════════════════════════════════════════════════════════════════════════ */

/** Case-insensitive, whitespace-insensitive form of a label or a query, for comparing the two. */
export function foldSearch(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * The tree reduced to what matches `query` on its labels.
 *
 * A row stays when its own label matches or when something under it does (so a match is never
 * shown without the module and menu it sits in). A row that matches keeps everything beneath it:
 * searching for "Attendance" shows the Attendance module and all its screens, which is what
 * somebody who typed that wants to tick, not a lone module row with its children hidden.
 *
 * An empty query returns `nodes` itself. A pruned branch is a copy; a branch that is kept whole is
 * the original object, so the caller can match rows back to the full tree by id.
 */
export function filterTree(nodes: PermissionNode[], query: string): PermissionNode[] {
  const needle = foldSearch(query)
  if (!needle) return nodes

  const prune = (node: PermissionNode): PermissionNode | null => {
    if (foldSearch(node.label).includes(needle)) return node
    const kept = node.children.map(prune).filter((child): child is PermissionNode => child !== null)
    return kept.length ? { ...node, children: kept } : null
  }

  return nodes.map(prune).filter((node): node is PermissionNode => node !== null)
}

/** Screens (every row beneath a module) across several modules, which is what "N screens match" counts. */
export function countScreenRows(modules: PermissionNode[]): number {
  return modules.reduce((total, module) => total + countScreens(module), 0)
}

/* ══════════════════════════════════════════════════════════════════════════
   Role names
   ══════════════════════════════════════════════════════════════════════════ */

/** What the server accepts (tbluserprofilemaster.name is validated max:100, description max:191). */
export const ROLE_NAME_MAX = 100
export const ROLE_DESCRIPTION_MAX = 191

/** A role name the way the server stores it: trimmed, with every run of whitespace collapsed to one space. */
export function normalizeRoleName(name: string): string {
  return name.replace(/\s+/g, ' ').trim()
}

export function normalizeRoleDescription(description: string): string {
  return description.trim()
}
