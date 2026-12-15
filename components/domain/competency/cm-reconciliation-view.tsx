'use client'

import { useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/error-state'
import { EmptyState } from '@/components/ui/empty-state'
import type { Reconciliation, ReconciliationMeta } from '@/services/competency/studio'

/**
 * RECONCILIATION - the broken links between frameworks and roles, as rows (QF16, 5 Dec 2026; owner point 17).
 *
 * Pulled out of cm-framework-mapping.tsx as a props-only view so it can be tested with data the real tenants do not have (tenant 7 has 2,251 rows in one list).
 *
 * What was wrong on screen:
 *   - each list was cut at 50 rows and only the last one said so, so "50" looked like "all" (tenant 7: 50 of 2,251);
 *   - no row led anywhere, although two of the four lists are fixed in Role Requirements;
 *   - the "no framework" list told people to file the competency under a framework, which does not clear it: the check looks for a framework TARGET row, and no screen
 *     adds one (the only server code that does is the Add-target endpoint, which nothing in the app calls, plus Clone and a seeder).
 *
 * Every list now says how many rows it has, shows 50 at a time with a "Show more" button, and says in a sentence what clears a row today - or that nothing on a screen can.
 */
export const PAGE_SIZE = 50

type ListKey = 'not_applied' | 'contradicts' | 'no_framework' | 'orphan_targets'

export interface ReconciliationViewProps {
  loading: boolean
  error: string | null
  onRetry: () => void
  data: Reconciliation | null
  meta: ReconciliationMeta | null
  /** Opens the Role Requirements tab on this role. */
  onOpenRoleRequirements: (roleId: number) => void
  /** Opens the Competency Library (where a competency's framework is set). */
  onOpenCompetencyLibrary: () => void
  /**
   * FO9: opens the "Use for a role" dialog for this framework and role. Absent for people who are not offered it and against a back end that has no adoption routes; the
   * "not applied" rows then show no button, exactly as before.
   */
  onAdoptFramework?: (frameworkId: number, frameworkName: string, roleId: number) => void
}

/** FO9: the back end sends `meta.source` once the lists read the competency's own filing. Without it the older wording is the true one, so it stays. */
const CANONICAL_SOURCE = 'competency.framework_id'

const NO_FRAMEWORK_REASON: Record<string, string> = {
  not_filed: 'Filed under no framework',
  framework_missing: 'Its framework is gone',
  competency_missing: 'Competency missing',
}

const fmt = (n: number) => n.toLocaleString('en-US')

function Section<T>({
  listKey, title, intro, clear, rows, total, limit, onMore, renderRow, action,
}: {
  listKey: ListKey
  title: string
  intro: ReactNode
  clear: ReactNode
  rows: T[]
  total: number
  limit: number
  onMore: () => void
  renderRow: (row: T, index: number) => ReactNode
  action?: ReactNode
}) {
  if (rows.length === 0) return null
  const shown = Math.min(limit, rows.length)
  const remaining = rows.length - shown
  return (
    <div data-testid={`recon-${listKey}`}>
      <div className="flex items-start justify-between gap-3 mb-2">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        {action}
      </div>
      <p className="text-xs text-muted-foreground mb-2">{intro}</p>
      <p className="text-xs text-foreground mb-3" data-testid={`recon-${listKey}-clear`}>{clear}</p>
      <div className="flex flex-col gap-1.5">{rows.slice(0, shown).map(renderRow)}</div>
      {total > PAGE_SIZE && (
        <div className="mt-2 flex items-center gap-3">
          <p className="text-xs text-muted-foreground tabular-nums" data-testid={`recon-${listKey}-count`}>
            {remaining > 0 ? `Showing ${fmt(shown)} of ${fmt(total)}` : `Showing all ${fmt(total)}`}
          </p>
          {remaining > 0 && (
            <Button variant="outline" size="sm" onClick={onMore}>
              Show {fmt(Math.min(PAGE_SIZE, remaining))} more
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

export function CmReconciliationView({ loading, error, onRetry, data, meta, onOpenRoleRequirements, onOpenCompetencyLibrary, onAdoptFramework }: ReconciliationViewProps) {
  // FO9 (DEC3 = A): once the lists read the competency's own filing, a "no framework" row IS cleared by filing the competency, and a "not applied" row by adopting the framework.
  const canonical = meta?.source === CANONICAL_SOURCE
  const [limits, setLimits] = useState<Record<ListKey, number>>({
    not_applied: PAGE_SIZE, contradicts: PAGE_SIZE, no_framework: PAGE_SIZE, orphan_targets: PAGE_SIZE,
  })
  const more = (key: ListKey) => () => setLimits((l) => ({ ...l, [key]: l[key] + PAGE_SIZE }))

  if (loading) {
    return (
      <div role="status" aria-label="Checking frameworks and roles…" className="space-y-3 p-2">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full rounded-xl" />)}
      </div>
    )
  }
  if (error) return <ErrorState title="Couldn't load the mismatches" description={error} retry={onRetry} className="m-6" />
  if (meta?.clean) {
    return (
      <EmptyState
        icon={<Check className="w-10 h-10" />}
        title="Frameworks and roles agree"
        description="Every framework competency is required by the role it applies to, every role requirement is backed by a framework, and no targets contradict each other."
      />
    )
  }

  const count = (key: ListKey) => meta?.[key] ?? data?.[key]?.length ?? 0
  const openRole = (roleId: number, role: string | null) => (
    <Button
      variant="outline"
      size="sm"
      className="shrink-0"
      aria-label={`Open role requirements for ${role ?? `role ${roleId}`}`}
      onClick={() => onOpenRoleRequirements(roleId)}
    >
      Open role requirements
    </Button>
  )

  return (
    <div className="flex flex-col gap-6">
      {/* Plain names (15 Dec 2026): "Not applied", "Contradicts" and "Orphan targets" read as database words. The four lists keep their keys and their testids. */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {([
          ['Missing from the role', count('not_applied'), 'The framework expects it; the role does not require it'],
          ['No framework', count('no_framework'), canonical ? 'A role requirement whose competency is filed under no framework' : 'A role target no framework target backs'],
          ['Different level', count('contradicts'), 'Role target differs from the framework default'],
          ['Unclaimed targets', count('orphan_targets'), 'Target rows the competency does not claim'],
        ] as [string, number, string][]).map(([label, n, hint]) => (
          <div key={label} className="rounded-xl border border-border bg-background p-3" title={hint}>
            <p className="text-2xl font-semibold text-foreground tabular-nums">{fmt(n)}</p>
            <p className="text-xs font-medium text-muted-foreground mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      <Section
        listKey="not_applied"
        title="Framework expects it, the role does not require it"
        intro="Gap analysis will never test for these, so the role looks compliant when it is not."
        clear={canonical && onAdoptFramework
          ? "To clear a row: use the framework for that role (it adds the competencies that carry a default level), or open the role's requirements and add the competency yourself. A row marked 'No default level' needs its level chosen in the role's requirements."
          : "To clear a row: open the role's requirements and add the competency."}
        rows={data?.not_applied ?? []}
        total={count('not_applied')}
        limit={limits.not_applied}
        onMore={more('not_applied')}
        renderRow={(r, i) => (
          <div key={`na-${i}`} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2">
            <span className="text-sm text-foreground truncate">
              <span className="font-semibold">{r.jobrole ?? `Role #${r.jobrole_id}`}</span>
              <span className="text-muted-foreground"> needs </span>
              <span className="font-semibold">{r.competency_name ?? `Competency #${r.competency_id}`}</span>
            </span>
            <span className="flex items-center gap-2 shrink-0">
              <StatusBadge variant="warning" label={r.framework_target ? `Framework L${r.framework_target}` : canonical ? 'No default level' : 'No target'} size="sm" />
              {canonical && onAdoptFramework && r.framework_target ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  aria-label={`Use ${r.framework_name ?? `framework ${r.framework_id}`} for ${r.jobrole ?? `role ${r.jobrole_id}`}`}
                  data-testid={`recon-adopt-${r.framework_id}-${r.jobrole_id}-${r.competency_id}`}
                  onClick={() => onAdoptFramework(r.framework_id, r.framework_name ?? `Framework ${r.framework_id}`, r.jobrole_id)}
                >
                  Use framework
                </Button>
              ) : null}
              {openRole(r.jobrole_id, r.jobrole)}
            </span>
          </div>
        )}
      />

      <Section
        listKey="contradicts"
        title="Role level differs from its framework"
        intro="Legitimate as a deliberate override, but it should be a choice somebody made, not a divergence nobody noticed."
        clear="To clear a row: set the role's level to the framework's level. A deliberate override stays listed, because there is nowhere to mark it as accepted yet."
        rows={data?.contradicts ?? []}
        total={count('contradicts')}
        limit={limits.contradicts}
        onMore={more('contradicts')}
        renderRow={(r, i) => (
          <div key={`co-${i}`} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2">
            <span className="text-sm text-foreground truncate">
              <span className="font-semibold">{r.jobrole ?? `Role #${r.jobrole_id}`}</span>
              <span className="text-muted-foreground"> · </span>
              <span className="font-semibold">{r.competency_name ?? `Competency #${r.competency_id}`}</span>
            </span>
            <span className="flex items-center gap-2 shrink-0">
              <StatusBadge variant="default" label={`Framework L${r.framework_target}`} size="sm" />
              <StatusBadge variant="processing" label={`Role L${r.role_target}`} size="sm" />
              {openRole(r.jobrole_id, r.jobrole)}
            </span>
          </div>
        )}
      />

      <Section
        listKey="no_framework"
        title="Role requirement with no framework behind it"
        intro={canonical
          ? 'A requirement whose competency is filed under no framework, so nobody can trace it to a written standard.'
          : 'A requirement that no framework target backs, so nobody can trace it to a written standard.'}
        clear={canonical
          ? "To clear a row: open the competency in the Competency Library and file it under a framework. A competency whose framework is gone, or that no longer exists, is filed again or removed from the role's requirements."
          : "These rows cannot be cleared from a screen yet: no screen adds a competency to a framework's targets, and filing the competency under a framework in the Competency Library does not add one. Use the list to review each requirement."}
        rows={data?.no_framework ?? []}
        total={count('no_framework')}
        limit={limits.no_framework}
        onMore={more('no_framework')}
        action={canonical ? <Button variant="outline" size="sm" className="shrink-0" onClick={onOpenCompetencyLibrary}>Open competency library</Button> : undefined}
        renderRow={(r, i) => (
          <div key={`nf-${i}`} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2">
            <span className="text-sm text-foreground truncate">
              <span className="font-semibold">{r.jobrole ?? `Role #${r.jobrole_id}`}</span>
              <span className="text-muted-foreground"> needs </span>
              <span className="font-semibold">{r.competency_name ?? `Competency #${r.competency_id}`}</span>
            </span>
            <span className="flex items-center gap-2 shrink-0">
              {canonical && r.reason && NO_FRAMEWORK_REASON[r.reason] ? <StatusBadge variant="warning" label={NO_FRAMEWORK_REASON[r.reason]} size="sm" /> : null}
              <StatusBadge variant="processing" label={r.role_target ? `L${r.role_target}` : 'No level'} size="sm" />
              {openRole(r.jobrole_id, r.jobrole)}
            </span>
          </div>
        )}
      />

      <Section
        listKey="orphan_targets"
        title="Targets the competency does not claim"
        intro={
          <>
            A competency belongs to exactly one framework, the one on the competency itself. These target rows name a different framework, so they are read but never applied.
            Rows marked <span className="font-semibold text-destructive">missing</span> point at a competency that no longer exists at all, which is a different repair.
          </>
        }
        clear="To clear a row: open the competency in the Competency Library and file it under the framework named here. A target row cannot be removed from a screen yet, so if the competency belongs elsewhere, or is missing, the row stays listed."
        rows={data?.orphan_targets ?? []}
        total={count('orphan_targets')}
        limit={limits.orphan_targets}
        onMore={more('orphan_targets')}
        action={<Button variant="outline" size="sm" className="shrink-0" onClick={onOpenCompetencyLibrary}>Open competency library</Button>}
        renderRow={(r, i) => (
          <div key={`ot-${i}`} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2">
            <span className="text-sm text-foreground truncate">
              <span className="font-semibold">{r.framework_name ?? `Framework #${r.framework_id}`}</span>
              <span className="text-muted-foreground"> claims </span>
              <span className="font-semibold">{r.competency_name ?? `Competency #${r.competency_id}`}</span>
            </span>
            {r.competency_missing ? (
              <StatusBadge variant="error" label="Competency missing" size="sm" />
            ) : (
              <StatusBadge variant="warning" label={r.competency_filed_under ? `Filed under #${r.competency_filed_under}` : 'Filed under nothing'} size="sm" />
            )}
          </div>
        )}
      />
    </div>
  )
}
