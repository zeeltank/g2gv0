'use client'

/** Shared "pick an organization" option list for Contact forms and the parent-organization picker. */

import { useEffect, useState } from 'react'
import { fetchAllPages } from '@/lib/crm/fetch-all'
import { isLaravelContextReady, type LaravelContext } from '@/lib/laravel-context'
import { crmService } from '@/services/crm'
import type { Organization } from '@/types/crm'

export function useOrganizationOptions(context: LaravelContext, enabled: boolean): Organization[] {
  const [organizations, setOrganizations] = useState<Organization[]>([])

  useEffect(() => {
    if (!enabled || !isLaravelContextReady(context)) return
    let active = true

    fetchAllPages((page, perPage) => crmService.getOrganizations(context, { page, perPage, sortBy: 'name', sortDir: 'asc' }))
      .then((items) => { if (active) setOrganizations(items) })
      .catch(() => { /* the form still works with an empty picker */ })

    return () => { active = false }
  }, [context, enabled])

  return organizations
}
