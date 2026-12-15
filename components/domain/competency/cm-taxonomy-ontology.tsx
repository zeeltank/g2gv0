'use client'

/**
 * Role Explorer — what a job role needs.
 *
 * Pick a job role and see the competencies it requires, the level each is needed at, and the Knowledge, Ability, Skill, Behaviour and Attitude items behind them.
 *
 * It reads `GET /competency/role-needs` (RoleNeeds on the server): the same requirements the gap engine measures people against and that Frameworks & Requirements
 * edits. The earlier version of this screen read a separate competency graph (JobRoleGraphController); that graph is filled by its own import, not by the saved
 * requirements, so it could show a role needing something the gap engine never asked for, and the reverse. The component name and the address are unchanged on purpose
 * (the content map and the menu row point at them).
 *
 * Read only. Changes to what a role needs are made in Frameworks & Requirements, and this screen follows them.
 */

import { useEffect, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Network } from 'lucide-react'

import { EmptyState } from '@/components/ui/empty-state'
import { SearchInput } from '@/components/ui/search-input'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { useAuth } from '@/hooks/use-auth'
import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import { useRoleNeeds } from '@/hooks/use-role-needs'
import { getLaravelContext } from '@/lib/laravel-context'
import { competencyLibrariesService, type JobroleRow } from '@/services/competency/libraries'
import type { NeedsRequirement } from '@/services/competency/role-needs'
import { CmRoleNeedsView } from './cm-role-needs-view'

const SEARCH_DELAY_MS = 250

function levelLabel(level: number | null, words: Record<number, string>) {
  if (level === null) return 'No level set'
  const word = words[level]
  return word ? `Level ${level} · ${word}` : `Level ${level}`
}

function roleIdFrom(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null
  const id = Number(value)
  return id > 0 ? id : null
}

function RequirementRow({ requirement, words }: { requirement: NeedsRequirement; words: Record<number, string> }) {
  return (
    <li
      data-testid="explorer-requirement"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5"
    >
      <span className="min-w-0 text-sm text-foreground">{requirement.competency_name}</span>
      <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">{requirement.item_count} {requirement.item_count === 1 ? 'item' : 'items'}</span>
        {requirement.is_mandatory ? <StatusBadge variant="default" size="sm" label="Mandatory" /> : null}
        <StatusBadge variant="processing" size="sm" label={levelLabel(requirement.required_level, words)} />
      </span>
    </li>
  )
}

export function CmTaxonomyOntology() {
  const { user } = useAuth()
  const context = getLaravelContext(user)
  const subInstituteId = context.subInstituteId
  const levelWords = useProficiencyNames()

  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const requestedRole = roleIdFrom(searchParams?.get('role') ?? null)

  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  // The answer is kept with the search it was read for, so "loading" is simply "the last answer is for another search" (no state is set in the effect body itself).
  const [found, setFound] = useState<{ term: string; rows: JobroleRow[] } | null>(null)
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(requestedRole)

  // The address follows the pick (`?role=`), so a refresh or a pasted link lands on the same role. A new address while the screen is open (a link from elsewhere) moves the pick.
  const [seenRequestedRole, setSeenRequestedRole] = useState(requestedRole)
  if (seenRequestedRole !== requestedRole) {
    setSeenRequestedRole(requestedRole)
    setSelectedRoleId(requestedRole)
  }

  const pick = (id: number) => {
    setSelectedRoleId(id)
    const next = new URLSearchParams(searchParams?.toString() ?? '')
    next.set('role', String(id))
    router.replace(`${pathname ?? ''}?${next.toString()}`, { scroll: false })
  }

  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    if (!subInstituteId) return
    let cancelled = false

    competencyLibrariesService
      .list<JobroleRow>(context, 'jobrole', term ? { search: term } : undefined)
      .then((res) => {
        if (!cancelled) setFound({ term, rows: res.data ?? [] })
      })
      .catch(() => {
        if (!cancelled) setFound({ term, rows: [] })
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subInstituteId, term])

  const rolesLoading = found === null || found.term !== term
  const roles = found?.rows ?? []
  const needs = useRoleNeeds(selectedRoleId)
  const subject = needs.data?.subject

  if (!subInstituteId) {
    return (
      <EmptyState
        icon={<Network className="h-8 w-8" aria-hidden="true" />}
        title="No organisation selected"
        description="Roles belong to one organisation, so this screen needs an active session to load."
      />
    )
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Role Explorer</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Pick a job role to see what it needs: the competencies, the level of each, and the knowledge, abilities, skills, behaviours and attitudes behind them.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="border-b border-border p-3">
            <SearchInput
              aria-label="Search job roles"
              name="role-search"
              autoComplete="off"
              spellCheck={false}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search job roles…"
              size="sm"
            />
          </div>

          <div className="max-h-[34rem] divide-y divide-border overflow-auto">
            {rolesLoading ? (
              <div className="space-y-3 p-4" role="status" aria-label="Loading job roles">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-10 w-full rounded-lg" />
                ))}
              </div>
            ) : roles.length === 0 ? (
              <p className="px-4 py-8 text-xs text-muted-foreground">
                {term ? 'No job role matches that search.' : 'No job roles yet. Add them in Roles, Tasks & Skills.'}
              </p>
            ) : (
              roles.map((role) => (
                <button
                  key={role.id}
                  type="button"
                  aria-pressed={selectedRoleId === role.id}
                  onClick={() => pick(role.id)}
                  className={`flex w-full flex-col gap-1 px-4 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                    selectedRoleId === role.id ? 'bg-muted' : ''
                  }`}
                >
                  <span className="truncate text-sm font-medium text-foreground">{role.jobrole}</span>
                  {role.department && <span className="truncate text-xs text-muted-foreground">{role.department}</span>}
                </button>
              ))
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          {selectedRoleId === null ? (
            <EmptyState
              icon={<Network className="h-8 w-8" aria-hidden="true" />}
              title="Pick a job role"
              description="Choose a role on the left to see what it needs."
            />
          ) : (
            <>
              <div className="rounded-lg border border-border bg-card p-4">
                <p className="text-xs text-muted-foreground">Job role</p>
                {subject ? (
                  <h2 className="mt-0.5 text-lg font-semibold text-foreground" data-testid="explorer-role-name">
                    {subject.name ?? 'Unnamed role'}
                    {subject.context ? <span className="ml-2 text-sm font-normal text-muted-foreground">{subject.context}</span> : null}
                  </h2>
                ) : (
                  <Skeleton className="mt-1.5 h-6 w-56" />
                )}
              </div>

              {needs.data && needs.data.state === 'ready' && needs.data.requirements.length > 0 && (
                <section aria-label="Competencies this role requires" className="overflow-hidden rounded-lg border border-border bg-card">
                  <h3 className="border-b border-border px-4 py-3 text-sm font-semibold text-foreground">Competencies required</h3>
                  <ul className="divide-y divide-border">
                    {needs.data.requirements.map((r) => (
                      <RequirementRow key={r.competency_id} requirement={r} words={levelWords} />
                    ))}
                  </ul>
                </section>
              )}

              <CmRoleNeedsView
                scope="role"
                loading={needs.loading}
                error={needs.error}
                onRetry={needs.retry}
                data={needs.data}
                levelWords={levelWords}
                canEdit={false}
                description="Worked out from the requirements saved for this role: the same ones people are measured against. To change them, use Frameworks & Requirements."
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
