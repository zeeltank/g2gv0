'use client'

import { useRef, useState } from 'react'
import type { AuditEntry } from '@/services/audit'
import { AuditDetailSheet } from './audit-detail'
import { AuditList } from './audit-list'
import type { AuditFeed } from './use-audit-feed'

/**
 * A feed's list and the drawer that opens from it, joined. The central log, "My activity" and a record's timeline all render this, so a row and its drawer look and
 * behave the same everywhere.
 *
 * Focus: the row's sentence is a button. Opening the drawer remembers which one, and closing it puts focus back on that button, so a keyboard user returns to where they
 * were instead of to the top of the page.
 */
export function AuditEntries({
  feed,
  label,
  filtered = false,
  onResetFilters,
  showModule = true,
  emptyCopy,
  errorTitle,
}: {
  feed: AuditFeed
  label: string
  filtered?: boolean
  onResetFilters?: () => void
  showModule?: boolean
  emptyCopy?: { title: string; description: string }
  errorTitle?: string
}) {
  const [selected, setSelected] = useState<AuditEntry | null>(null)
  const opener = useRef<number | null>(null)

  const restoreFocus = (event: Event) => {
    event.preventDefault()

    if (opener.current === null) return

    document.querySelector<HTMLElement>(`[data-audit-opener="${opener.current}"]`)?.focus()
  }

  return (
    <>
      <AuditList
        entries={feed.entries}
        loading={feed.loading}
        firstLoad={feed.firstLoad}
        error={feed.error}
        onRetry={feed.reload}
        hasMore={feed.hasMore}
        loadingMore={feed.loadingMore}
        moreError={feed.moreError}
        onLoadMore={feed.loadMore}
        onOpen={(entry) => {
          opener.current = entry.id
          setSelected(entry)
        }}
        filtered={filtered}
        onResetFilters={onResetFilters}
        showModule={showModule}
        label={label}
        emptyCopy={emptyCopy}
        errorTitle={errorTitle}
      />

      <AuditDetailSheet entry={selected} source={feed.source} onClose={() => setSelected(null)} onCloseAutoFocus={restoreFocus} />
    </>
  )
}
