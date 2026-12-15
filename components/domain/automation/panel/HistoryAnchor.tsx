'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'

/**
 * Where "See it in Run history" goes. On the Workflows page History is a tab, so the link is an address (and opens in a new tab with a middle click). Inside another screen
 * (the embedded panel) History is a view the panel switches to, so it is a button that does the switch. The same words either way.
 */
export type HistoryLink = { href: (workflowId: number | null) => string } | { open: (workflowId: number | null) => void }

export function HistoryAnchor({ link, workflowId, className, children }: { link: HistoryLink; workflowId: number | null; className: string; children: ReactNode }) {
  if ('href' in link) return <Link href={link.href(workflowId)} className={className}>{children}</Link>

  return <button type="button" className={className} onClick={() => link.open(workflowId)}>{children}</button>
}

/** A link in running text: underlined, so it is not told apart by colour, and tall enough to hit on a phone. */
export const TEXT_LINK = 'inline-flex min-h-10 items-center text-sm font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8'
