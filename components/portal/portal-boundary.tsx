'use client'

import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { isBookingPath } from '@/lib/booking-paths'
import { isGuestInterviewPath } from '@/lib/interview-guest-paths'
import { isPortalPath } from '@/lib/portal/paths'

/**
 * app/layout.tsx is the employee app's shell. A portal page gets `portal` (the bare page) instead of it, so no
 * employee sign-in, preferences, theme, AI field assistant or analytics is ever mounted for a customer.
 *
 * The same rule covers the public page of an outside guest interviewer (/interview, interviewer programme wave 3): a person who has no account of ours gets the bare page too.
 * So does the public "Book a call" page of an Outreach e-mail (/book/<token>): its visitor is a stranger as well.
 */
export function PortalBoundary({ portal, children }: { portal: ReactNode; children: ReactNode }) {
  const pathname = usePathname() ?? ''
  return isPortalPath(pathname) || isGuestInterviewPath(pathname) || isBookingPath(pathname) ? portal : children
}
