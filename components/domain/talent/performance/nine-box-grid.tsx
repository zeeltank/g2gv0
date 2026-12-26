'use client'

import * as React from 'react'
import { Loader2, Users } from 'lucide-react'
import { DashboardFilters, SegmentedControl } from '@/components/shared/dashboard'
import { useCenterOptions } from '@/hooks/use-center-options'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { getLaravelContext } from '@/lib/laravel-context'
import {
  COMPETENCY_FRAMEWORK_ACCESS_LINK,
  LMS_ASSESSMENTS_ACCESS_LINK,
  TALENT_EMPLOYEE_PROFILES_ACCESS_LINK,
} from '@/lib/gtg-navigation'
import { centerSelectOptions } from '@/lib/talent/center-options'
import { nineBoxService, type NineBox, type NineBoxEmployee } from '@/services/competency/nine-box'
import { ScreenLoadError } from '../onboarding/screen-access'
import { NineBoxSheet, type NineBoxSelection } from './nine-box-sheet'
import { NineBoxView } from './nine-box-view'
import {
  NO_FILTERS,
  departmentOptions,
  filterPeople,
  isFiltered,
  placeEmployees,
  roleOptions,
  type NineBoxFilterState,
} from './nine-box-model'

/**
 * PERFORMANCE x CAPABILITY, and the capability axis is the capability chain.
 *
 * This is the join the whole plan has been building toward: a manager's rating
 * on one axis, `ProficiencyService`'s weighted roll-up of KASBA items on the
 * other. The endpoint has been correct for some time and had no caller.
 *
 * ── THE TWO THINGS THIS SCREEN MUST NOT DO ─────────────────────────────────
 *
 * 1. PUT AN UNMEASURED EMPLOYEE IN A BOX. `capability: null` means nobody has
 *    assessed them. Dropping such a person at low-capability would assert a
 *    measurement that was never taken — and it is the single most likely way a
 *    grid like this does harm, because a box is read as a judgement.
 *
 * 2. HIDE THEM. They are counted, named and listed beneath the grid. A 9-box
 *    that silently omits people overstates how much of the workforce it
 *    describes, and the server returns `unplaced` precisely so this cannot
 *    happen by accident.
 */

/**
 * What the list under the grid calls a person it cannot place.
 *
 * The server's own `name` first: it is sent for everyone, while the names the Performance filters know stop at the first 500 people. Then the name the screen knows from those
 * filters, which is all an older back end leaves us with. Then "Employee {id}", which is how the list always read for someone nobody could name. A name that is empty or only
 * blanks is no name.
 */
export function nineBoxPersonName(employee: Pick<NineBoxEmployee, 'user_id' | 'name'>, known: Record<string, string> = {}): string {
  const own = typeof employee.name === 'string' ? employee.name.trim() : ''
  if (own !== '') return own
  const fromFilters = known[String(employee.user_id)]?.trim()
  return fromFilters ? fromFilters : `Employee ${employee.user_id}`
}

/**
 * One text per person, in the order given. Two people who share a name are told apart ("Asha Rao (employee 41)", "Asha Rao (employee 42)"), so a line never reads as somebody else.
 */
export function nineBoxPeopleLabels(people: Array<Pick<NineBoxEmployee, 'user_id' | 'name'>>, known: Record<string, string> = {}): string[] {
  const labels = people.map((person) => nineBoxPersonName(person, known))
  const counts = new Map<string, number>()
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1)
  return labels.map((label, index) => ((counts.get(label) ?? 0) > 1 ? `${label} (employee ${people[index].user_id})` : label))
}

export interface NineBoxGridProps {
  /** The names the Performance filters know (an older back end sends none of its own). */
  names?: Record<string, string>
  /** The review cycle selected in the Performance header, for "Rating from: Selected cycle". */
  cycleId?: string
  /** That cycle's name, printed beside the choice. */
  cycleName?: string
  /** Opens one person's review (the one in `cycleId` when the grid read a cycle, else their latest rated one). Absent: the sheet offers no such button. */
  onOpenReview?: (person: { userId: number; name: string; cycleId: string | null }) => void
}

type RatingFrom = 'latest' | 'cycle'

/**
 * The 9-Box screen: the filters (Department, Center, Role and where the rating is read from), the matrix, the people who cannot be placed, and the sheet that opens when a box or a person
 * is clicked. It owns its own fetch because it shares no filters or paging with the review tabs; everything it prints is worked out by `nine-box-model.ts`.
 */
