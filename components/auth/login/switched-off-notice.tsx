'use client'

import { useSyncExternalStore } from 'react'
import { Info } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { readLoginNotice } from '@/lib/auth/exit-access-actions'

/*
 * WHY THE SIGN-IN PAGE WAS OPENED, when the server did it.
 *
 * When the server says a person's login is switched off (their exit is complete and the days after the last working day are over), the browser signs them out and opens this page with
 * the server's own sentence kept in the tab (lib/auth/exit-access-actions.ts). It is read here, once the page is on screen: the server's copy of the page has no such sentence, so the
 * first paint of the browser (`''`) matches it and the sentence appears right after. It is a calm note above the form, not a red error: nothing the person typed is wrong.
 *
 * The sentence is not taken away when it has been read, so a reload shows it again; the next sign-out sweeps it (lib/browser-storage.ts).
 */

function subscribe() {
  // The sentence is written before this page opens and never changes while it is open.
  return () => {}
}

export function SwitchedOffNotice() {
  const message = useSyncExternalStore(subscribe, readLoginNotice, () => '')

  if (message === '') return null

  return (
    <Alert role="status" className="mb-5">
      <Info className="size-4" />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}
