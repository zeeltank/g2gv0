'use client'

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { sidebarService } from '@/services/navigation/sidebar'
import type { SidebarMenuNode, SidebarMenuResponse } from '@/services/navigation/sidebar'
import {
  getRouteByAccessLink,
  type NavNode,
  type NavModule,
  type ActiveNav,
} from '@/lib/gtg-navigation'
import { collapseSignalsNav } from '@/lib/signals-nav'
import { withoutHiddenScreens } from '@/lib/sidebar-hidden-screens'
import { resolveLegacyModulePath } from '@/lib/legacy-module-route'

type FlatNode = {
  id: number
  parentId: number | null
  label: string
  icon: string | null
  accessLink: string | null
  sortOrder: number
}

/**
 * Flattens whatever nesting shape the API sends (children under `menus`,
 * `submenus`, or `children`, at any depth) into a single list, resolving
 * each row's parent purely from tblmenumaster_g2g's own `parent_id` column
 * when the row carries one — falling back to wherever it was structurally
 * nested only if it doesn't. This means a row that's nested in the wrong
 * place in the raw response (as Task Management's Administration children
 * currently are — see content-map-m6.ts) still ends up under its real
 * parent, without any menu id/name ever being hardcoded here. Top-level
 * `data[]` entries are always modules, regardless of any parent_id they
 * might carry.
 */
function flattenMenuNodes(rawNodes: SidebarMenuNode[] | undefined, structuralParentId: number | null, isRoot: boolean, out: FlatNode[]) {
  for (const raw of rawNodes ?? []) {
    const parentId = isRoot ? null : raw.parent_id ?? structuralParentId
    out.push({
      id: raw.id,
      parentId,
      label: raw.label,
      icon: raw.icon,
      accessLink: raw.access_link,
      sortOrder: raw.sort_order ?? 0,
    })
    flattenMenuNodes(raw.children ?? raw.submenus ?? raw.menus, raw.id, false, out)
  }
}

function buildChildren(flat: FlatNode[], parentId: number | null): NavNode[] {
  return flat
    .filter((node) => node.parentId === parentId)
    /*
     * Id breaks a sort_order tie, so the menu never reorders itself between
     * loads. Talent had three pairs sharing a number (3, 4 and 8 each used
     * twice), and with a plain numeric comparator those positions were decided
     * by whatever order MySQL happened to return - stable in practice,
     * guaranteed by nothing. The migration removed today's ties; this makes a
     * future one harmless instead of intermittent.
     */
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    .map((node) => ({
      id: String(node.id),
      label: node.label,
      icon: node.icon,
      accessLink: node.accessLink,
      children: buildChildren(flat, node.id),
    }))
}

/** Builds the full Modules -> Menus -> Submenus -> ... tree from tblmenumaster_g2g id/parent_id relationships, to any depth. */
function buildModuleTree(rawModules: SidebarMenuNode[]): NavModule[] {
  const flat: FlatNode[] = []
  flattenMenuNodes(rawModules, null, true, flat)
  // A MODULE WITH NO SUBMENUS IS STANDALONE. The sidebar uses `standalone` to
  // decide between "navigate straight there" and "expand a list", so a module
  // built from the database without it renders a chevron for children it does
  // not have — which is what Main Dashboard did once it became a real
  // tblmenumaster_g2g row instead of a frontend constant.
  //
  // Derived from the children rather than hardcoded for Home, so any module a
  // tenant creates without submenus behaves correctly too.
  return buildChildren(flat, null).map((node) => ({
    ...node,
    short: node.label,
    standalone: node.children.length === 0,
  }))
}

/**
 * Top-level modules kept out of the rendered sidebar list, by their stable
 * `access_link` rather than a numeric id — dev and live have been observed to
 * disagree on a row's id for the same menu_name/access_link (see the hide
 * migrations' own matching style), so an id would silently target the wrong
 * row on one host.
 *
 * This does NOT hide the screens themselves or touch any right: it only
 * drops the entry from `sidebarModules` (what `<GtgSidebar>` renders).
 * `modules` (full, unfiltered) is still what `resolveAccessLink` searches, so
 * a deep link into one of these modules — e.g. "Agent Management" in the AI
 * & Intelligence launcher, which resolves `/module/agentic-ai/agentic-library`
 * — keeps working for whoever already has rights to it. Someone with no
 * rights to the module still can't reach it either way; nothing about
 * can_view enforcement changes.
 */
const SIDEBAR_HIDDEN_ACCESS_LINKS = new Set<string>(['/module/agentic-ai'])

