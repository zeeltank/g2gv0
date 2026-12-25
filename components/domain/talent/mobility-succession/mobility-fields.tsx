'use client'

/**
 * Selectors for the facts a mobility record names: a grade, a job title.
 *
 * Both used to be typed text (or, after the 19 Dec change, a CLOSED list built
 * from the grades that happen to sit on existing internal jobs - which meant a
 * tenant with no graded job could never set one). They are now chosen from what
 * the organisation already holds, and each has a way past the list that fits what
 * it names:
 *
 *   Grade        a selector of the tenant's grades PLUS "Add a new grade", because
 *                grades are not a master here and the first one has to come from
 *                somewhere. WHEN THE ORGANISATION HAS SAVED ITS OWN LADDER (Master
 *                Setup > Designations and grades, 23 Dec 2026) the selector shows
 *                that ladder instead: each grade with its designation ("G2 -
 *                Executive", the stored text stays "G2"), in the saved order, and
 *                no "Add a new grade" because the list is the organisation's. A
 *                grade already on a record that is not on the ladder still shows,
 *                marked "not on the list": nothing is refused, the ladder is
 *                offered and not enforced.
 *   Job title    a selector of the tenant's job roles. Free text is offered only
 *                when the tenant has configured NO job roles, so the list is
 *                never bypassed by habit.
 */

import * as React from 'react'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { gradeText } from '@/lib/master-setup/designation-grades'
import { withLegacyLocations, type CenterChoice, type SelectOption } from '@/lib/talent/center-options'
import type { MobilityGradeStep } from '@/services/talent/mobility'

export interface FieldOption {
  value: string
  label: string
  /**
   * Words shown after the label ("Executive" after "G2" reads "G2 - Executive"). The stored value stays the label: it is what a record keeps and what a typed value is compared
   * with, so a designation never changes what is saved.
   */
  detail?: string
}

const ADD_NEW = '__add_new__'
const NOTHING = '__nothing__'

/** The entry that lets a person type a grade that is not in the list. Offered only while the organisation keeps no ladder of its own. */
export const ADD_GRADE_LABEL = 'Add a new grade…'

/**
 * The options the select shows: the list, plus the record's current value when it
 * is not on the list (so editing never blanks it), plus - when asked - the
 * "add a new one" entry. Pure, so it is testable.
 *
 * An option with a `detail` shows it after its label; the value it stands for is
 * still the label alone.
 */
export function choiceOptions(
  options: FieldOption[],
  current: string,
  { addLabel, emptyLabel }: { addLabel?: string; emptyLabel: string },
): FieldOption[] {
  const typed = current.trim()
  const known = options.some((option) => option.label.toLowerCase() === typed.toLowerCase())
  return [
    { value: NOTHING, label: emptyLabel },
    ...options.map((option) => ({ value: option.label, label: gradeText(option.label, option.detail) })),
    ...(typed && !known ? [{ value: typed, label: `${typed} (not on the list)` }] : []),
    ...(addLabel ? [{ value: ADD_NEW, label: addLabel }] : []),
  ]
}

/**
 * What the grade drop-downs of Mobility (job, edit job, record promotion) offer, from the answer of `/mobility/filters`.
 *
 * With the organisation's own ladder (`grade_ladder`, present only when it has saved one): the ladder, in its order, each grade with its designation, and NO "Add a new grade" entry,
 * because the list is the organisation's. Without one: exactly what it always was, the grades already typed on the jobs (`grades`) and the "Add a new grade" entry. Pure, so it is testable.
 *
 * Nothing is refused here or anywhere: a grade a record already holds that is not on the ladder still shows in its drop-down (`choiceOptions` keeps it, marked "not on the list").
 */
export function gradeChoices(filters: { grades?: FieldOption[]; grade_ladder?: MobilityGradeStep[] } | null | undefined): { options: FieldOption[]; addLabel: string | undefined } {
  const ladder = filters?.grade_ladder ?? []

  if (ladder.length > 0) {
    return { options: ladder.map((step) => ({ value: step.grade, label: step.grade, ...(step.designation ? { detail: step.designation } : {}) })), addLabel: undefined }
  }

  return { options: filters?.grades ?? [], addLabel: ADD_GRADE_LABEL }
}

/* ------------------------------------------------------------------ *
 * The filters of the internal jobs list (UI rework of 25 Dec 2026, track T2)
 * ------------------------------------------------------------------ */

/** What the Grade filter and the Grade column say a grade is (the owner asked "what is Grade?"). */
export const GRADE_HELP =
  "Grade is the level of the job, for example G2. It is typed on the posting or chosen from your organisation's ladder of grades (Master Setup > Designations and grades). It is not the employee's pay."

