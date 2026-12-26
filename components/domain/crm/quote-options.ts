'use client'

/** Shared "pick a quote" option list - the Sales Order list view's "Create from Quote" entry point. A quote that already has its order is not offered (one order per quote). */

import { useEffect, useState } from 'react'
import { fetchAllPages } from '@/lib/crm/fetch-all'
import { isLaravelContextReady, type LaravelContext } from '@/lib/laravel-context'
import { crmService } from '@/services/crm'
import type { CrmQuote } from '@/types/crm'

export function useQuoteOptions(context: LaravelContext, enabled: boolean): CrmQuote[] {
  const [quotes, setQuotes] = useState<CrmQuote[]>([])

  useEffect(() => {
    if (!enabled || !isLaravelContextReady(context)) return
    let active = true

    fetchAllPages((page, perPage) => crmService.getQuotes(context, { page, perPage, sortBy: 'subject', sortDir: 'asc', withoutOrder: true }))
      .then((items) => { if (active) setQuotes(items) })
      .catch(() => { /* the picker still works empty */ })

    return () => { active = false }
  }, [context, enabled])

  return quotes
}
