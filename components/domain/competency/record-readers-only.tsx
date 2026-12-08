'use client'

import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'

/**
 * THE GATE IN FRONT OF A SCREEN THAT SHOWS EVERYBODY'S RECORDS (QF24, 5 Dec 2026; gap GAP9).
 *
 * The Dashboard, the assessment campaigns and the certification register are answered by the server only to the people who read people records (see lib/competency/record-readers.ts).
 * An employee used to be able to open all three from the sidebar, and what they got was either somebody else's data or - now that the server refuses - a screen that fires a dozen
 * requests on the way in and gets a 403 for every one. So the children are NOT mounted for a person who will be refused: the screen never starts, nothing is requested, and the person is
 * told in a sentence where their own page is.
 *
 * Props-only so it can be rendered and clicked in a test; the three screens supply `allowed` from the signed-in role and `own.onOpen` from the sidebar.
 */
export interface RecordReadersOwnScreen {
  /** What the person's own screen is called, as the menu names it ("My Capability"). */
  label: string
  /** What they will find there, lower case, ready to follow "Find" ("your own capability"). */
  holds: string
  /** Opens it. Null when this profile cannot open it, and then the gate says to ask an administrator instead of offering a button that goes nowhere. */
  onOpen: (() => void) | null
}

export interface RecordReadersOnlyProps {
  /** true: the server answers this person. false: it refuses. null: not known yet (the session is still loading) - show nothing and mount nothing. */
  allowed: boolean | null
  /** The guarded screen as a noun phrase that can start a sentence ("The Dashboard"). */
  screen: string
  own: RecordReadersOwnScreen
  children: ReactNode
}

export function RecordReadersOnly({ allowed, screen, own, children }: RecordReadersOnlyProps) {
  if (allowed === null) return null
  if (allowed) return <>{children}</>

  const who = `${screen} shows other people's records, so it opens for HR, managers, executives and auditors.`
  return (
    <EmptyState
      data-testid="record-readers-only"
      icon={<Lock className="w-8 h-8" aria-hidden="true" />}
      title={`${screen} is for HR and managers`}
      description={own.onOpen ? `${who} Find ${own.holds} on ${own.label}.` : `${who} Ask an administrator for access to ${own.label}.`}
      action={own.onOpen ? <Button onClick={own.onOpen}>Open {own.label}</Button> : undefined}
    />
  )
}
