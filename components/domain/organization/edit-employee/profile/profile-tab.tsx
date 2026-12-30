'use client'

import { useEffect, useMemo, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmployeeHireTerms } from '@/components/domain/organization/employee-hire-terms'
import { cn } from '@/lib/utils'
import { AddressSection } from './address-section'
import { EmergencyContactsSection } from './emergency-contacts-section'
import { EmployeeHiringTeam } from './employee-hiring-team'
import type { DrawerEmployee } from './employee-model'
import type { Lists } from './lists-model'
import { MoreSection } from './more-section'
import { PersonalSection } from './personal-section'
import { PlainState } from './parts'
import { SECTIONS, SECTION_OF_FIELD, sectionOfPlace, type FieldKey, type SectionId } from './profile-model'
import { ReportingSection } from './reporting-section'
import type { ProfileDraft } from './use-profile-draft'
import { WorkSection } from './work-section'

/**
 * The first tab of the drawer: everything the organisation keeps about the person, in six parts down the left (a row of buttons on a narrow drawer). One part is open at a
 * time; what was typed in the others is kept (it lives in the shell's draft), and one Save writes all of it.
 */
export function ProfileTab({ employee, draft, lists, loading, loadProblem, onRetry, onNotice, onChanged }: {
  employee: DrawerEmployee
  draft: ProfileDraft
  lists: Lists
  /** The first read of the person is still running. */
  loading: boolean
  /** Nothing about the person could be read: the sentence to say, with a way to try again. */
  loadProblem: string | null
  onRetry: () => void
  onNotice: (message: string) => void
  /** Something saved by itself (an emergency contact) changed: the History tab is read again. */
  onChanged?: () => void
}) {
  const { custom } = draft
  const employeeId = Number(employee.id ?? 0)
  const root = useRef<HTMLDivElement>(null)

  const hasQuestionsHere = custom.fields.some((field) => sectionOfPlace(field.section) === 'more')
  // "More details" exists for the people who can change the record, who can manage the questions, or when a question was placed there: not an empty part on every record.
  const sections = SECTIONS.filter((section) => section.id !== 'more' || draft.canEdit || custom.canManage || hasQuestionsHere)
  const active: SectionId = sections.some((section) => section.id === draft.section) ? draft.section : 'personal'

  // The parts that hold a field somebody should look at again, so a refused save is not only visible in the part that opened.
  const needAttention = useMemo(() => {
    const parts = new Set<SectionId>()
    for (const key of Object.keys(draft.errors) as FieldKey[]) parts.add(SECTION_OF_FIELD[key])
    for (const field of custom.fields) {
      if (custom.errors[field.id]) parts.add(sectionOfPlace(field.section))
    }
    return parts
  }, [draft.errors, custom.errors, custom.fields])

  // A refused save puts the cursor on the first box it is about. The draft has already opened the part that holds it, and this runs after that part is drawn.
  const { refusals } = draft
  useEffect(() => {
    if (refusals === 0) return
    root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [refusals])

  if (loading) {
    return (
      <div role="status" className="space-y-4" aria-busy="true">
        <span className="sr-only">Loading the profile</span>
        <Skeleton className="h-6 w-40" />
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-14" />)}
        </div>
      </div>
    )
  }

  if (loadProblem) {
    return (
      <PlainState tone="error" action={<Button type="button" variant="outline" size="sm" onClick={onRetry}>Try again</Button>}>
        {loadProblem}
      </PlainState>
    )
  }

  return (
    <div ref={root} className="@container/profile space-y-4">
      {!draft.canEdit && <p className="text-sm text-muted-foreground">You can view this record. Only HR can change it.</p>}

      <div className="flex flex-col gap-6 @3xl/profile:flex-row">
        <nav aria-label="Parts of the profile" className="flex shrink-0 gap-1 overflow-x-auto @3xl/profile:w-52 @3xl/profile:flex-col @3xl/profile:overflow-visible">
          {sections.map((section) => {
            const current = section.id === active
            return (
              <button
                key={section.id}
                type="button"
                aria-current={current ? 'true' : undefined}
                onClick={() => draft.setSection(section.id)}
                className={cn(
                  'flex h-8 shrink-0 cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-lg px-3 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                  current ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                {section.label}
                {needAttention.has(section.id) && (
                  <>
                    <span aria-hidden="true" className="size-2 rounded-full bg-destructive" />
                    <span className="sr-only">, needs attention</span>
                  </>
                )}
              </button>
            )
          })}
        </nav>

        <div className="min-w-0 flex-1">
          {active === 'personal' && <PersonalSection draft={draft} />}
          {/* Under the work facts: what the person was hired on, then what they are on the hiring team. Both read only and HR only; each draws nothing for anybody else, and when there is nothing to say. */}
          {active === 'work' && (
            <div className="space-y-8">
              <WorkSection draft={draft} lists={lists} gradeText={employee.grade_text ?? null} />
              <EmployeeHireTerms employeeId={employeeId} />
              <EmployeeHiringTeam employeeId={employeeId} firstName={employee.first_name} fullName={employee.full_name} />
            </div>
          )}
          {active === 'address' && <AddressSection draft={draft} />}
          {active === 'emergency' && <EmergencyContactsSection key={employeeId} employeeId={employeeId} onNotice={onNotice} onChanged={onChanged} />}
          {active === 'reporting' && <ReportingSection draft={draft} lists={lists} employeeId={employeeId} />}
          {active === 'more' && <MoreSection draft={draft} />}
        </div>
      </div>
    </div>
  )
}
