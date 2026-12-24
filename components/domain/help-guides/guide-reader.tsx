'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowUpRight, FileWarning, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useGuideFile, useOncePerKey } from '@/hooks/use-help-guides'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { cn } from '@/lib/utils'
import { sendHelpEvent } from '@/services/help-guides'
import type { HelpEntry } from '@/services/help-guides/types'
import { openTarget, placeText, updatedText } from './guide-model'

/**
 * One guide, read where it is found.
 *
 * Header: what the guide is and where it leads. The one primary action is "Open this screen": the whole point of a guide is to go and do the thing.
 * Body: the PDF itself, which is where the real screenshots and flow diagrams are, so it gets all the room.
 * Footer: "Was this useful?", asked after reading, and, for the people who maintain guides, a way into the document.
 *
 * It is the same component in the central screen, in the in-module sheet and in the Document Library's Help guides panel, so a guide looks and
 * behaves the same wherever it is opened. `key` it by entry id: a different guide starts from a clean reader.
 */

export interface GuideReaderProps {
  entry: HelpEntry
  /** Where the pane is narrow (the sheet, a phone): the summary is repeated here because the list that carried it is not on screen. */
  showSummary?: boolean
  onBack?: () => void
  backLabel?: string
  /** Called when a link in the reader leaves the page, so a sheet can close behind it. */
  onNavigate?: () => void
  /** False while the guide is open only because it was first in the list: nobody chose it, so it is not counted as opened. */
  trackOpen?: boolean
  className?: string
}

export function GuideReader({ entry, showSummary = false, onBack, backLabel = 'All guides', onNavigate, trackOpen = true, className }: GuideReaderProps) {
  const file = useGuideFile(entry.id)
  const { resolveAccessLink } = useSidebarNavigation()
  const target = openTarget(entry, resolveAccessLink)
  const updated = updatedText(entry.updated_at)

  useOncePerKey(trackOpen ? String(entry.id) : null, () => {
    void sendHelpEvent({ kind: 'open', entry_id: entry.id, module_link: entry.module_link })
  })

  return (
    <article aria-label={entry.title} className={cn('flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-card', className)}>
      <header className="shrink-0 border-b border-border px-4 py-4 sm:px-5">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="-ml-2 mb-2 inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {backLabel}
          </button>
        )}

        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-base font-semibold text-balance break-words text-foreground">{entry.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{placeText(entry)}</p>
            {showSummary && entry.summary && <p className="mt-2 text-sm text-foreground">{entry.summary}</p>}
            <p className="mt-1 text-xs text-muted-foreground">
              {entry.content_type_label}
              {updated ? ` · Updated ${updated}` : ''}
              {entry.status === 'draft' ? ' · Draft, only editors can see it' : ''}
            </p>
          </div>

          {/*
            One primary action and one quiet one. On a phone the primary button takes the width of the header and the quiet link sits under it, so there is
            never a choice between two buttons of the same weight; from `sm` up they stack at the right of the title.
          */}
          <div className="flex w-full shrink-0 flex-col items-stretch gap-x-4 gap-y-1 sm:w-auto sm:items-end">
            {target && (
              <Button asChild className="h-10 w-full px-4 sm:w-auto">
                <Link href={target.href} onClick={onNavigate}>
                  {target.label}
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              </Button>
            )}
            {/*
              The PDF itself, in its own tab: a phone browser often shows nothing inside an iframe, and a person who wants to zoom or print wants the whole page anyway.
              It is the blob already in memory, so it needs no second request and carries no token.
            */}
            {file.url && (
              <a
                href={file.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center justify-center text-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:justify-end"
              >
                Open the PDF
              </a>
            )}
          </div>
        </div>
      </header>

      <div className="relative min-h-72 flex-1 bg-muted/30">
        {file.url ? (
          // `#view=FitH` asks the browser's own PDF viewer to open at page width, and `navpanes=0` to keep its thumbnail sidebar shut (the toolbar, with zoom and
          // download, stays). A viewer that does not know a fragment simply ignores it.
          <iframe src={`${file.url}#view=FitH&navpanes=0`} title={`${entry.title}, the guide`} className="absolute inset-0 size-full border-0 bg-white" />
        ) : file.error ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <FileWarning className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="max-w-xs text-sm text-foreground">{file.error}</p>
            <Button variant="outline" className="h-10 px-4" onClick={file.retry}>
              Try again
            </Button>
          </div>
        ) : (
          <div role="status" className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Opening the guide…
          </div>
        )}
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border px-4 py-2 sm:px-5">
        <Feedback entry={entry} />

        <div className="flex flex-wrap items-center gap-x-4">
          {entry.can_edit && (
            <Link
              href={`/documents?open=${entry.document_id}`}
              onClick={onNavigate}
              className="inline-flex h-10 items-center text-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              Open in Document Library
            </Link>
          )}
        </div>
      </footer>
    </article>
  )
}

function Feedback({ entry }: { entry: HelpEntry }) {
  const [answer, setAnswer] = useState<'yes' | 'no' | null>(null)

  const send = (value: 'yes' | 'no') => {
    setAnswer(value)
    void sendHelpEvent({ kind: value === 'yes' ? 'helpful_yes' : 'helpful_no', entry_id: entry.id, module_link: entry.module_link })
  }

  return (
    <div role="group" aria-label="Was this guide useful?" className="flex min-h-10 flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">Was this useful?</span>
      {answer ? (
        <span role="status" className="text-sm text-foreground">
          Thanks, noted.
        </span>
      ) : (
        <>
          <Button variant="outline" className="h-10 px-4" aria-label="Yes, this guide was useful" onClick={() => send('yes')}>
            Yes
          </Button>
          <Button variant="outline" className="h-10 px-4" aria-label="No, this guide was not useful" onClick={() => send('no')}>
            No
          </Button>
        </>
      )}
    </div>
  )
}
