'use client'

/**
 * The invitation links just made, to copy to the customer. A link is shown here once: asking again makes a new one and the old one stops working.
 */

import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { shownMoment } from '@/lib/customer-products/format'
import { cn } from '@/lib/utils'

export interface PortalLinkRow {
  id: string
  name: string
  /** Null when no link was made for this person. */
  link: string | null
  /** Why no link was made, or why it was not e-mailed. */
  note: string | null
}

export interface PortalLinks {
  title: string
  description: string
  expiresAt?: string | null
  rows: PortalLinkRow[]
}

/** The address to give the customer: the portal's own when the server knows it, else this app's (the portal is part of it). */
export function portalLink(url: string | null | undefined, path: string | null | undefined): string | null {
  if (url) return url
  if (!path) return null
  return typeof window === 'undefined' ? path : `${window.location.origin}${path}`
}

export function PortalLinkDialog({ links, onClose }: { links: PortalLinks | null; onClose: () => void }) {
  return (
    <Dialog open={links !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-lg">
        {links && (
          <>
            <DialogHeader className="shrink-0">
              <DialogTitle>{links.title}</DialogTitle>
              <DialogDescription>{links.description}</DialogDescription>
            </DialogHeader>
            <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto px-1">
              {links.rows.length === 0 && <li className="text-sm text-muted-foreground">Everyone here can already sign in.</li>}
              {links.rows.map((row) => <LinkRow key={row.id} row={row} />)}
            </ul>
            <DialogFooter className="shrink-0 items-center gap-2 pt-2 sm:justify-between">
              <span className="text-xs text-muted-foreground">{links.expiresAt ? `The link works until ${shownMoment(links.expiresAt)}.` : ''}</span>
              <Button variant="outline" onClick={onClose}>Done</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function LinkRow({ row }: { row: PortalLinkRow }) {
  const field = useRef<HTMLInputElement>(null)
  const [copied, setCopied] = useState<'' | 'copied' | 'selected'>('')

  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText && row.link) {
        await navigator.clipboard.writeText(row.link)
        setCopied('copied')
        return
      }
    } catch { /* the clipboard may be blocked: the text is selected instead */ }
    field.current?.focus()
    field.current?.select()
    setCopied('selected')
  }

  return (
    <li className="space-y-1.5">
      <p className="break-words text-sm font-medium text-foreground">{row.name}</p>
      {row.link && (
        <div className="flex gap-2">
          <Input ref={field} readOnly aria-label={`Link for ${row.name}`} value={row.link} onFocus={(event) => event.target.select()} className="min-w-0 flex-1 font-mono text-xs" />
          <Button type="button" size="sm" variant="outline" className="h-8 shrink-0" aria-label={`Copy the link for ${row.name}`} onClick={() => void copy()}>
            {copied === 'copied' ? 'Copied' : 'Copy'}
          </Button>
        </div>
      )}
      {/* "Copied" is on the button for the eye; a screen reader hears it from here. */}
      <p role="status" className={cn('text-xs text-muted-foreground', copied === 'copied' && 'sr-only')}>
        {copied === 'selected' ? 'Press Ctrl+C to copy the selected link.' : copied === 'copied' ? 'Link copied.' : ''}
      </p>
      {row.note && <p className="text-xs text-foreground">{row.note}</p>}
    </li>
  )
}
