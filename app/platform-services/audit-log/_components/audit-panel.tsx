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
import { UNAVAILABLE_LINE, effectiveFilters, emptyCopyFor, resolveModuleView } from '@/lib/audit/module-view'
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
 *
 * A module view (`filters.scope`, from `?module=` in the address) is the same list asked a narrower question. It is requested only once the server's own facets list that
 * module; until then nothing is requested, and if the server does not list it the central list is shown with one line saying so (lib/audit/module-view.ts).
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
  const view = useMemo(() => resolveModuleView(filters.scope, facets), [filters.scope, facets])
  const shown = useMemo(() => effectiveFilters(filters, view), [filters, view])
  const settledSearch = useDebounced(shown.q, 350)
  // Clearing the box is applied at once: waiting a third of a second to react to "I deleted it" feels like the screen ignored you.
  const params = useMemo(
    () => filtersToParams({ ...shown, q: shown.q.trim() === '' ? '' : settledSearch }),
    [shown, settledSearch],
  )
  const feed = useAuditFeed(SOURCES[kind], params, view.state !== 'resolving')
  const canExport = kind === 'events' && facets.facets?.can_export === true

  // While the server's answer about the module is unknown or negative the bar shows the central filters, but the module that was asked for is remembered, so the line
  // that says why stays until the person leaves the page.
  const change = (next: AuditFilters) =>
    onFiltersChange(view.state === 'unavailable' ? { ...next, scope: filters.scope, section: filters.section } : next)

  return (
    <div className="space-y-6">
      {view.state !== 'ready' && <p className="text-sm text-muted-foreground">{COPY[kind].intro}</p>}

      {kind === 'events' && <AuditHealthStrip />}

      <AuditFilterBar
        idPrefix={`audit-${kind}`}
        filters={shown}
        onChange={change}
        facets={facets.facets}
        view={view}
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

      {view.state === 'unavailable' && (
        <p role="status" className="text-xs text-muted-foreground">
          {UNAVAILABLE_LINE[view.why]}
        </p>
      )}

      {kind === 'events' && facets.failed && view.state !== 'unavailable' && (
        <p className="text-xs text-muted-foreground">The module and action lists could not be loaded. The other filters still work.</p>
      )}

      <AuditEntries
        // Nothing is requested while the server has not said it offers the module, so the list is its loading skeleton, never an empty "nothing here".
        feed={view.state === 'resolving' ? { ...feed, firstLoad: true } : feed}
        label={COPY[kind].label}
        filtered={hasActiveFilters(shown)}
        onResetFilters={() => change({ ...EMPTY_FILTERS, scope: shown.scope })}
        emptyCopy={view.state === 'ready' ? emptyCopyFor(view.scope) : undefined}
      />
    </div>
  )
}
