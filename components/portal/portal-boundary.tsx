'use client'

import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { isPortalPath } from '@/lib/portal/paths'

/**
 * app/layout.tsx is the employee app's shell. A portal page gets `portal` (the bare page) instead of it, so no
 * employee sign-in, preferences, theme, AI field assistant or analytics is ever mounted for a customer.
 */
export function PortalBoundary({ portal, children }: { portal: ReactNode; children: ReactNode }) {
  return isPortalPath(usePathname() ?? '') ? portal : children
}
