'use client'

/**
 * The rights the signed-in person holds on a menu row, read from the sidebar's own answer.
 *
 * The server sends `can_view`, `can_add`, `can_edit` and `can_delete` on every row of `ajax_sidebar_menu_g2g` (the same rows its `platformright:` middleware enforces), so the screens can say
 * "you can look but not create" instead of offering a button the server will refuse. A row that is absent means no right at all (revoking a right deletes the row); a row that arrives without
 * the flags (an older server) grants view only. The server still answers 403 to a write it does not allow: this only keeps the button from being drawn as if it would work.
 *
 * `components/domain/crm/people/people-rights.ts` does exactly this for the Contacts rows and is hard-wired to them; this is the same reader for any rows, kept here so that file stays untouched.
 * It shares the sidebar's cached answer (same query key and call), so it costs no request of its own once the shell has loaded the menu.
 */

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { sidebarService } from '@/services/navigation/sidebar'
import type { SidebarMenuNode, SidebarMenuResponse } from '@/services/navigation/sidebar'
import { PROJECTS_PATH, TICKETS_PATH } from './routes'

export interface MenuRights {
  view: boolean
  add: boolean
  edit: boolean
  delete: boolean
}

export const NO_RIGHTS: Readonly<MenuRights> = { view: false, add: false, edit: false, delete: false }

type RightsNode = SidebarMenuNode & { can_view?: number | boolean; can_add?: number | boolean; can_edit?: number | boolean; can_delete?: number | boolean }

const norm = (value: string | null | undefined) => (value ?? '').trim().toLowerCase().replace(/\/+$/, '')
const held = (flag: number | boolean | undefined) => flag === 1 || flag === true

/** The rights the raw menu answer gives on the rows with these access links (the union, when more than one row matches). Pure. */
export function menuRightsFrom(nodes: readonly SidebarMenuNode[] | undefined, accessLinks: readonly string[]): MenuRights {
  const wanted = accessLinks.map(norm)
  const rights = { ...NO_RIGHTS }
  const walk = (list: readonly SidebarMenuNode[] | undefined) => {
    for (const raw of list ?? []) {
      const node = raw as RightsNode
      if (wanted.includes(norm(node.access_link))) {
        // A row that names no can_view flag at all is a row the server already filtered to "viewable".
        if (node.can_view === undefined || held(node.can_view)) rights.view = true
        if (held(node.can_add)) rights.add = true
        if (held(node.can_edit)) rights.edit = true
        if (held(node.can_delete)) rights.delete = true
      }
      walk(node.children ?? node.submenus ?? node.menus)
    }
  }
  walk(nodes)
  return rights
}

export interface RightsResult extends MenuRights {
  /** The menu has not been read yet: the answer is "no" only because nothing is known. */
  loading: boolean
}

function useMenuRows(): { rows: SidebarMenuNode[] | undefined; loading: boolean } {
  const { user } = useAuth()
  const context = getLaravelContext(user)
  const ready = isLaravelContextReady(context)
  const cacheKey = context.subInstituteId && context.profileId ? `gtg-sidebar-cache-v3:${context.subInstituteId}:${context.profileId}` : null

  const initialData = useMemo(() => {
    if (!cacheKey || typeof window === 'undefined') return undefined
    try {
      const stored = window.sessionStorage.getItem(cacheKey)
      return stored ? (JSON.parse(stored) as SidebarMenuResponse) : undefined
    } catch {
      return undefined
    }
  }, [cacheKey])

  const query = useQuery({
    queryKey: ['sidebar-navigation-v3', context.token, context.subInstituteId, context.profileId],
    queryFn: () => sidebarService.getMenu(context),
    initialData,
    enabled: ready,
    staleTime: 5 * 60 * 1000,
  })

  return { rows: query.data?.data, loading: ready && query.isLoading }
}

/** The signed-in person's rights on the rows with these access links. Pass a module-level array: it is a dependency. */
export function useMenuRights(accessLinks: readonly string[]): RightsResult {
  const { rows, loading } = useMenuRows()
  const rights = useMemo(() => menuRightsFrom(rows, accessLinks), [rows, accessLinks])
  return { ...rights, loading }
}

const PROJECT_ROWS: readonly string[] = [PROJECTS_PATH]
const TICKET_ROWS: readonly string[] = [TICKETS_PATH]

/** Support → Support Projects. */
export const useProjectRights = (): RightsResult => useMenuRights(PROJECT_ROWS)
/** Support → Tickets: linking a ticket to a project and raising one from a project need the right to read tickets (CONTRACT D3). */
export const useTicketRights = (): RightsResult => useMenuRights(TICKET_ROWS)
