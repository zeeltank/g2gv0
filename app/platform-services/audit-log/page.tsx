'use client'

/**
 * The Audit Log: `/platform-services/audit-log`.
 *
 * One screen over one API (`/api/audit`, see `hp_erp/docs/platform-services/audit-log/CONTRACT.md`), in three tabs:
 *
 *   Audit log    the central list, for anyone who holds the Audit right. Grouped by day, one sentence a row, a drawer for the before and after.
 *   My activity  what the viewer did and what was done about them, for everyone.
 *   Pipeline     the event store behind the log (the old Activity feed console), for the people who may read it.
 *
 * Which tabs a person sees comes from `usePlatformServicesAccess()`, the same rights rows the API enforces (`platformright`), so a tab that is shown will not answer 403.
 * Someone without the Audit right who opens the address still gets "My activity".
 *
 * The page does not use `ServiceShell`: that shell adds an "Open Audit log" button for a service whose address differs from its slug, and here that button would open
 * this page.
 *
 * MODULE VIEW. The navigation bar's Audit Log opens this page as `?module=<module>` and, from a page inside one of its sections, `&section=<audit module key>`. Those two
 * start the Audit log tab's filters (lib/audit/module-view.ts); nothing else on the page changes, and changing the address to another module starts the screen afresh.
 */

import { Suspense, useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { getPlatformServiceBySlug } from '@shared/platform-services-core'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusChip } from '@/components/shared/console-ui'
import { PLATFORM_SECTION_LABEL, PlatformShell } from '@/components/shell/platform-shell'
import { useAuditFacets } from '@/components/domain/audit/use-audit-facets'
import { usePlatformServicesAccess } from '@/hooks/use-platform-services-access'
import { EMPTY_FILTERS } from '@/lib/audit/format'
import { initialFiltersFromUrl } from '@/lib/audit/module-view'
import { PlatformServiceIcon } from '@/lib/platform/icons'
import type { AuditFilters } from '@/services/audit'

import { EventBusConsole } from '../event-bus/_components/event-bus-console'
import { AuditPanel } from './_components/audit-panel'
import { TabStrip, panelId, tabId, type TabDef } from './_components/tab-strip'

type TabKey = 'log' | 'mine' | 'pipeline'

const BASE = 'audit-log'

export default function AuditLogPage() {
  const service = getPlatformServiceBySlug('audit')

  return (
    <PlatformShell
      backHref="/platform-services"
      eyebrow={PLATFORM_SECTION_LABEL.services}
      title={service?.name ?? 'Audit log'}
      description={service?.purpose}
      icon={<PlatformServiceIcon slug="audit" className="size-6 shrink-0 text-indigo-600 dark:text-indigo-300" />}
      status={service ? <StatusChip status={service.status} /> : undefined}
    >
      <div className="mt-6">
        {/* `useSearchParams()` needs a Suspense boundary, the same as every other page that reads `?module=`. */}
        <Suspense fallback={null}>
          <AuditLogFromAddress />
        </Suspense>
      </div>
    </PlatformShell>
  )
}

/** Reads the address once per module view: another `?module=` or `?section=` is another screen, with its own filters. */
function AuditLogFromAddress() {
  const searchParams = useSearchParams()
  const initial = useMemo(() => initialFiltersFromUrl(searchParams), [searchParams])

  return <AuditLogScreen key={`${initial.scope}|${initial.section}`} initial={initial} />
}

function AuditLogScreen({ initial }: { initial: AuditFilters }) {
  const access = usePlatformServicesAccess()
  const router = useRouter()
  const pathname = usePathname()
  const [picked, setPicked] = useState<TabKey | null>(null)
  const [logFilters, setLogFilters] = useState<AuditFilters>(initial)

  // "All modules" leaves the module view, so the address must say so as well: with `?module=task` left in it, a refresh or a shared link would bring the module view back.
  const changeLogFilters = (next: AuditFilters) => {
    setLogFilters(next)

    if (initial.scope !== '' && next.scope === '') router.replace(pathname)
  }
  const [mineFilters, setMineFilters] = useState<AuditFilters>(EMPTY_FILTERS)

  // The module and action lists are the Audit right's to read; asking without it would only collect a refusal.
  const facets = useAuditFacets(access.audit)

  const tabs = useMemo<TabDef<TabKey>[]>(
    () => [
      ...(access.audit ? [{ id: 'log' as const, label: 'Audit log' }] : []),
      { id: 'mine' as const, label: 'My activity' },
      ...(access.eventBus ? [{ id: 'pipeline' as const, label: 'Pipeline' }] : []),
    ],
    [access.audit, access.eventBus],
  )

  // Until the rights are known the tabs would flash from one set to another, so there is a skeleton instead.
  if (access.loading) {
    return (
      <div role="status" aria-label="Loading" className="space-y-6">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  const active = tabs.find((tab) => tab.id === picked)?.id ?? tabs[0].id

  return (
    <div className="space-y-6">
      <TabStrip base={BASE} label="Audit log views" tabs={tabs} active={active} onChange={setPicked} />

      <div role="tabpanel" id={panelId(BASE, active)} aria-labelledby={tabId(BASE, active)}>
        {active === 'log' && (
          <AuditPanel key="log" kind="events" filters={logFilters} onFiltersChange={changeLogFilters} facets={facets} hasAuditRight />
        )}

        {active === 'mine' && (
          <AuditPanel
            key="mine"
            kind="mine"
            filters={mineFilters}
            onFiltersChange={setMineFilters}
            facets={facets}
            hasAuditRight={access.audit}
          />
        )}

        {active === 'pipeline' && access.eventBus && (
          <div key="pipeline">
            <p className="text-sm text-muted-foreground">
              The event store behind the log: what was recorded, who consumed it, and what failed.
            </p>
            <EventBusConsole className="mt-6 space-y-4" />
          </div>
        )}
      </div>
    </div>
  )
}
