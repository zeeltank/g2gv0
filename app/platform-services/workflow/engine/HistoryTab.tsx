'use client'

/**
 * The History tab of the Workflows page: every run of the workflows this person may see, newest first, a heading for each day of the organisation's calendar. Its filters (the
 * outcome, one workflow, a quick range) are kept in the address, so a link such as "See it in Run history" on a workflow opens the tab already filtered to it.
 *
 * Only puts the pieces together (components/domain/automation/panel/HistoryView). Needs a Suspense boundary above it; the page has one.
 */

import { useUrlHistoryFilters } from '@/components/domain/automation/panel/use-filters'
import { HistoryView } from '@/components/domain/automation/panel/HistoryView'
import type { DecentralizedModuleKey } from '@/lib/platform/access-links'

export function HistoryTab({ moduleKey }: { moduleKey: DecentralizedModuleKey | null }) {
  const control = useUrlHistoryFilters()

  return <HistoryView module={moduleKey} control={control} />
}