export interface SidebarNavigationResult {
  /** Full tree, rights-filtered but otherwise complete — what resolution (resolveAccessLink, getRoutePath) reads. */
  modules: NavModule[]
  /** `modules` minus `SIDEBAR_HIDDEN_ACCESS_LINKS` — what `<GtgSidebar>` should render. */
  sidebarModules: NavModule[]
  loading: boolean
  /**
   * The menu was READ successfully - an empty menu counts. False while it loads and when the request failed, so "the role has no screens" can be told
   * apart from "the menu did not come" (`modules` is empty in both).
   */
  loaded: boolean
  error: string | null
  /** null when nothing is mapped — the caller must decline to navigate, not guess. */
  getRoutePath: (active: ActiveNav) => string | null
  parseRoutePath: (pathname: string) => ActiveNav | null
  /**
   * The Signals screens (their routes) this user's menu contained before they were folded into the single Signals entry; null when the menu has no
   * Signals group. The Signals header shows a tab for each.
   */
  signalsTabs: string[] | null
  /** Resolves a known tblmenumaster_g2g access_link against the caller's live, rights-filtered tree; falls back to '/dashboard' if the profile can't see it. */
  resolveAccessLink: (accessLink: string) => string
}

/**
 * Clears any cached sidebar navigation data from sessionStorage.
 * Used whenever permissions or enabled modules are updated.
 */
export function clearSidebarCache() {
  if (typeof window !== 'undefined') {
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const k = window.sessionStorage.key(i)
      if (k && k.startsWith('gtg-sidebar-cache-v3')) {
        window.sessionStorage.removeItem(k)
      }
    }
  }
}

/**
 * A menu worth keeping for the tab: one with something in it.
 *
 * An EMPTY menu is what a role with no screens gets, and the shell then tells the person to ask an administrator. Kept in the tab it would be served as fresh for
 * five minutes, and again after every reload (the cache below counts its age from the page load), so the person would go on being told that after the administrator has
 * given the role its screens. An empty menu is cheap to ask for again, so it is never written to the tab and never read back from it.
 */
function hasMenu(response: SidebarMenuResponse | null | undefined): response is SidebarMenuResponse {
  return !!response && Array.isArray(response.data) && response.data.length > 0
}

/**
 * Loads Modules -> Menus -> Submenus from tblmenumaster_g2g (via
 * ajax_sidebar_menu_g2g), already filtered server-side to the caller's
 * profile rights. Cached by react-query so every consumer (GtgAppShell,
 * GtgPageShell) shares a single fetch.
 */
