'use client'

import { useSyncExternalStore } from 'react'
import { Info } from 'lucide-react'
import { readFormerNotice, subscribeToFormerNotice } from '@/lib/auth/exit-access-actions'

/**
 * WHY EVERYTHING ELSE IS CLOSED, said at the top of My HR.
 *
 * A person whose last working day has passed can open only their own payslips and documents. When they try anything else the server refuses with its own sentence ("Your last working day
 * was 18 Dec 2026. You can still open your payslips and documents until 17 Jan 2027."), the browser brings them here (lib/auth/exit-access-actions.ts) and this shows that sentence once, calmly,
 * above the page. It is not an error: nothing on this page is wrong, and nothing here is closed.
 *
 * It is read from the tab, so it shows for as long as the sentence is kept (until the next sign-out) and appears at once if a call of this very page is refused while it is open. A person who
 * has not left never has the sentence, so for everybody else this draws nothing.
 */
export function FormerEmployeeNotice() {
  const message = useSyncExternalStore(subscribeToFormerNotice, readFormerNotice, () => '')

  if (message === '') return null

  return (
    <div className="px-6 pt-6">
      <div role="status" className="flex items-start gap-3 rounded-2xl border border-border bg-muted/30 px-4 py-3">
        <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p className="min-w-0 break-words text-sm text-foreground">{message}</p>
      </div>
    </div>
  )
}
