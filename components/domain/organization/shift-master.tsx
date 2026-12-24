'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'

import { SHIFTS_TAB_HREF } from '@/lib/hrms/shift-schedule'

/**
 * Organisation > Shift Master now leads to the Shifts tab of HRIT > Attendance Management > Manage Employee
 * Attendance (shifts, schedules, attendance and its history are one desk since the shift/schedule merge).
 *
 * The menu row, its address and its rights are untouched: a bookmark, a saved link or a sidebar click still
 * arrive here and are sent on, and the row is never set to inactive (a Role & Permissions save deletes the
 * rights of any other row). `replace`, not `push`, so Back does not return to a page that only redirects.
 *
 * The export keeps its name so `hooks/content-map-m1.ts` keeps its entry.
 */
export function ShiftMaster() {
  const router = useRouter()

  useEffect(() => {
    router.replace(SHIFTS_TAB_HREF)
  }, [router])

  return (
    <div role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      Opening Shifts…
    </div>
  )
}
