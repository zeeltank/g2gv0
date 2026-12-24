'use client'

/**
 * Master setup: who a rule applies to.
 *
 * The header says it in one chip ("Applies to: Everyone (124)"), and the chip opens a drawer that lists every group that has a rule of its own: everyone, a department, a grade, a
 * category of staff, one person. From there a person edits one group's rule, adds an exception (a department, a grade when the organisation has written its list of grades and the
 * area gives that level, a category when the organisation keeps one, or one person), or ends one. A new exception is only a draft until the rule is saved: the form shows it, and the
 * save bar asks "Change for all" or "Only for".
 *
 * The groups, the departments, the grades, the categories and the people all come from the server. Nothing here is a list of its own.
 */

import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { RecordDrawer } from '@/components/shared/scaffolds/record-drawer'
import { useImpact, type MasterSetupClient } from '@/hooks/use-master-setup'
import { formatDay } from '@/lib/master-setup/dates'
import { capital, endable, headerDay, isLive, isOrganisation, sameScope, savedStart, takenIds } from '@/lib/master-setup/levels'
import type { AreaDetail, PersonHit, PolicyLevel, ScopeRef, ScopeType } from '@/types/master-setup'
import { cn } from '@/lib/utils'
import { COPY } from './copy'
import { ChoiceSelect, Segmented } from './rule-controls'
import { PersonPicker } from './person-picker'

/** The group whose rule the form is showing. `isNew` is an exception that has not been saved: it starts as a copy of the rule for everyone. */
export interface EditTarget {
  scope: ScopeRef
  /** "everyone", "the Sales department", "Priya Shah": the words the server uses. */
  who: string
  isNew: boolean
}

const CHIP =
  'min-h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8'

/** The header's chip: "Applies to: Everyone (124)" from the small breakpoint up, "Everyone (124) · from 1 Apr" on a phone. Both open the drawer. */
export function AppliesToChip({ who, people, from, level, dirty, today, onOpen }: {
  who: string
  people: number | null
  /** The day of the rule being drafted, as the phone's line says it. */
  from: string
  /** The group being looked at: when it has a saved rule and nothing is being drafted, the phone's line names the day THAT rule started; a draft shows its own day as a change. */
  level: PolicyLevel | null
  dirty: boolean
  today: string
  onOpen: () => void
}) {
  const header = headerDay(savedStart(level), dirty)

  return (
    <>
      <button type="button" data-applies-chip aria-haspopup="dialog" onClick={onOpen} className={cn(CHIP, 'hidden sm:inline-flex')}>
        {COPY.appliesTo(capital(who), people)}
        <ChevronDown className="size-4 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
      </button>
      <button type="button" data-applies-chip-phone aria-haspopup="dialog" onClick={onOpen} className={cn(CHIP, 'inline-flex max-w-full sm:hidden')}>
        <span className="truncate">{COPY.phoneWho(capital(who), people, header.saved ? formatDay(header.saved, today) : from, header.change)}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
      </button>
    </>
  )
}

function LevelRow({ client, areaKey, level, today, editing, canEdit, onEdit, onEnd }: {
  client: MasterSetupClient
  areaKey: string
  level: PolicyLevel
  today: string
  editing: boolean
  canEdit: boolean
  onEdit: () => void
  onEnd: () => void
}) {
  const impact = useImpact(client, areaKey, level)
  const [names, setNames] = useState(false)
  const people = impact.value?.people ?? null
  const status =
    level.status === 'scheduled'
      ? COPY.levelStarts(formatDay(level.scheduled?.effective_from ?? null, today))
      : level.status === 'ended'
        ? COPY.levelEnded
        : COPY.levelNow
  const who = capital(level.applies_to)

  return (
    <li data-level={`${level.scope_type}:${level.scope_id}`} aria-current={editing || undefined} className="space-y-1.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="break-words text-sm font-medium text-foreground">
            {who}
            {people !== null && (
              <>
                {' '}
                <span className="font-normal text-muted-foreground">{COPY.levelPeople(people)}</span>
              </>
            )}
          </p>
          <p className="text-xs text-muted-foreground">{status}</p>
        </div>
        {canEdit && level.status !== 'ended' && (
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" variant="outline" size="sm" className="h-10 sm:h-8" disabled={editing} aria-label={COPY.editRuleFor(level.applies_to)} onClick={onEdit}>
              {COPY.editRule}
            </Button>
            {endable(level) && (
              <Button type="button" variant="ghost" size="sm" className="h-10 sm:h-8" aria-label={`${COPY.endException}: ${level.applies_to}`} onClick={onEnd}>
                {COPY.endException}
              </Button>
            )}
          </div>
        )}
      </div>
      {editing && <p className="text-xs text-foreground">{COPY.editingNow(level.applies_to)}</p>}
      {impact.value && impact.value.names.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={names}
            onClick={() => setNames((value) => !value)}
            className="inline-flex min-h-10 items-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
          >
            {names ? COPY.hideWho : COPY.showWho}
          </button>
          {names && <p className="text-sm text-foreground">{COPY.whoList(impact.value.names, Math.max(0, impact.value.total_people - impact.value.names.length))}</p>}
        </div>
      )}
    </li>
  )
}

