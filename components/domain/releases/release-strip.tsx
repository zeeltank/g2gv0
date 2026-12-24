'use client'

import { useEffect, useId, useRef } from 'react'

import { Button } from '@/components/ui/button'
import { actionsText, dateLine, formatInstantDay, tallyText, updatedLine } from '@/lib/releases/group'
import { cn } from '@/lib/utils'
import type { ReleaseDetail } from '@/services/releases/types'
import { HEIGHT } from './styles'

/** Where the person stands, in words: the status is written, never carried by a colour. */
function labelFor(release: ReleaseDetail): string {
  if (release.is_current) return 'Current version'

  switch (release.status) {
    case 'upcoming':
      return 'Upcoming version'
    case 'draft':
      return 'Draft, only platform owners can see it'
    case 'withdrawn':
      return 'Withdrawn, only platform owners can see it'
    default:
      return 'Earlier version'
  }
}

/**
 * The strip over the notes: the one bright thing on the screen. The version number is set large in tabular figures, with its title, its date, and one plain line of what is in it
 * ("6 new features, 9 improvements, 4 fixes"). The current version's number takes the accent; every other version's is plain, so the eye finds "now" before anything else.
 *
 * When the owners' editor is closed the page comes back without the button that opened it, and `takeFocus` puts the keyboard on the heading of the version, which says where the person is.
 */
export function ReleaseStrip({ release, canManage, onEdit, now, timeZone, takeFocus, onFocused }: {
  release: ReleaseDetail
  canManage: boolean
  onEdit: () => void
  now?: Date
  timeZone?: string
  takeFocus?: boolean
  onFocused?: () => void
}) {
  const headingId = useId()
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (!takeFocus) return

    heading.current?.focus()
    onFocused?.()
  }, [takeFocus, onFocused])

  const tally = tallyText(release.counts)
  const actions = actionsText(release.admin_actions)
  const dates = [dateLine(release, now, timeZone), updatedLine(release, now, timeZone)].filter(Boolean)
  const withdrawn = release.status === 'withdrawn' && release.withdrawn_at ? `Withdrawn on ${formatInstantDay(release.withdrawn_at, now, timeZone)}${release.withdraw_reason ? `: ${release.withdraw_reason}` : ''}` : null

  return (
    <section aria-labelledby={headingId} data-strip={release.version} className="rounded-xl border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{labelFor(release)}</p>
          <h2 ref={heading} tabIndex={-1} id={headingId} className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 outline-none">
            <span data-version className={cn('text-3xl leading-none font-semibold tabular-nums', release.is_current ? 'text-primary dark:text-[color-mix(in_oklab,var(--primary)_80%,white)]' : 'text-foreground')}>{release.version}</span>
            <span className="text-base font-medium text-foreground">{release.title}</span>
          </h2>
        </div>
        {canManage && (
          <Button type="button" variant="outline" className={HEIGHT} onClick={onEdit}>
            Edit
          </Button>
        )}
      </div>

      {release.summary && <p className="mt-4 max-w-prose text-sm text-muted-foreground">{release.summary}</p>}

      {dates.length > 0 && <p className="mt-4 text-sm text-muted-foreground tabular-nums">{dates.join(' · ')}</p>}

      <p className={cn('text-sm text-foreground', dates.length > 0 ? 'mt-1' : 'mt-4')}>
        <span data-tally>{tally || 'No changes are listed yet'}</span>
        {actions && (
          <>
            <span aria-hidden="true"> · </span>
            <span data-actions>{actions}</span>
          </>
        )}
      </p>

      {withdrawn && <p className="mt-1 text-sm text-muted-foreground">{withdrawn}</p>}
    </section>
  )
}
