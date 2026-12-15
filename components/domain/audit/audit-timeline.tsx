'use client'

import { useMemo } from 'react'
import { EMPTY_COPY } from '@/lib/audit/format'
import { AuditEntries } from './audit-entries'
import { useAuditFeed } from './use-audit-feed'
import type { AuditSource } from '@/services/audit'

/**
 * The history of ONE record, inside whatever module owns it:
 *
 *     <AuditTimeline subjectType="employee" subjectId={77} />
 *
 * It reads `/audit/history` and renders the same rows and the same drawer as the central log, minus the module column (every row is in the same module). The server
 * decides whether the viewer may read that record's history; one they may not read answers "not available", the same as the record itself, and this says so in a sentence.
 *
 * It needs no props beyond the record, brings its own "Show more", and takes no filters: a record's history is short enough to read in order.
 */
export function AuditTimeline({
  subjectType,
  subjectId,
  label = 'History',
}: {
  subjectType: string
  subjectId: number | string
  /** The table's accessible name. */
  label?: string
}) {
  const source = useMemo<AuditSource>(() => ({ kind: 'history', subjectType, subjectId }), [subjectType, subjectId])
  const feed = useAuditFeed(source, {})

  return <AuditEntries feed={feed} label={label} showModule={false} emptyCopy={EMPTY_COPY.history} errorTitle="The history could not be shown" />
}
