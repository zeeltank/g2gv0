'use client'

import { useState } from 'react'
import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import type { Employee } from '@/types/employee'
import { saveSkillLevel, type EmployeeProfileFullResponse } from '@/services/organization/employee-profile-service'
import { NO_ROLE } from './job-role/role-model'
import { skillRows, type SkillRow } from './competencies/skill-model'
import { RatingScale } from './competencies/rating-scale'
import { Loading, PlainState, SectionHead } from './profile/parts'
import { sentenceOf, statusOf } from './profile/shared'

type View = { level: number | null; phase: 'saving' | 'saved' | 'failed'; message: string }

/** The sentence for a level the server refused: its own words, or one plain one for a person who may not change skills. */
export function skillProblem(cause: unknown): string {
  return statusOf(cause) === 403 ? "You are not allowed to change this person's skills." : sentenceOf(cause, 'That level could not be saved.')
}

/**
 * The skills of this person: every skill the job role needs, with the level it needs and the level the person has reached, then any other skill they were given a level in.
 * HR picks a level from 1 to 5 and it is saved at once, with the result beside it. The level is the only thing saved; nothing is saved for a skill that is only looked at.
 */
export function SkillsTab({ employee, profileData, hasRole, canEdit, onNotice, onProfileChanged }: {
  employee: Employee
  profileData: EmployeeProfileFullResponse | null
  hasRole: boolean
  canEdit: boolean
  onNotice: (message: string) => void
  onProfileChanged: () => Promise<void>
}) {
  const names = useProficiencyNames()
  const [views, setViews] = useState<Record<number, View>>({})

  const head = <SectionHead title="Skills" purpose="The skills this role needs, and where this person stands." />

  if (!hasRole) return <div className="space-y-4">{head}<PlainState>{NO_ROLE}</PlainState></div>
  if (profileData === null) return <div className="space-y-4">{head}<Loading>Loading the skills…</Loading></div>

  const rows = skillRows(profileData)

  const pick = async (row: SkillRow, level: number) => {
    if (row.skillId === null) return
    const skillId = row.skillId
    setViews((previous) => ({ ...previous, [skillId]: { level, phase: 'saving', message: '' } }))
    try {
      await saveSkillLevel(employee.id, skillId, level)
      setViews((previous) => ({ ...previous, [skillId]: { level, phase: 'saved', message: '' } }))
      onNotice(`Level saved for ${row.title}`)
      void Promise.resolve(onProfileChanged()).catch(() => undefined)
    } catch (cause) {
      setViews((previous) => ({ ...previous, [skillId]: { level, phase: 'failed', message: skillProblem(cause) } }))
    }
  }

  if (rows.length === 0) return <div className="space-y-4">{head}<PlainState>No skills are listed for this role yet.</PlainState></div>

  return (
    <div className="space-y-5">
      {head}
      <ul className="divide-y divide-border border-y border-border">
        {rows.map((row) => {
          const view = row.skillId !== null ? views[row.skillId] : undefined
          // A level that was refused is not the person's level: the row shows the saved one again, with the sentence beside it.
          const own = view && view.phase !== 'failed' ? view.level : row.own
          return (
            <li key={row.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span aria-hidden="true" className="w-8 shrink-0 text-right text-xl font-medium tabular-nums text-foreground">{own ?? '–'}</span>
              <div className="min-w-[12rem] flex-1 space-y-1">
                <p className="break-words text-sm font-medium text-foreground">{row.title}</p>
                <p className="text-xs text-muted-foreground">
                  {[row.category, row.listed ? (row.needed !== null ? `Needed: level ${row.needed}` : '') : 'Not listed for this role'].filter(Boolean).join(' · ')}
                </p>
              </div>

              {canEdit && row.skillId !== null ? (
                <div className="flex flex-wrap items-center gap-3">
                  <RatingScale label={row.title} value={own} disabled={view?.phase === 'saving'} onPick={(level) => { void pick(row, level) }} />
                  <span className="w-32 text-xs text-muted-foreground">{own === null ? 'Not rated' : names[own] ?? `Level ${own}`}</span>
                  {view?.phase === 'saving' && <span role="status" className="text-xs text-muted-foreground">Saving…</span>}
                  {view?.phase === 'saved' && <span role="status" className="text-xs text-muted-foreground">Saved</span>}
                  {view?.phase === 'failed' && <span role="alert" className="text-xs text-destructive">{view.message}</span>}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {own === null ? 'Not rated' : `Level ${own} · ${names[own] ?? ''}`.replace(/ · $/, '')}
                  {row.skillId === null && ' · Not in the skills library, so it cannot be rated'}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