/**
 * The Location filter's options: "All", then every center the organisation has configured (the value is the center's NAME, because a job stores the name its form's center picker gave it),
 * then each different location text already typed on a job that matches no center, marked "(not a configured center)" so an old job stays filterable. Pure, so it is testable.
 *
 * `centersKnown` is false while the centers are still being read (or where nothing can read them): the typed locations are then listed as they are, without the mark, because
 * "not a configured center" would be a guess about a list that has not arrived.
 */
export function locationFilterOptions(centers: readonly CenterChoice[], typedLocations: readonly (string | null | undefined)[], centersKnown = true): SelectOption[] {
  return [
    { value: 'All', label: 'Location: All' },
    ...withLegacyLocations(centers, typedLocations).map((option) => ({ value: option.value, label: `Location: ${centersKnown ? option.label : option.value}` })),
  ]
}

/**
 * The Grade filter's options: "All", then each grade the server offers, written like the grade drop-downs of the forms ("G2 - Executive" when the organisation's ladder gives G2 a designation).
 * The value stays the grade as it is stored ("G2"): that is what the jobs list compares. Pure, so it is testable.
 */
export function gradeFilterOptions(filters: { grades?: FieldOption[]; grade_ladder?: MobilityGradeStep[] } | null | undefined): SelectOption[] {
  const designationOf = new Map((filters?.grade_ladder ?? []).map((step) => [step.grade.trim().toLowerCase(), step.designation] as const))

  return [
    { value: 'All', label: 'Grade: All' },
    ...(filters?.grades ?? []).map((grade) => ({ value: grade.value, label: `Grade: ${gradeText(grade.label, grade.detail ?? designationOf.get(grade.label.trim().toLowerCase()))}` })),
  ]
}

/* ------------------------------------------------------------------ *
 * `?action=create-job`, the hand-off from the Talent dashboard (contract of the UI rework)
 * ------------------------------------------------------------------ */

export const ACTION_PARAM = 'action'

/** The one action this screen understands. */
export const CREATE_JOB_ACTION = 'create-job'

/** The action a `?action=` value asks for, or null: an unknown key is ignored, never guessed at. */
export function mobilityActionFrom(value: string | null | undefined): typeof CREATE_JOB_ACTION | null {
  return (value ?? '').trim() === CREATE_JOB_ACTION ? CREATE_JOB_ACTION : null
}

/** The address to replace the current one with: same path and query, minus `action` (a one-shot instruction, not state: left in the address it would reopen the form on every visit). */
export function withoutActionParam(pathname: string, search: URLSearchParams | string): string {
  const query = new URLSearchParams(typeof search === 'string' ? search : search.toString())
  query.delete(ACTION_PARAM)
  const rest = query.toString()
  return rest ? `${pathname}?${rest}` : pathname
}

/** The select's value for the record's current text: the matching option, the text itself, or "nothing". */
export function selectedValue(options: FieldOption[], current: string): string {
  const typed = current.trim()
  if (!typed) return NOTHING
  return options.find((option) => option.label.toLowerCase() === typed.toLowerCase())?.label ?? typed
}

/**
 * One field: a select over `options`, falling back to typing when there is
 * nothing to select from (always, when `alwaysOfferAdd`, through its own entry).
 */
export function ChoiceField({
  label,
  value,
  onChange,
  options,
  emptyLabel,
  addLabel,
  typePlaceholder,
  noneConfiguredNote,
  required,
  className,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: FieldOption[]
  /** The "nothing chosen" entry, e.g. "Not set". */
  emptyLabel: string
  /** When given, the select ends with this entry and picking it opens a text box. */
  addLabel?: string
  typePlaceholder: string
  /** Shown under the text box when it is there because the list is empty. */
  noneConfiguredNote: string
  required?: boolean
  className?: string
}) {
  const id = React.useId()
  const [adding, setAdding] = React.useState(false)
  const listed = options.length > 0

  return (
    <div className={className ?? 'flex flex-col gap-1.5'}>
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </Label>

      {!listed || adding ? (
        <>
          <Input
            id={id}
            value={value}
            required={required}
            onChange={(event) => onChange(event.target.value)}
            placeholder={typePlaceholder}
            autoFocus={adding}
          />
          {listed ? (
            <button
              type="button"
              className="self-start text-[11px] font-medium text-primary hover:underline"
              onClick={() => {
                setAdding(false)
                onChange('')
              }}
            >
              Choose from the list instead
            </button>
          ) : (
            <p className="text-[11px] text-muted-foreground">{noneConfiguredNote}</p>
          )}
        </>
      ) : (
        <Select
          id={id}
          value={selectedValue(options, value)}
          options={choiceOptions(options, value, { addLabel, emptyLabel })}
          onChange={(next) => {
            if (next === ADD_NEW) {
              setAdding(true)
              onChange('')
              return
            }
            onChange(next === NOTHING ? '' : next)
          }}
        />
      )}
    </div>
  )
}