export function useSidebarNavigation(): SidebarNavigationResult {
  const { user } = useAuth()
  const context = getLaravelContext(user)
  const ready = isLaravelContextReady(context)

  const cacheKey = context.subInstituteId && context.profileId
    ? `gtg-sidebar-cache-v3:${context.subInstituteId}:${context.profileId}`
    : null

  const initialData = useMemo(() => {
    if (!cacheKey || typeof window === 'undefined') return undefined
    try {
      const stored = window.sessionStorage.getItem(cacheKey)
      if (stored) {
        const menu = JSON.parse(stored) as SidebarMenuResponse
        return hasMenu(menu) ? menu : undefined
      }
    } catch {
      // Storage unavailable
    }
    return undefined
  }, [cacheKey])

  const query = useQuery({
    queryKey: ['sidebar-navigation-v3', context.token, context.subInstituteId, context.profileId],
    queryFn: async () => {
      const res = await sidebarService.getMenu(context)
      if (cacheKey && hasMenu(res) && typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem(cacheKey, JSON.stringify(res))
        } catch {}
      }
      return res
    },
    initialData,
    enabled: ready,
    staleTime: 5 * 60 * 1000,
  })

  /*
   * THE SIDEBAR IS WHAT THE SERVER SENT. NOTHING IS ADDED TO IT.
   *
   * This used to inject a hardcoded HOME_MODULE whenever no module in the
   * response carried '/dashboard':
   *
   *     const hasDbHome = fromDb.some((m) => m.accessLink === '/dashboard')
   *     return hasDbHome ? fromDb : [HOME_MODULE, ...fromDb]
   *
   * It was meant for tenants whose menu tree predated the dashboard row. It
   * could not do that job, because REVOCATION IN THIS SYSTEM IS ROW ABSENCE —
   * there is not one can_view = 0 row in either database; saving rights deletes
   * the profile's set and re-inserts only what was ticked. So "this tenant is
   * old" and "an administrator revoked this" arrive as byte-identical payloads,
   * and the fallback restored the menu in both cases.
   *
   * The result was a menu that no permission could hide. An admin would untick
   * Main Dashboard, the server would correctly drop it, and this line put an
   * identical-looking copy back — same label, same icon, same destination.
   *
   * It also concealed outright failure: a 401 or a network error leaves
   * `query.data` undefined, so `fromDb` is empty, so the sidebar rendered as
   * though the user simply had one menu. A broken fetch displayed as a working
   * sidebar is the worst of the three.
   *
   * A profile with no dashboard right now has no dashboard link — which is what
   * revoking it is supposed to mean. /dashboard itself stays reachable by URL,
   * so this removes the link, not the page.
   */
  const collapsed = useMemo(() => {
    // Signals, Ingestion Engine and Product Portfolio (and a fourth tab, removed 26 Nov 2026) used to be injected here as
    // standalone sidebar links. They are intentionally no longer added; their routes and pages
    // are untouched (see parseRoutePath below), and Intelligence Loop comes from the server menu.
    //
    // The four child rows of the Signals entry are folded into it HERE, in code: they are now tabs on the Signals screen. The database
    // rows are not touched, and each route still resolves (see `owners` below).
    return collapseSignalsNav(buildModuleTree(query.data?.data ?? []))
  }, [query.data])
  const modules = collapsed.modules

  // The modules kept out of the list, then the screens kept out of every module (lib/sidebar-hidden-screens.ts). `modules`, the full tree, is untouched.
  const sidebarModules = useMemo(
    () => withoutHiddenScreens(modules.filter((module) => !SIDEBAR_HIDDEN_ACCESS_LINKS.has(module.accessLink ?? ''))),
    [modules],
  )

  const { pathByKey, keyByPath } = useMemo(() => {
    const pathByKey = new Map<string, string>()
    const keyByPath = new Map<string, ActiveNav>()

    const record = (active: ActiveNav, accessLink: string | null | undefined) => {
      if (!accessLink) return
      pathByKey.set(`${active.moduleId}:${active.menuId}:${active.submenuId}`, accessLink)
      keyByPath.set(accessLink, active)
    }

    const walk = (moduleId: string, node: NavNode, parent: NavNode | null) => {
      const menuId = parent ? parent.id : node.id
      record({ moduleId, menuId, submenuId: node.id }, node.accessLink)
      for (const child of node.children) {
        walk(moduleId, child, node)
      }
    }

    for (const mod of modules) {
      record({ moduleId: mod.id, menuId: mod.id, submenuId: mod.id }, mod.accessLink)
      for (const menu of mod.children) {
        walk(mod.id, menu, null)
      }
    }

    // The folded-away Signals screens resolve to the Signals entry, so the sidebar highlight and the breadcrumb stay on it.
    for (const [path, active] of Object.entries(collapsed.owners)) {
      if (!keyByPath.has(path)) keyByPath.set(path, active)
    }

    return { pathByKey, keyByPath }
  }, [modules, collapsed.owners])

  const getRoutePath = (active: ActiveNav): string | null => {
    return pathByKey.get(`${active.moduleId}:${active.menuId}:${active.submenuId}`) ?? null
  }

  /*
   * Signals/Ingestion/Portfolio used to have no real menu row at
   * all, so this returned fake string ids ('signals', 'portfolio', ...) just
   * to give the sidebar *something* stable to highlight. Sales & Marketing's
   * Signals branch (tblmenumaster_g2g id 489 and its real children) gives
   * them genuine rows now, already walked into `keyByPath` below like every
   * other screen - the fake branches only shadowed that correct, rights-
   * aware, connection-safe resolution with a value that could never match a
   * real node, which is why those routes' breadcrumbs stayed stuck on
   * "Home" even after the menu tree had fully loaded.
   */
  const parseRoutePath = (pathname: string): ActiveNav | null => {
    const exact = keyByPath.get(pathname)
    if (exact) return exact

    // Detail and task routes belong to the nearest real menu row. This keeps
    // the sidebar and breadcrumb anchored to My Learning when a learner opens
    // its dedicated assessment page, without inventing a second menu record.
    let closest: { path: string; active: ActiveNav } | null = null
    for (const [path, active] of keyByPath) {
      if (pathname.startsWith(`${path}/`) && (!closest || path.length > closest.path.length)) {
        closest = { path, active }
      }
    }

    if (closest) return closest.active

    // An old numeric bookmark (/module/4/75/82) of a leaf the menu has since moved: the row id names the screen, the parent in the address is wrong now.
    // Resolved against the same rights-filtered tree, so it can only land on a row the profile can see. See lib/legacy-module-route.ts.
    return resolveLegacyModulePath(pathname, modules)?.active ?? null
  }

  const resolveAccessLink = (accessLink: string): string => {
    if (accessLink === '/signals' || accessLink === '/module/crm/signals') return '/signals'
    if (accessLink === '/ingestion') return '/ingestion'
    if (accessLink === '/portfolio') return '/portfolio'
    // An old address a person could see before the Products and Services entries became the Product Portfolio (lib/signals-nav.ts) still resolves, to itself:
    // its page redirects (keeping the query), so a link built as resolveAccessLink(old address) + '/' + id still opens the right record.
    if (collapsed.retired.includes(accessLink)) return accessLink
    return getRouteByAccessLink(modules, accessLink) ?? '/dashboard'
  }

  return {
    modules,
    sidebarModules,
    loading: ready && query.isLoading,
    loaded: query.isSuccess,
    error: query.error instanceof Error ? query.error.message : null,
    getRoutePath,
    parseRoutePath,
    resolveAccessLink,
    signalsTabs: collapsed.tabs,
  }
}
