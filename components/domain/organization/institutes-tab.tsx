'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Building2, ExternalLink, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useAuth } from '@/hooks/use-auth'
import { useGroupMe } from '@/hooks/use-group-me'
import { isLaravelContextReady } from '@/lib/laravel-context'
import { describeGroupError, groupService, type GroupInstitute } from '@/services/group'
import { orgStructureService, type OrgStructureInstitute } from '@/services/organization/structure'

export function InstitutesTab() {
  const { applySwitchedSession } = useAuth()
  const { context } = useGroupMe()
  const ready = isLaravelContextReady(context)

  const [pendingId, setPendingId] = useState<number | null>(null)
  const [switchError, setSwitchError] = useState<string | null>(null)

  const institutesQuery = useQuery({
    queryKey: ['group-institutes', context.token, context.subInstituteId],
    queryFn: () => groupService.institutes(),
    enabled: ready,
    staleTime: 60_000,
    retry: false,
  })

  const structureQuery = useQuery({
    queryKey: ['organization-structure', context.token, context.subInstituteId],
    queryFn: () => orgStructureService.get(context),
    enabled: ready,
    staleTime: 60_000,
    retry: false,
  })

  const rows = useMemo(() => {
    const parent = institutesQuery.data?.parent ?? null
    const branches = institutesQuery.data?.institutes ?? []
    return parent ? [parent, ...branches] : branches
  }, [institutesQuery.data])

  const structureById = useMemo(() => {
    const map = new Map<number, OrgStructureInstitute>()
    for (const inst of structureQuery.data?.data?.institutes ?? []) {
      map.set(inst.id, inst)
    }
    return map
  }, [structureQuery.data])

  async function openInstitute(target: GroupInstitute) {
    if (pendingId !== null || target.is_current || !target.term_open) return

    setSwitchError(null)
    setPendingId(target.id)
    try {
      const response = target.is_parent
        ? await groupService.returnToGroup()
        : await groupService.switchTo(target.id)
      applySwitchedSession(response)
    } catch (caught) {
      setSwitchError(describeGroupError(caught))
      setPendingId(null)
    }
  }

  if (institutesQuery.isPending) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card p-10 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
        Loading institutes...
      </div>
    )
  }

  if (institutesQuery.isError) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
        {describeGroupError(institutesQuery.error, 'Could not load institutes.')}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Institutes</h2>
          <p className="text-sm text-muted-foreground">
            Branches in this organization. Open an institute to manage its centers, departments, and people.
          </p>
        </div>
      </div>

      {switchError && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {switchError}
        </div>
      )}

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
          No institutes found in this group.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((inst) => {
            const struct = structureById.get(inst.id)
            const centersCount = struct ? struct.centers.length : null
            const departmentsCount = struct
              ? struct.centers.reduce((sum, center) => sum + center.departments_count, 0) +
                struct.institute_wide.departments_count
              : null
            const employeesCount = struct ? struct.employees_count : null
            const termEnded = !inst.term_open && !inst.is_current
            const isPending = pendingId === inst.id

            return (
              <Card key={inst.id} className="rounded-xl">
                <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Building2 className="size-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-semibold text-foreground">
                            {inst.name || `Institute #${inst.id}`}
                          </h3>
                          {inst.short_code && (
                            <p className="text-xs font-mono text-muted-foreground">{inst.short_code}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-1">
                        {inst.is_parent && <Badge variant="secondary">Group HQ</Badge>}
                        {inst.is_current && <Badge variant="success">Current</Badge>}
                        {termEnded && <Badge variant="warning">Term ended</Badge>}
                      </div>
                    </div>

                    <dl className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-muted/30 p-3 text-center">
                      <div>
                        <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                          Centers
                        </dt>
                        <dd className="mt-0.5 text-sm font-semibold text-foreground">
                          {centersCount ?? '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                          Departments
                        </dt>
                        <dd className="mt-0.5 text-sm font-semibold text-foreground">
                          {departmentsCount ?? '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                          People
                        </dt>
                        <dd className="mt-0.5 text-sm font-semibold text-foreground">
                          {employeesCount ?? '—'}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <Button
                    type="button"
                    variant={inst.is_current ? 'secondary' : 'outline'}
                    size="sm"
                    disabled={inst.is_current || termEnded || pendingId !== null}
                    onClick={() => void openInstitute(inst)}
                    className="w-full"
                  >
                    {isPending ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        Opening...
                      </>
                    ) : inst.is_current ? (
                      'Current institute'
                    ) : (
                      <>
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                        Open
                      </>
                    )}
                  </Button>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
