'use client'

import { useCallback, useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { getLaravelContext } from '@/lib/laravel-context'
import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import { roleRequirementsService, type RoleRequirement } from '@/services/competency/role-requirements'

/**
 * WHAT THE ROLE REQUIRES, READ-ONLY, BESIDE THE ROLE YOU CHOSE (Talent round 2, 25 Dec 2026).
 *
 * A template is for a job role, and the exam for it can now stand on the competencies that role requires in Competency Management. So when a role is chosen, the competencies mapped to it
 * and the level each needs are shown here - read from the same list Role Requirements edits (`GET /competency/role-map`), never copied - with a way to open Role Requirements to change
 * them. `requirementsHref` is already resolved against the person's menu: null when their profile cannot open that screen, and then there is only plain text, no link.
 *
 * Every state is its own: loading, a failed read (with Try again, never an empty list), nothing mapped (said so), and the list. Levels are said in the organisation's own words.
 */
export function AssessmentRoleRequirements({
  roleId,
  requirementsHref,
}: {
  roleId: number
  requirementsHref: string | null
}) {
  const names = useProficiencyNames()
  const [requirements, setRequirements] = useState<RoleRequirement[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    // every state is set after an await (react-hooks/set-state-in-effect): the first render already shows "loading" because `requirements` starts null
    void (async () => {
      try {
        const response = await roleRequirementsService.list(getLaravelContext(), roleId)
        if (!current) return
        setRequirements(Array.isArray(response?.data) ? response.data : [])
        setFailed(false)
      } catch {
        if (!current) return
        setRequirements(null)
        setFailed(true)
      }
    })()
    return () => {
      current = false
    }
  }, [roleId, attempt])

  const retry = useCallback(() => {
    setFailed(false)
    setRequirements(null)
    setAttempt((value) => value + 1)
  }, [])

  return (
    <section aria-label="Competencies this role requires" className="flex flex-col gap-2 rounded-md border border-border/60 px-3 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-medium text-foreground">What this role requires</h3>
        {requirementsHref ? (
          <a
            href={requirementsHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Open Role Requirements (new tab)
          </a>
        ) : (
          <span className="text-xs text-muted-foreground">Role Requirements is where these are set.</span>
        )}
      </div>

      {failed ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-card px-3 py-2 text-xs text-foreground">
          The role&rsquo;s requirements could not be loaded.
          <Button type="button" variant="outline" size="sm" onClick={retry}>
            Try again
          </Button>
        </div>
      ) : requirements === null ? (
        <Skeleton className="h-10 w-full" />
      ) : requirements.length === 0 ? (
        <p className="text-xs text-muted-foreground">No competencies are mapped to this role yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border/40">
          {requirements.map((requirement) => {
            const level = Number(requirement.required_proficiency)
            const word = names[level]

            return (
              <li key={requirement.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5 text-xs">
                <span className="text-sm text-foreground">
                  {requirement.competency_name}
                  {requirement.is_mandatory && <span className="ml-2 text-xs text-muted-foreground">Mandatory</span>}
                </span>
                <span className="text-muted-foreground">
                  {level > 0 ? `Needs level ${level}${word ? `, ${word}` : ''}` : 'No level set'}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
