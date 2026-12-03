'use client'

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Building2, Loader2 } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { ApiError } from '@/services/core'
import { orgStructureService } from '@/services/organization/structure'
import { OrganizationStructureGraph } from './organization-structure-graph'

export function OrganizationStructureTree() {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  const ready = isLaravelContextReady(context)
  const structureQuery = useQuery({ queryKey: ['organization-structure', context.token, context.subInstituteId], queryFn: () => orgStructureService.get(context), enabled: ready, staleTime: 30_000, retry: false })

  if (structureQuery.isPending) return <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card p-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />Loading organization structure...</div>
  if (structureQuery.isError) {
    const error = structureQuery.error
    const message = error instanceof ApiError && error.status === 403 ? error.message || 'Organization structure is only available to HR and administrators.' : error instanceof Error ? error.message : 'Failed to load organization structure.'
    return <div className="rounded-xl border border-border bg-card p-6 text-sm text-destructive">{message}</div>
  }
  const data = structureQuery.data?.data
  if (!data) return null
  return <div className="space-y-4"><div className="flex items-center gap-2.5"><div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><Building2 className="size-4" aria-hidden="true" /></div><div><h2 className="text-lg font-semibold text-foreground">{data.organization?.name || 'Organization Structure'}</h2><p className="text-xs text-muted-foreground">Organization → Institutes → Centers → Departments → Employees</p></div></div><Card className="rounded-xl p-4"><OrganizationStructureGraph data={data} /></Card></div>
}
