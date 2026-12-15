'use client'

import { useMemo } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AuditEntries } from '@/components/domain/audit/audit-entries'
import { AuditExportButton } from '@/components/domain/audit/audit-export-button'
import { AuditFilterBar } from '@/components/domain/audit/audit-filters'
import { AuditHealthStrip } from '@/components/domain/audit/audit-health'
import { useAuditFeed } from '@/components/domain/audit/use-audit-feed'
import type { AuditFacetsState } from '@/components/domain/audit/use-audit-facets'
import { EMPTY_FILTERS, filtersToParams, hasActiveFilters } from '@/lib/audit/format'
import { useDebounced } from '@/lib/audit/use-debounced'
import type { AuditFilters, AuditSource } from '@/services/audit'

const SOURCES: Record<'events' | 'mine', AuditSource> = {
  events: { kind: 'events' },
  mine: { kind: 'mine' },
}

const COPY = {
  events: {
    label: 'Audit log',
    intro: 'Everything recorded for this organisation that you may read, newest first. Open a row for who, when and what changed.',
  },
  mine: {
    label: 'My activity',
    intro: 'What you did, and what was done about you, newest first.',
  },
} as const

/**
 * One tab of the screen: the central log or "My activity". They are the same screen over two endpoints, so they are one component; what differs is who may see which
 * controls. The central log has the status strip, the person filter and (for the full tier only) Export. "My activity" is always about the viewer, so it has no person
 * filter and no export, and its module and action lists are offered only to a viewer who holds the Audit right and can therefore read them.
 *
 * The filters live in the screen, not here, so a person who looks at another tab and comes back finds them as they left them. The search box is applied after a short
 * pause, so typing a name is one request, not one per letter.
 */
export function AuditPanel({
  kind,
  filters,
  onFiltersChange,
  facets,
  hasAuditRight,
}: {
  kind: 'events' | 'mine'
  filters: AuditFilters
  onFiltersChange: (next: AuditFilters) => void
  facets: AuditFacetsState
  hasAuditRight: boolean
}) {
  const settledSearch = useDebounced(filters.q, 350)
  // Clearing the box is applied at once: waiting a third of a second to react to "I deleted it" feels like the screen ignored you.
  const params = useMemo(
    () => filtersToParams({ ...filters, q: filters.q.trim() === '' ? '' : settledSearch }),
    [filters, settledSearch],
  )
  const feed = useAuditFeed(SOURCES[kind], params)
  const canExport = kind === 'events' && facets.facets?.can_export === true

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">{COPY[kind].intro}</p>

      {kind === 'events' && <AuditHealthStrip />}

      <AuditFilterBar
        idPrefix={`audit-${kind}`}
        filters={filters}
        onChange={onFiltersChange}
        facets={facets.facets}
        showModuleAndAction={hasAuditRight}
        showPerson={kind === 'events'}
        actions={
          <>
            <Button type="button" variant="outline" size="icon" aria-label="Refresh" onClick={feed.reload} disabled={feed.loading}>
              <RefreshCw className={feed.loading ? 'size-4 animate-spin motion-reduce:animate-none' : 'size-4'} aria-hidden="true" />
            </Button>
            {canExport && <AuditExportButton params={params} />}
          </>
        }
      />

      {kind === 'events' && facets.failed && (
        <p className="text-xs text-muted-foreground">The module and action lists could not be loaded. The other filters still work.</p>
      )}

      <AuditEntries
        feed={feed}
        label={COPY[kind].label}
        filtered={hasActiveFilters(filters)}
        onResetFilters={() => onFiltersChange(EMPTY_FILTERS)}
      />
    </div>
  )
}