export function NineBoxGrid({ names = {}, cycleId, cycleName, onOpenReview }: NineBoxGridProps = {}) {
  const [ratingFrom, setRatingFrom] = React.useState<RatingFrom>('latest')
  const [data, setData] = React.useState<NineBox | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [refreshing, setRefreshing] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [filters, setFilters] = React.useState<NineBoxFilterState>(NO_FILTERS)
  const [selection, setSelection] = React.useState<NineBoxSelection | null>(null)
  const centers = useCenterOptions()
  const { resolveAccessLink } = useSidebarNavigation()
  const { remember, onCloseAutoFocus } = useReturnFocus()

  // The cycle is read only when the person asked for it and one is selected; otherwise the answer is the latest rated review of everybody, as it always was.
  const readCycle = ratingFrom === 'cycle' && cycleId ? cycleId : null

  React.useEffect(() => {
    let cancelled = false
    ;(async () => {
      setRefreshing(true)
      try {
        const res = await nineBoxService.get(getLaravelContext(), { cycleId: readCycle })
        if (!cancelled) {
          setData(res.data)
          setError(null)
        }
      } catch (e) {
        // A REFUSAL IS NOT AN EMPTY GRID. The endpoint is admin/HR only and
        // returns 403 to anyone else; rendering that as "nobody to show" would
        // read as a fact about the workforce.
        if (!cancelled) setError(e instanceof Error ? e.message : 'Unable to load the 9-box grid.')
      } finally {
        if (!cancelled) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    })()
    return () => { cancelled = true }
  }, [readCycle])

  const everyone = React.useMemo(() => data?.employees ?? [], [data])

  // One text per person for the whole grid, so two people who share a name are told apart wherever they are printed.
  const labels = React.useMemo(() => {
    const texts = nineBoxPeopleLabels(everyone, names)
    return Object.fromEntries(everyone.map((person, index) => [person.user_id, texts[index]]))
  }, [everyone, names])

  const placement = React.useMemo(() => placeEmployees(filterPeople(everyone, filters), labels), [everyone, filters, labels])

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        Reading performance ratings and capability measurements…
      </div>
    )
  }

  if (error && !data) {
    // A refusal reads as one ("You do not have access to the 9-box grid..."), not as a fault.
    return <ScreenLoadError screen="the 9-box grid" message={error} />
  }

  if (!data) return null

  const asLink = (target: string) => {
    const href = resolveAccessLink(target)
    return href && href !== '/dashboard' ? href : null
  }
  const requirements = asLink(COMPETENCY_FRAMEWORK_ACCESS_LINK)
  const leftOut = everyone.filter((person) => (person.competencies_unverified ?? 0) + (person.competencies_stale ?? 0) > 0).length
  const departments = departmentOptions(everyone)
  const roles = roleOptions(everyone)
  const open = (next: NineBoxSelection, opener?: Element) => {
    remember(opener)
    setSelection(next)
  }

  // One row: the three dropdowns, Clear filters while one is on, and where the rating is read from at the right end (only when a cycle is selected in the header).
  const filterBar = (
    <DashboardFilters
      ariaLabel="9-Box filters"
      canReset={isFiltered(filters)}
      onReset={() => setFilters(NO_FILTERS)}
      fields={[
        {
          key: 'department', label: 'Department', value: filters.department, options: departments, allLabel: departments.length > 0 ? 'All departments' : 'None recorded',
          disabled: departments.length === 0, title: departments.length === 0 ? 'No department is recorded for these people.' : undefined,
          onChange: (value) => setFilters((state) => ({ ...state, department: value })),
        },
        {
          key: 'center', label: 'Center', value: filters.center, options: centerSelectOptions(centers.centers, 'id'), allLabel: centers.available ? 'All centers' : 'None set up',
          disabled: !centers.available, title: centers.reason ?? undefined,
          onChange: (value) => setFilters((state) => ({ ...state, center: value })),
        },
        {
          key: 'role', label: 'Role', value: filters.role, options: roles, allLabel: roles.length > 0 ? 'All roles' : 'None recorded',
          disabled: roles.length === 0, title: roles.length === 0 ? 'No job role is recorded for these people.' : undefined,
          onChange: (value) => setFilters((state) => ({ ...state, role: value })),
        },
      ]}
      trailing={
        cycleId ? (
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Rating from{ratingFrom === 'cycle' && cycleName ? `: ${cycleName}` : ''}</span>
            <SegmentedControl<RatingFrom>
              ariaLabel="Rating from"
              value={ratingFrom}
              onChange={setRatingFrom}
              options={[{ value: 'latest', label: 'Latest rating' }, { value: 'cycle', label: 'Selected cycle' }]}
            />
          </div>
        ) : undefined
      }
    />
  )

  // The endpoint's own words for why there is nothing to draw, not reworded.
  if (data.note) {
    return (
      <div className="flex flex-col gap-5">
        {cycleId && filterBar}
        <div className="rounded-xl border border-dashed border-border bg-muted/10 p-8 text-center">
          <Users className="mx-auto size-8 text-muted-foreground/50" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-foreground">No grid to draw yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">{data.note}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5" aria-busy={refreshing}>
      <div>
        <h3 className="text-base font-medium text-foreground">Performance and capability</h3>
        <p className="text-xs text-muted-foreground">
          Where each rated person stands on the manager&apos;s rating and on the competencies assessed against their role.
        </p>
      </div>

      {filterBar}

      {error && <p className="text-sm text-foreground" role="alert">{error}</p>}

      <NineBoxView
        placement={placement}
        bands={data.bands}
        labels={labels}
        filtered={isFiltered(filters)}
        leftOut={leftOut}
        nextSteps={{ noRole: requirements ? `${requirements}?tab=requirements` : null, notAssessed: asLink(LMS_ASSESSMENTS_ACCESS_LINK) }}
        onOpenBox={(key, opener) => open({ kind: 'box', key }, opener)}
        onOpenPerson={(userId, opener) => open({ kind: 'person', userId, fromBox: null }, opener)}
      />

      <NineBoxSheet
        selection={selection}
        placement={placement}
        bands={data.bands}
        labels={labels}
        onClose={() => setSelection(null)}
        onOpenPerson={(userId, fromBox) => setSelection({ kind: 'person', userId, fromBox })}
        onBackToBox={(key) => setSelection({ kind: 'box', key })}
        onOpenReview={onOpenReview ? (person: NineBoxEmployee) => onOpenReview({ userId: person.user_id, name: labels[person.user_id] ?? `Employee ${person.user_id}`, cycleId: readCycle }) : undefined}
        profileHref={asLink(TALENT_EMPLOYEE_PROFILES_ACCESS_LINK)}
        onCloseAutoFocus={onCloseAutoFocus}
      />
    </div>
  )
}