type Kind = Extract<ScopeType, 'department' | 'grade' | 'category' | 'employee'>

/**
 * The kinds of exception this area can take: a kind is offered only when the area itself lists that level of the organisation (an area that is only ever one rule for everyone, like
 * Capability scale, lists none and offers no exception), and a department, a grade or a category only when there is one to pick. The kinds are in the order the rules win in: a
 * department, then a grade, then a category, then one person (a person's own rule wins over all of them, and is listed last because it is the narrowest).
 */
function exceptionKinds(detail: AreaDetail): Array<{ value: Kind; label: string }> {
  const { pickers, scopes } = detail

  return [
    ...(scopes.includes('department') && pickers.departments.length > 0 ? [{ value: 'department' as const, label: COPY.kindDepartment }] : []),
    ...(scopes.includes('grade') && (pickers.grades?.length ?? 0) > 0 ? [{ value: 'grade' as const, label: COPY.kindGrade }] : []),
    ...(scopes.includes('category') && pickers.category_field && pickers.categories.length > 0 ? [{ value: 'category' as const, label: COPY.kindCategory }] : []),
    ...(scopes.includes('employee') ? [{ value: 'employee' as const, label: COPY.kindPerson }] : []),
  ]
}

function AddException({ client, detail, onAdd }: { client: MasterSetupClient; detail: AreaDetail; onAdd: (target: EditTarget) => void }) {
  const { pickers, levels } = detail
  const takenDepartments = takenIds(levels, 'department')
  const takenGrades = takenIds(levels, 'grade')
  const takenCategories = takenIds(levels, 'category')
  const departments = pickers.departments.filter((department) => !takenDepartments.has(String(department.id)))
  const grades = (pickers.grades ?? []).filter((grade) => !takenGrades.has(grade.code))
  const categories = pickers.category_field ? pickers.categories.filter((category) => !takenCategories.has(category.value)) : []

  const kinds = exceptionKinds(detail)
  // The area gives the grade level but the organisation has not written its list of grades: there is nothing to pick, and the screen says where the list is made.
  const gradeListMissing = detail.scopes.includes('grade') && pickers.grade_list === false

  const [kind, setKind] = useState<Kind>(kinds[0].value)
  const [picked, setPicked] = useState('')
  const [person, setPerson] = useState<PersonHit | null>(null)
  const current = kinds.some((candidate) => candidate.value === kind) ? kind : kinds[0].value

  const options =
    current === 'department'
      ? departments.map((department) => ({ value: String(department.id), label: department.name }))
      : current === 'grade'
        ? grades.map((grade) => ({ value: grade.code, label: grade.label }))
        : categories.map((category) => ({ value: category.value, label: category.label }))
  const ready = current === 'employee' ? person !== null : picked !== '' && options.some((option) => option.value === picked)

  const add = () => {
    if (!ready) return

    if (current === 'employee' && person) {
      onAdd({ scope: { scope_type: 'employee', scope_id: person.id }, who: person.name, isNew: true })
    } else if (current === 'department') {
      const department = departments.find((candidate) => String(candidate.id) === picked)
      if (department) onAdd({ scope: { scope_type: 'department', scope_id: department.id }, who: COPY.departmentWho(department.name), isNew: true })
    } else if (current === 'grade') {
      const grade = grades.find((candidate) => candidate.code === picked)
      if (grade) onAdd({ scope: { scope_type: 'grade', scope_id: grade.code }, who: COPY.gradeWho(grade.label), isNew: true })
    } else {
      const category = categories.find((candidate) => candidate.value === picked)
      if (category) onAdd({ scope: { scope_type: 'category', scope_id: category.value }, who: category.label, isNew: true })
    }
  }

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-foreground">{COPY.addException}</h3>
      <div className="space-y-1.5">
        <span id="exception-kind-label" className="text-sm text-foreground">{COPY.exceptionKind}</span>
        <Segmented
          name="exception-kind"
          labelledBy="exception-kind-label"
          value={current}
          choices={kinds}
          onChange={(value) => {
            setKind(value)
            setPicked('')
          }}
        />
      </div>

      {current === 'employee' ? (
        <PersonPicker client={client} label={COPY.pickPerson} person={person} onPick={setPerson} />
      ) : options.length === 0 ? (
        <p className="text-sm text-muted-foreground">{current === 'grade' ? COPY.noMoreGrades : COPY.noMoreDepartments}</p>
      ) : (
        <ChoiceSelect
          label={current === 'department' ? COPY.pickDepartment : current === 'grade' ? COPY.pickGrade : COPY.pickCategory}
          value={picked}
          options={[{ value: '', label: COPY.choose }, ...options]}
          onValue={setPicked}
        />
      )}

      <Button type="button" variant="outline" className="h-10 sm:h-8" disabled={!ready} onClick={add}>
        {COPY.addExceptionButton}
      </Button>

      {gradeListMissing && <p className="text-sm text-muted-foreground">{COPY.noGradeList}</p>}
    </div>
  )
}

