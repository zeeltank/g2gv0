'use client'

import { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Loader2, MapPin } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { StatusBadge } from '@/components/ui/status-badge'
import { useAuth } from '@/components/auth/gtg-auth'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { CENTERS_ACCESS_LINK } from '@/lib/gtg-navigation'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { centerService } from '@/services/organization/centers'

export function CentersSummary() {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  const ready = isLaravelContextReady(context)
  const router = useRouter()
  const { resolveAccessLink } = useSidebarNavigation()

  const centersQuery = useQuery({
    queryKey: ['org-centers', context.token, context.subInstituteId],
    queryFn: () => centerService.list(context),
    enabled: ready,
    staleTime: 30_000,
    retry: false,
  })

  const centers = useMemo(() => centersQuery.data?.data ?? [], [centersQuery.data])
  const activeCount = useMemo(() => centers.filter((c) => c.status === 1).length, [centers])
  const totalDepartments = useMemo(
    () => centers.reduce((sum, c) => sum + (c.departments_count ?? 0), 0),
    [centers],
  )
  const totalEmployees = useMemo(
    () => centers.reduce((sum, c) => sum + (c.employees_count ?? 0), 0),
    [centers],
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Centers</h2>
          <p className="text-sm text-muted-foreground">
            Branches and locations inside this institute.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => router.push(resolveAccessLink(CENTERS_ACCESS_LINK))}
        >
          Manage centers
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Button>
      </div>

      {centersQuery.isPending && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card p-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
          Loading centers...
        </div>
      )}

      {centersQuery.isError && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
          {centersQuery.error instanceof Error ? centersQuery.error.message : 'Failed to load centers.'}
        </div>
      )}

      {centersQuery.isSuccess && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="rounded-xl">
              <CardContent className="p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Centers
                </p>
                <p className="mt-1 text-2xl font-bold text-foreground">{centers.length}</p>
                <p className="text-xs text-muted-foreground">
                  {activeCount} active · {centers.length - activeCount} inactive
                </p>
              </CardContent>
            </Card>
            <Card className="rounded-xl">
              <CardContent className="p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Centered Departments
                </p>
                <p className="mt-1 text-2xl font-bold text-foreground">{totalDepartments}</p>
                <p className="text-xs text-muted-foreground">Across all centers</p>
              </CardContent>
            </Card>
            <Card className="rounded-xl">
              <CardContent className="p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Centered People
                </p>
                <p className="mt-1 text-2xl font-bold text-foreground">{totalEmployees}</p>
                <p className="text-xs text-muted-foreground">Active employees assigned to centers</p>
              </CardContent>
            </Card>
          </div>

          {centers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
              No centers added yet. Use Manage centers to create your first center.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {centers.map((center) => (
                <Card key={center.id} className="rounded-xl">
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <MapPin className="size-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{center.name}</p>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            {center.code && (
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {center.code}
                              </Badge>
                            )}
                            {center.city && <span>{center.city}</span>}
                          </div>
                        </div>
                      </div>
                      <StatusBadge
                        status={center.status === 1 ? 'Active' : 'Inactive'}
                        size="sm"
                      />
                    </div>

                    <div className="flex items-center justify-between border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
                      <span>{center.departments_count ?? 0} departments</span>
                      <span>{center.employees_count ?? 0} people</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
