'use client'

/**
 * One calm line: a small icon, a short sentence, and (for an administrator) the way to the Connectors screen. It is printed only when something is asked of the person: when they press an
 * account that cannot publish (the composer's "Post to"), or when no account can publish at all (the strip above the calendar). Never a paragraph, never a list of names.
 */
import Link from 'next/link'
import { TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { TONE_TEXT } from './social-composer-tones'

export function SocialAccountsNotice({ lead, follow, fix, id, className }: {
  lead: string
  /** Who does what about it ("Switch it on in Connectors."). Left out when the button says it. */
  follow?: string
  /** The viewer is an administrator: offer the way to the Connectors screen. */
  fix: boolean
  id?: string
  className?: string
}) {
  return (
    <div id={id} role="status" data-accounts-notice="" className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-muted/40 px-3 py-2', className)}>
      <span aria-hidden="true" className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-warning/15">
        <TriangleAlert className={cn('size-4', TONE_TEXT.warning)} />
      </span>
      <p className="min-w-0 flex-1 basis-64 text-sm leading-5">
        <span className="font-medium text-foreground">{lead}</span>
        {follow ? <>{' '}<span className="text-muted-foreground">{follow}</span></> : null}
      </p>
      {fix && (
        <Button asChild variant="outline" size="sm" className="max-sm:h-11">
          <Link href="/ingestion">Open Connectors</Link>
        </Button>
      )}
    </div>
  )
}
