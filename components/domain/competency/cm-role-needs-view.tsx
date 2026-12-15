'use client'

import type { ReactNode } from 'react'
import { StatusBadge } from '@/components/ui/status-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { NEEDS_KINDS, type Needs, type NeedsItem, type NeedsItemCompetency } from '@/services/competency/role-needs'

/**
 * WHAT THIS ROLE NEEDS / WHAT THIS TASK NEEDS - the read-only breakdown by Knowledge, Ability, Skill, Behaviour and Attitude (FO6, 5 Dec 2026; owner point 7, decision DEC2).
 *
 * Props-only, like cm-reconciliation-view, so it can be rendered with the real tenant-6 shape and with cases the data does not have today (an item shared by two competencies).
 * It is shown INSIDE the Role Requirements panel (when a role is chosen) and the Task Competencies panel (when a task is open); it adds no screen and no menu row.
 *
 * What it promises, and the tests pin:
 *   - the five kinds always appear, in the owner's order, each with its count; a kind with nothing says "None recorded" - never a blank;
 *   - an item shared by two competencies is ONE line that names both, each with the level the role requires of that competency;
 *   - a role with no requirements says so in a sentence instead of five empty boxes; a competency with no items is named; rows that could not be counted are counted aloud;
 *   - a task shows no level (it has none: the role sets it) and says so.
 */
export interface RoleNeedsViewProps {
  scope: 'role' | 'task'
  loading: boolean
  error: string | null
  onRetry: () => void
  data: Needs | null
  /** The five proficiency words of this organisation (QF18): "Level 3 · Applied Expertise". Optional; without it a level reads "Level 3". */
  levelWords?: Record<number, string>
  /** false for a reader who cannot add competencies: the empty-state sentence then does not tell them to add one. Default true. */
  canEdit?: boolean
  /** Replaces the one-line help under the title, for a screen where "save a change above" would point at nothing (the Role Explorer). */
  description?: string
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

function levelLabel(level: number, words?: Record<number, string>) {
  const word = words?.[level]
  return word ? `Level ${level} · ${word}` : `Level ${level}`
}

function CompetencyChip({ c, showLevels, words }: { c: NeedsItemCompetency; showLevels: boolean; words?: Record<number, string> }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs" data-testid="needs-competency">
      <span className="text-muted-foreground">{c.competency_name}</span>
      {showLevels &&
        (c.required_level !== null ? (
          <StatusBadge variant="processing" size="sm" label={levelLabel(c.required_level, words)} />
        ) : (
          <StatusBadge variant="default" size="sm" label="No level set" />
        ))}
    </span>
  )
}

function ItemRow({ item, showLevels, words }: { item: NeedsItem; showLevels: boolean; words?: Record<number, string> }) {
  return (
    <li
      data-testid="needs-item"
      className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 rounded-lg border border-border bg-background px-3 py-2"
    >
      {item.name ? (
        <span className="text-sm text-foreground">{item.name}</span>
      ) : (
        <span className="text-sm italic text-muted-foreground">Unnamed item (no longer in the library)</span>
      )}
      <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
        {item.competencies.map((c) => (
          <CompetencyChip key={c.competency_id} c={c} showLevels={showLevels} words={words} />
        ))}
      </span>
    </li>
  )
}

export function CmRoleNeedsView({ scope, loading, error, onRetry, data, levelWords, canEdit = true, description }: RoleNeedsViewProps) {
  const noun = scope === 'role' ? 'role' : 'task'
  const title = `What this ${noun} needs`

  let body: ReactNode
  if (loading) {
    body = (
      <div className="space-y-2" data-testid="role-needs-loading">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-9 w-full rounded-lg" />
        ))}
      </div>
    )
  } else if (error) {
    body = (
      <div className="text-sm" data-testid="role-needs-error">
        <p className="text-destructive">
          Could not load what this {noun} needs.{' '}
          <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">
            Try again
          </button>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{error}</p>
      </div>
    )
  } else if (!data) {
    return null
  } else if (data.state === 'empty') {
    body = (
      <div className="space-y-1 text-sm" data-testid="role-needs-empty">
        <p className="text-foreground">
          {scope === 'role' ? 'This role has no requirements yet, so there is nothing to break down.' : 'No competency is mapped to this task yet, so there is nothing to break down.'}
          {canEdit &&
            (scope === 'role'
              ? ' Add a competency above and its Knowledge, Ability, Skill, Behaviour and Attitude items will appear here.'
              : ' Add a competency to this task and its Knowledge, Ability, Skill, Behaviour and Attitude items will appear here.')}
        </p>
        {data.not_counted > 0 && <NotCounted n={data.not_counted} scope={scope} />}
      </div>
    )
  } else {
    const { counts, requirements } = data
    const withoutItems = requirements.filter((r) => r.item_count === 0)
    const byKind = new Map(data.groups.map((g) => [g.kind, g]))
    body = (
      <div className="space-y-4">
        <div className="space-y-1 text-sm">
          <p className="text-foreground" data-testid="role-needs-summary">
            {counts.items} {plural(counts.items, 'item', 'items')} from {counts.competencies} {plural(counts.competencies, 'competency', 'competencies')}
            {counts.shared_items > 0 && `, ${counts.shared_items} of them shared by more than one competency`}
          </p>
          {data.not_counted > 0 && <NotCounted n={data.not_counted} scope={scope} />}
          {withoutItems.length > 0 && (
            <p className="text-xs text-muted-foreground" data-testid="role-needs-note-no-items">
              {withoutItems.map((r) => r.competency_name).join(', ')} {plural(withoutItems.length, 'has', 'have')} no items recorded yet.
            </p>
          )}
        </div>

        {NEEDS_KINDS.map(({ kind, label }) => {
          const items = byKind.get(kind)?.items ?? []
          return (
            <div key={kind} data-testid={`needs-group-${kind}`}>
              <h4 className="mb-1.5 flex items-baseline gap-2 text-sm font-bold text-foreground">
                {label}
                <span className="text-xs font-medium tabular-nums text-muted-foreground" data-testid={`needs-group-${kind}-count`}>
                  {items.length}
                </span>
              </h4>
              {items.length === 0 ? (
                <p className="text-sm text-muted-foreground" data-testid={`needs-group-${kind}-none`}>
                  None recorded
                </p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {items.map((item) => (
                    <ItemRow key={item.key} item={item} showLevels={data.levels} words={levelWords} />
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <section data-testid="role-needs" data-scope={scope} aria-label={title} className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <h3 className="text-sm font-bold text-foreground">{title}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {description ??
            (scope === 'role'
              ? 'Worked out from the requirements saved for this role. Read only: save a change above and this follows.'
              : 'Worked out from the competencies saved for this task. Read only. A task has no level of its own: the level comes from the job role.')}
        </p>
      </div>
      {body}
    </section>
  )
}

function NotCounted({ n, scope }: { n: number; scope: 'role' | 'task' }) {
  return (
    <p className="text-xs text-muted-foreground" data-testid="role-needs-note-not-counted">
      {scope === 'role'
        ? `${n} requirement ${plural(n, 'row names a competency', 'rows name a competency')} this organisation does not have, so ${plural(n, 'it is', 'they are')} not counted.`
        : `${n} mapped ${plural(n, 'competency is', 'competencies are')} retired or not in this organisation, so ${plural(n, 'it is', 'they are')} not counted.`}
    </p>
  )
}
