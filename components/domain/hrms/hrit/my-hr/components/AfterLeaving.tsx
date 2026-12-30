'use client'

import * as React from 'react'
import { Button } from '@/components/ui/button'
import { readFormerNotice, subscribeToFormerNotice } from '@/lib/auth/exit-access-actions'

/**
 * WHAT MY HR CHANGES FOR A PERSON WHO HAS LEFT.
 *
 * "Has left" is one fact in the browser: the tab holds the sentence the server gave when it closed the doors on this person (lib/auth/exit-access-actions.ts). It is the very sentence
 * FormerEmployeeNotice shows at the top of My HR, and it is read the same way (the same store, by subscription), so the notice and what follows from it can never disagree. A person who has
 * not left never has the sentence, so for everybody else none of this changes anything.
 */
export function useHasLeft(): boolean {
  return React.useSyncExternalStore(subscribeToFormerNotice, readFormerNotice, () => '') !== ''
}

/**
 * A button that leads to a page the server closes to a person who has left (My attendance, Apply for leave). It is a button like any other until the person has left, and then it is not
 * drawn at all: pressing it could only send them back here.
 */
export function ButtonUnlessLeft(props: React.ComponentProps<typeof Button>) {
  const left = useHasLeft()

  return left ? null : <Button {...props} />
}
