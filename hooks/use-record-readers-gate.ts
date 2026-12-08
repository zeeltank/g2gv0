'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/use-auth'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { recordReadersGate } from '@/lib/competency/record-readers'

/**
 * What a screen that shows everybody's records needs to know about the person looking at it (QF24, 5 Dec 2026; gap GAP9): may they open it, and where is their own page.
 *
 * `allowed` is true / false / null as lib/competency/record-readers.ts decides (null = still finding out, so the screen must not start). `openOwn` is null when this profile cannot open
 * its own page - resolveAccessLink falls back to the home dashboard for a link the profile cannot see, and offering a button that lands on the home page would look like a broken link.
 * With `redirect`, a person who is refused and has a page of their own is sent there straight away (replace, so Back does not bounce them into the refusal).
 */
export function useRecordReadersGate(ownLink: string, options: { redirect?: boolean } = {}) {
  const router = useRouter()
  const { user } = useAuth()
  const { resolveAccessLink, loading } = useSidebarNavigation()

  const allowed = recordReadersGate(user?.role, loading)
  const ownPath = resolveAccessLink(ownLink)
  const canOpenOwn = ownPath !== '/dashboard'
  const redirect = !!options.redirect

  useEffect(() => {
    if (redirect && allowed === false && canOpenOwn) router.replace(ownPath)
  }, [redirect, allowed, canOpenOwn, ownPath, router])

  return { allowed, openOwn: canOpenOwn ? () => router.push(ownPath) : null }
}
