'use client'

import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { useFrameworkDefaultLevels } from '@/hooks/use-framework-default-levels'
import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import {
  READ_ONLY_NOTE,
  levelOptions,
  levelToValue,
  summaryLine,
  valueToLevel,
  type DefaultLevelMember,
} from '@/lib/competency/framework-default-levels'
import { cn } from '@/lib/utils'

export interface FrameworkDefaultLevelsProps {
  frameworkId: number
  /** The framework's members as the Framework Structure tab lists them: each carries its saved default level (`framework_target`). */
  members: DefaultLevelMember[]
  /** Called once after a save that kept at least one level, so the screen that listed the members can read them again. */
  onSaved?: () => void
}

/**
 * The default level of each member of the selected framework, on the Framework Structure tab (P1, 7 Dec 2026; owner decision 4).
 *
 * A small level control per member - 1 to 5 in the organisation's own words, or "No default" - with a Save and an Undo like the group weights panel. Choosing only changes a draft; Save sends the changed
 * members through the framework's existing items route. This is what "Use for a role" proposes when a role adopts the framework, so a member with no default is offered to nobody. Read-only for
 * somebody who may not change it (the server's add lock stays the authority and its sentence is shown if it refuses).
 */
export function FrameworkDefaultLevels({ frameworkId, members, onSaved }: FrameworkDefaultLevelsProps) {
  const names = useProficiencyNames()
  const { draft, changes, canEdit, saving, message, error, setLevel, save, undo } = useFrameworkDefaultLevels(frameworkId, members, onSaved)

  if (members.length === 0) return null

  const options = levelOptions(names)
  const disabled = !canEdit || saving

  return (
    <section aria-label="Default level of each competency" className="mt-6 flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-background p-4" data-testid="default-levels">
      <div>
        <h4 className="text-sm font-bold text-foreground">Default level of each competency</h4>
        <p className="mt-1 text-xs text-muted-foreground">
          When a role uses this framework, each competency is added at the level set here. A competency with no default level is not added.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        {members.map((member) => (
          <div key={member.competency_id} className="flex min-w-0 flex-col gap-2 rounded-lg border border-border/60 p-2.5 sm:flex-row sm:items-center" data-testid={`default-level-row-${member.competency_id}`}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">{member.name}</p>
              {member.code && <p className="text-xs text-muted-foreground">{member.code}</p>}
            </div>
            <div className="w-full sm:w-64">
              <Select
                value={levelToValue(draft[member.competency_id] ?? null)}
                onChange={(value) => setLevel(member.competency_id, valueToLevel(value))}
                options={options}
                disabled={disabled}
                aria-label={`Default level for ${member.name}`}
                className="h-9 bg-background"
              />
            </div>
          </div>
        ))}
      </div>

      {canEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={disabled || changes.length === 0} onClick={() => void save()} className="h-9 font-semibold" data-testid="default-levels-save">
            {saving ? 'Saving...' : 'Save default levels'}
          </Button>
          <Button variant="outline" disabled={disabled || changes.length === 0} onClick={undo} className="h-9 font-semibold" data-testid="default-levels-undo">
            Undo changes
          </Button>
          <span className="text-xs text-muted-foreground" data-testid="default-levels-summary">{summaryLine(changes.length)}</span>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground" data-testid="default-levels-read-only">{READ_ONLY_NOTE}</p>
      )}

      {(message || error) && (
        <p
          role={error ? 'alert' : 'status'}
          className={cn('rounded-lg border px-3 py-2 text-xs font-medium', error ? 'border-destructive/30 bg-destructive/5 text-destructive' : 'border-border bg-muted/40 text-foreground')}
          data-testid={error ? 'default-levels-error' : 'default-levels-message'}
        >
          {error ?? message}
        </p>
      )}
    </section>
  )
}
