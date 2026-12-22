'use client'

/**
 * The old Support → Support Projects address, sent on to where the work is now: Task Management → Projects & Workstreams.
 *
 * The Support Projects screens were folded into Project Management (a project may have a customer and be part of a main project, and the one Gantt lives in Project Management). The menu row of the old
 * screen still exists until it is retired by command, and a bookmark or a saved link still carries the old address, so both land here: the content map mounts this in place of the old list,
 * and an address with a project in it (`/module/crm/support/projects/21`) keeps that project (`?project=21`) so Projects & Workstreams opens it. The address bar is replaced, not added to, so Back
 * does not return to a page that only sends the person on.
 *
 * The destination is looked up in the menu the person is allowed to see (never written down as a route), and nothing is redirected before the menu has been read: until then the lookup would
 * answer with the dashboard.
 */

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { MAIN_PROJECTS_PATH } from './project-link'

/** The old project page's address: `/module/crm/support/projects/21`. */
const OLD_PROJECT = /\/module\/crm\/support\/projects\/(\d+)\/?$/

/** Where to send a visitor of the old address: Projects & Workstreams (as the menu names it), told which project to open when the old address had one. */
export function supportProjectsTarget(pathname: string | null | undefined, destination: string): string {
  const id = OLD_PROJECT.exec(pathname ?? '')?.[1]
  return id ? `${destination}?project=${id}` : destination
}

export function SupportProjectsRedirect() {
  const router = useRouter()
  const pathname = usePathname()
  const { resolveAccessLink, loaded } = useSidebarNavigation()
  // `resolveAccessLink` is a new function on every render: the person is sent on once, not once per render.
  const sent = useRef(false)

  useEffect(() => {
    if (!loaded || sent.current) return
    sent.current = true
    const destination = resolveAccessLink(MAIN_PROJECTS_PATH)
    // `/dashboard` is what the lookup answers when the person's menu does not hold Projects & Workstreams: nothing to open a project in, so the project is not named.
    router.replace(destination === '/dashboard' ? destination : supportProjectsTarget(pathname, destination))
  }, [loaded, pathname, router, resolveAccessLink])

  return (
    <div role="status" className="flex h-64 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
      <p>This screen has moved: customer implementations are now part of Projects &amp; Workstreams. Opening it…</p>
      <Link href={MAIN_PROJECTS_PATH} className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">Open Projects &amp; Workstreams</Link>
    </div>
  )
}
