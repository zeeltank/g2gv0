'use client'

import * as React from 'react'
import { CalendarDays, Clock } from 'lucide-react'
import type { BookingPageData } from '@/lib/booking-api'
import { headingFor, initialsOf } from '@/lib/booking-model'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'

/** The height of the logo chip: 40 px on a phone, a little more on a laptop. */
const CHIP_HEIGHT = 'h-10 sm:h-11'
/** A square tile for the initials. */
const TILE = `${CHIP_HEIGHT} w-10 shrink-0 rounded-xl sm:w-11`

/**
 * The organisation's own logo, exactly as the server sends it (a web address, or a PNG / JPEG / GIF picture embedded in the answer), on a white rounded chip (as tall as a square one, as wide as a wide logo needs, up to a limit) so that any logo reads on navy.
 * When there is no logo, or it does not load, the organisation's initials stand in on a tile in the G2G blue. When there is neither a logo nor a name there is nothing to show, so nothing is shown:
 * no made-up emblem, no placeholder.
 * `no-referrer`: the page's own address carries the visitor's secret, and the logo's host is not told it.
 */
export function OrganisationLogo({ name, url, className }: { name: string; url: string | null; className?: string }) {
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null)

  if (url && failedUrl !== url) {
    return (
      <span className={cn(CHIP_HEIGHT, 'inline-flex min-w-10 max-w-[8.5rem] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white sm:min-w-11', className)}>
        <img
          src={url}
          alt={name ? `${name} logo` : 'Logo'}
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(url)}
          className="block h-full w-auto max-w-full object-contain p-1"
        />
      </span>
    )
  }

  const initials = initialsOf(name)
  if (initials === '') return null

  return (
    <span aria-hidden="true" className={cn(TILE, 'grid select-none place-items-center bg-primary text-base font-semibold tracking-wide text-primary-foreground ring-1 ring-white/25', className)}>
      {initials}
    </span>
  )
}

/** The organisation's logo and name, in white on the navy band. The name is shown as the server sent it, and not at all when it is empty. */
export function OrganisationMark({ organisation }: { organisation: BookingPageData['organisation'] }) {
  return (
    <>
      <OrganisationLogo name={organisation.name} url={organisation.logo_url} />
      {organisation.name ? (
        <p translate="no" className="line-clamp-2 min-w-0 text-base font-semibold leading-snug text-white sm:text-lg">
          {organisation.name}
        </p>
      ) : null}
    </>
  )
}

/**
 * The flat navy band across the top of EVERY state of the page (loading, picker, booked, a link that does not work, an error), so it always looks like one page. It holds the organisation's logo and name
 * and nothing that can be pressed. Where the organisation is not known (yet), the band is just the band. Same navy as the customer portal's header (`bg-brand-navy`); no gradient, no glow.
 * Its content sits in the same 560 px column as everything below it.
 */
export function BookingBand({ organisation, loading = false }: { organisation: BookingPageData['organisation'] | null; loading?: boolean }) {
  return (
    <header className="bg-brand-navy text-white">
      <div className="mx-auto flex min-h-16 w-full max-w-[35rem] items-center gap-3 px-4 py-3 sm:min-h-20 sm:py-4">
        {loading ? (
          <>
            <Skeleton className={cn(TILE, 'bg-white/15 motion-reduce:animate-none')} />
            <Skeleton className="h-5 w-40 rounded-full bg-white/15 motion-reduce:animate-none" />
          </>
        ) : organisation ? (
          <OrganisationMark organisation={organisation} />
        ) : null}
      </div>
    </header>
  )
}

/** The words under the heading, said quietly: which clock the times are on, and when calls are held. */
export function OfficeFacts({ page }: { page: BookingPageData }) {
  const zone = page.timezone_label ?? page.timezone
  const summary = page.office.summary

  if (!zone && !summary) return null

  return (
    <ul className="space-y-1.5 text-sm text-muted-foreground">
      {zone ? (
        <li className="flex items-start gap-2">
          <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>Times are shown in {zone}.</span>
        </li>
      ) : null}
      {summary ? (
        <li className="flex items-start gap-2">
          <CalendarDays className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>We take calls {summary}.</span>
        </li>
      ) : null}
    </ul>
  )
}

/** The top of the picker, under the band: the one big line, in the navy of the headings, and the quiet facts. */
export function PickerHeader({ page }: { page: BookingPageData }) {
  return (
    <div className="space-y-3">
      <h1 className="text-balance text-2xl font-semibold leading-tight tracking-tight text-brand-navy sm:text-[1.75rem]">
        {headingFor(page.contact.first_name, page.minutes)}
      </h1>
      <OfficeFacts page={page} />
    </div>
  )
}
