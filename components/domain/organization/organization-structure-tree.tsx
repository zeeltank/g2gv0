'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Folder,
  Globe,
  Loader2,
  MapPin,
  Users,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { ApiError } from '@/services/core'
import {
  orgStructureService,
  type OrgStructureDepartment,
} from '@/services/organization/structure'

type DeptTreeNode = OrgStructureDepartment & { children: DeptTreeNode[] }

/**
 * Build a nested department tree inside one scope (a center or institute-wide).
 *
 * By rule R4, a centered department may sit under an institute-wide parent, so its
 * `parent_id` points outside that center's `departments[]` array. Promote any node
 * whose parent is absent from `departments[]` to top-level under that center rather
 * than dropping it.
 */
function buildDepartmentTree(departments: OrgStructureDepartment[]): DeptTreeNode[] {
  const byId = new Map<number, DeptTreeNode>()
  for (const dept of departments) {
    byId.set(dept.id, { ...dept, children: [] })
  }
  const roots: DeptTreeNode[] = []
  for (const dept of departments) {
    const node = byId.get(dept.id)!
    const parent = dept.parent_id > 0 ? byId.get(dept.parent_id) : undefined
    if (parent && parent.id !== node.id) {
      parent.children.push(node)
    } else {
      roots.push(node)
    }
  }
  return roots
}

function DepartmentBranch({
  node,
  depth = 0,
}: {
  node: DeptTreeNode
  depth?: number
}) {
  return (
    <li>
      <div
        className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50"
        style={{ paddingLeft: 8 + depth * 18 }}
      >
        <span className="flex min-w-0 items-center gap-2 text-foreground">
          <Folder className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate font-medium">{node.name}</span>
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {node.employees_count} people
        </span>
      </div>
      {node.children.length > 0 && (
        <ul className="space-y-0.5">
          {node.children.map((child) => (
            <DepartmentBranch key={child.id} node={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

export function OrganizationStructureTree() {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  const ready = isLaravelContextReady(context)
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())

  const structureQuery = useQuery({
    queryKey: ['organization-structure', context.token, context.subInstituteId],
    queryFn: () => orgStructureService.get(context),
    enabled: ready,
    staleTime: 30_000,
    retry: false,
  })

  function toggle(key: string) {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  if (structureQuery.isPending) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card p-10 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
        Loading organization structure...
      </div>
    )
  }

  if (structureQuery.isError) {
    const err = structureQuery.error
    const message =
      err instanceof ApiError && err.status === 403
        ? err.message || 'Organization structure is only available to HR and administrators.'
        : err instanceof Error
          ? err.message
          : 'Failed to load organization structure.'
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-destructive">
        {message}
      </div>
    )
  }

  const data = structureQuery.data?.data
  if (!data) return null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Building2 className="size-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              {data.organization?.name || 'Organization Structure'}
            </h2>
            <p className="text-xs text-muted-foreground">
              Organization → Institutes → Centers → Departments
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {data.institutes.map((inst) => {
          const instKey = `inst:${inst.id}`
          const instOpen = !collapsed.has(instKey)
          const wideKey = `wide:${inst.id}`
          const wideOpen = !collapsed.has(wideKey)
          const wideTree = buildDepartmentTree(inst.institute_wide.departments)
          const showWide =
            inst.institute_wide.departments_count > 0 || inst.institute_wide.employees_count > 0

          return (
            <Card key={inst.id} className="rounded-xl">
              <CardContent className="p-4">
                <button
                  type="button"
                  onClick={() => toggle(instKey)}
                  aria-expanded={instOpen}
                  className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/50"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {instOpen ? (
                      <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    )}
                    <Building2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate font-semibold text-foreground">{inst.name}</span>
                    {inst.short_code && (
                      <span className="text-xs font-mono text-muted-foreground">
                        {inst.short_code}
                      </span>
                    )}
                    {inst.is_parent && <Badge variant="secondary">Group HQ</Badge>}
                    {inst.is_current && <Badge variant="success">Current</Badge>}
                  </span>
                  <span className="shrink-0 text-xs font-medium text-muted-foreground">
                    {inst.employees_count} people
                  </span>
                </button>

                {instOpen && (
                  <div className="mt-2 space-y-2 border-l border-border pl-4 ml-4">
                    {inst.centers.map((center) => {
                      const centerKey = `center:${inst.id}:${center.id}`
                      const centerOpen = !collapsed.has(centerKey)
                      const centerTree = buildDepartmentTree(center.departments)

                      return (
                        <div key={center.id} className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                          <button
                            type="button"
                            onClick={() => toggle(centerKey)}
                            aria-expanded={centerOpen}
                            className="flex w-full items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-muted/50"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              {centerOpen ? (
                                <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                              ) : (
                                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                              )}
                              <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                              <span className="truncate text-sm font-semibold text-foreground">
                                {center.name}
                              </span>
                              {center.code && (
                                <span className="text-xs font-mono text-muted-foreground">
                                  {center.code}
                                </span>
                              )}
                              {center.status === 0 && <Badge variant="muted">Inactive</Badge>}
                            </span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {center.departments_count} department{center.departments_count === 1 ? '' : 's'} ·{' '}
                              {center.employees_count} people
                            </span>
                          </button>

                          {centerOpen && (
                            <div className="mt-1.5 pl-4">
                              {centerTree.length === 0 ? (
                                <p className="px-2 py-1 text-xs text-muted-foreground">
                                  No departments in this center.
                                </p>
                              ) : (
                                <ul className="space-y-0.5">
                                  {centerTree.map((dept) => (
                                    <DepartmentBranch key={dept.id} node={dept} />
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}

                    {showWide && (
                      <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                        <button
                          type="button"
                          onClick={() => toggle(wideKey)}
                          aria-expanded={wideOpen}
                          className="flex w-full items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-muted/50"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            {wideOpen ? (
                              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                            )}
                            <Globe className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span className="truncate text-sm font-semibold text-foreground">
                              Institute-wide
                            </span>
                          </span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {inst.institute_wide.departments_count} department{inst.institute_wide.departments_count === 1 ? '' : 's'} ·{' '}
                            {inst.institute_wide.employees_count} people
                          </span>
                        </button>

                        {wideOpen && wideTree.length > 0 && (
                          <ul className="mt-1.5 space-y-0.5 pl-4">
                            {wideTree.map((dept) => (
                              <DepartmentBranch key={dept.id} node={dept} />
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {inst.unassigned_employees > 0 && (
                      <div className="flex items-center justify-between rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
                        <span className="flex items-center gap-2">
                          <Users className="size-3.5 shrink-0" aria-hidden="true" />
                          <span>No center: {inst.unassigned_employees} people</span>
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
