'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'

import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { resolveLegacyModulePath } from '@/lib/legacy-module-route'

/**
 * Sends an OLD numeric bookmark of a moved menu row to the row's own address.
 *
 * `/module/4/75/82` names Sessions & Calendar by its id (82) and its old parent (75). The menu now lives in the database and rows move between parents, so the parent in
 * the address is wrong, but the id still names the row. Once the sidebar tree has loaded this finds the row by its id in the tree the profile can see and replaces the
 * address with the row's access link (which never changes), keeping the query and hash. An address that is not numeric, or names a row the profile cannot see, is
 * left alone: nothing here can reveal a screen the rights do not already allow. The shell has already shown the right screen by then (parseRoutePath resolves the same
 * address), so this only tidies the address bar and makes the bookmark durable.
 *
 * Mounted by the two route pages that can receive a numeric address, beside the shell.
 */
export function LegacyModuleRedirect() {
  const pathname = usePathname()
  const router = useRouter()
  const { modules, loading } = useSidebarNavigation()

  useEffect(() => {
    if (loading || modules.length === 0) return

    const resolved = resolveLegacyModulePath(pathname, modules)
    if (!resolved || !resolved.accessLink.startsWith('/') || resolved.accessLink === pathname) return

    router.replace(`${resolved.accessLink}${window.location.search}${window.location.hash}`)
  }, [pathname, modules, loading, router])

  return null
}