export function AppliesToDrawer({ open, onClose, client, areaKey, detail, editing, draft, canEdit, whenSlot, onEdit, onAdd, onRemoveDraft, onEnd, onHistory }: {
  open: boolean
  onClose: () => void
  client: MasterSetupClient
  areaKey: string
  detail: AreaDetail
  /** The group the form is showing. */
  editing: EditTarget
  /** An exception that has been added in this session and is not saved. */
  draft: EditTarget | null
  canEdit: boolean
  /** On a phone, the choice of the day the rule starts: the save bar has no room for it. */
  whenSlot: ReactNode
  onEdit: (target: EditTarget) => void
  onAdd: (target: EditTarget) => void
  onRemoveDraft: () => void
  onEnd: (level: PolicyLevel) => void
  onHistory: () => void
}) {
  const levels = [...detail.levels].sort((a, b) => Number(isOrganisation(b)) - Number(isOrganisation(a)))
  // An ended exception is history, not a group that has a rule.
  const shown = levels.filter(isLive)
  const today = detail.today

  return (
    <RecordDrawer
      open={open}
      onClose={onClose}
      title={COPY.appliesTitle}
      description={COPY.appliesIntro}
      footer={() => (
        <Button type="button" variant="outline" className="h-10 sm:h-8" onClick={onHistory}>
          {COPY.seeHistory}
        </Button>
      )}
    >
      <div className="space-y-6">
        <ul className="divide-y divide-border border-y border-border" aria-label={COPY.appliesTitle}>
          {shown.map((level) => (
            <LevelRow
              key={`${level.scope_type}:${level.scope_id}`}
              client={client}
              areaKey={areaKey}
              level={level}
              today={today}
              editing={!draft && sameScope(level, editing.scope)}
              canEdit={canEdit}
              onEdit={() => onEdit({ scope: { scope_type: level.scope_type, scope_id: level.scope_id }, who: level.applies_to, isNew: false })}
              onEnd={() => onEnd(level)}
            />
          ))}
          {draft && (
            <li data-level="draft" aria-current="true" className="space-y-1 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-foreground">{capital(draft.who)}</p>
                  <p className="text-xs text-muted-foreground">{COPY.draftLevel}</p>
                </div>
                <Button type="button" variant="ghost" size="sm" className="h-10 sm:h-8" onClick={onRemoveDraft}>
                  {COPY.removeDraft}
                </Button>
              </div>
            </li>
          )}
        </ul>

        {canEdit &&
          (detail.has_organisation_policy ? (
            exceptionKinds(detail).length > 0 && <AddException client={client} detail={detail} onAdd={onAdd} />
          ) : (
            <p className="text-sm text-muted-foreground">{COPY.needEveryoneFirst}</p>
          ))}

        <div className="space-y-2 sm:hidden">
          <h3 className="text-sm font-semibold text-foreground">{COPY.fromWhenTitle}</h3>
          {whenSlot}
        </div>
      </div>
    </RecordDrawer>
  )
}
