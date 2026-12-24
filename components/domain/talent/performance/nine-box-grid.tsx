'use client'

import * as React from 'react'
import { AlertCircle, Loader2, Users } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getLaravelContext } from '@/lib/laravel-context'
import { nineBoxService, type NineBox, type NineBoxEmployee } from '@/services/competency/nine-box'
import { ScreenLoadError } from '../onboarding/screen-access'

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

/** Rows are capability high→low so the grid reads like the conventional 9-box. */
const CAPABILITY_ROWS = ['high', 'medium', 'low'] as const
const PERFORMANCE_COLS = ['low', 'medium', 'high'] as const

/** The conventional names. Shown so a box is more than a coordinate. */
const BOX_LABELS: Record<string, string> = {
  'high:high':     'Star',
  'high:medium':   'High performer',
  'high:low':      'High impact, low capability',
  'medium:high':   'High potential',
  'medium:medium': 'Core',
  'medium:low':    'Inconsistent',
  'low:high':      'Under-used capability',
  'low:medium':    'Developing',
  'low:low':       'Needs attention',
}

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

export function NineBoxGrid({ names = {} }: { names?: Record<string, string> } = {}) {
  const [data, setData] = React.useState<NineBox | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await nineBoxService.get(getLaravelContext())
        if (!cancelled) setData(res.data)
      } catch (e) {
        // A REFUSAL IS NOT AN EMPTY GRID. The endpoint is admin/HR only and
        // returns 403 to anyone else; rendering that as "nobody to show" would
        // read as a fact about the workforce.
        if (!cancelled) setError(e instanceof Error ? e.message : 'Unable to load the 9-box grid.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [])

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        Reading performance ratings and capability measurements…
      </div>
    )
  }

  if (error) {
    // A refusal reads as one ("You do not have access to the 9-box grid..."), not as a fault.
    return <ScreenLoadError screen="the 9-box grid" message={error} />
  }

  if (!data) return null

  // The endpoint's own words for why there is nothing to draw, not reworded.
  if (data.note) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/10 p-8 text-center">
        <Users className="mx-auto size-8 text-muted-foreground/50" aria-hidden="true" />
        <p className="mt-3 text-sm font-semibold text-foreground">No grid to draw yet</p>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">{data.note}</p>
      </div>
    )
  }

  const unplacedEmployees = data.employees.filter((e) => e.box === null)
  // The list names the first twelve; the rest are counted. Each line's text is worked out for the twelve together, so two people with one name are told apart.
  const shownUnplaced = unplacedEmployees.slice(0, 12)
  const unplacedLabels = nineBoxPeopleLabels(shownUnplaced, names)
  const leftOut = data.employees.filter((e) => (e.competencies_unverified ?? 0) + (e.competencies_stale ?? 0) > 0).length
  const max = Math.max(1, ...Object.values(data.grid))

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-foreground">Performance × Capability</h3>
          <p className="text-xs text-muted-foreground">
            Capability is the weighted roll-up of each employee&apos;s assessed competencies against their role.
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          <span className="font-bold text-foreground">{data.placed}</span> placed
          {data.unplaced > 0 && <> · <span className="font-bold text-amber-600">{data.unplaced}</span> not placeable</>}
        </p>
      </div>

      <div className="flex gap-3">
        {/* Axis label, rotated, so the grid itself stays uncluttered. */}
        <div className="flex w-6 shrink-0 items-center justify-center">
          <span className="whitespace-nowrap text-[10px] font-semibold text-muted-foreground [writing-mode:vertical-rl] rotate-180">
            Capability →
          </span>
        </div>

        <div className="min-w-0 flex-1 overflow-x-auto">
          <div className="grid min-w-[420px] grid-cols-3 gap-2">
            {CAPABILITY_ROWS.map((cap) =>
              PERFORMANCE_COLS.map((perf) => {
                const key = `${perf}:${cap}`
                const n = data.grid[key] ?? 0
                return (
                  <div
                    key={key}
                    className={cn(
                      'rounded-xl border p-3 transition-colors',
                      n > 0 ? 'border-primary/20 bg-primary/5' : 'border-dashed border-border bg-muted/10',
                    )}
                    /*
                     * THE DENSITY TINT, WHICH HAS NEVER RENDERED.
                     *
                     * This read `hsl(var(--primary) / ...)`, but --primary is
                     * already a complete colour - `hsl(221 83% 53%)` in
                     * globals.css - so it expanded to
                     *
                     *     hsl(hsl(221 83% 53%) / 0.1)
                     *
                     * which is not valid CSS. The browser drops an invalid
                     * declaration silently, so every populated box fell back to
                     * the flat bg-primary/5 from the className and the grid
                     * showed no density at all. A heat map with one colour is
                     * just a table - which is the whole point of this component.
                     *
                     * color-mix is what the rest of this codebase uses against
                     * these tokens, and it takes the token as-is.
                     */
                    style={n > 0
                      ? { backgroundColor: `color-mix(in srgb, var(--primary) ${Math.round((0.04 + (n / max) * 0.12) * 100)}%, transparent)` }
                      : undefined}
                  >
                    <p className="text-lg font-bold text-foreground">{n}</p>
                    <p className="mt-0.5 text-[10px] font-semibold leading-tight text-muted-foreground">
                      {BOX_LABELS[key] ?? key}
                    </p>
                  </div>
                )
              }),
            )}
          </div>

          <div className="mt-2 grid min-w-[420px] grid-cols-3 gap-2">
            {PERFORMANCE_COLS.map((p) => (
              <p key={p} className="text-center text-[10px] font-semibold text-muted-foreground">
                {p} performance
              </p>
            ))}
          </div>
        </div>
      </div>

      {/* THE BANDS THAT PRODUCED EACH POSITION. Returned by the server for
          exactly this reason: a box is a conclusion, and a reader should be
          able to see the rule behind it rather than trusting the square. */}
      <p className="text-[11px] text-muted-foreground">
        Bands — performance: low &lt; {data.bands.performance.low}, medium &lt; {data.bands.performance.medium}, then high.
        Capability uses the same 1–5 space: low &lt; {data.bands.capability.low}, medium &lt; {data.bands.capability.medium}.
        The two axes are <span className="font-semibold text-foreground">not rescaled to match</span> — one is a typed
        rating, the other a weighted roll-up.
      </p>

      {/* FO1d: with an engine switch on, a level that rests only on the person's own rating (and would pass) or is too old is left out of the capability axis. Said, not hidden. */}
      {leftOut > 0 && (
        <p className="text-[11px] text-muted-foreground" data-testid="nine-box-left-out">
          <span className="font-semibold text-foreground">{leftOut}</span> {leftOut === 1 ? 'person has' : 'people have'} a level left out of the capability axis because it rests only on their
          own rating or is out of date.
        </p>
      )}

      {/* NOT PLACEABLE — rendered, never dropped. */}
      {unplacedEmployees.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
          <p className="text-xs font-semibold text-amber-600">
            {unplacedEmployees.length} employee{unplacedEmployees.length === 1 ? '' : 's'} cannot be placed
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            They have a performance rating but no capability measurement, so the grid has nothing to place them
            against. They are <span className="font-semibold text-foreground">not</span> shown at low capability —
            that would assert an assessment nobody made. Assess them against their role&apos;s competencies, or map
            competencies to their role if none are set.
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {shownUnplaced.map((e, index) => (
              <li key={e.user_id} className="text-[11px] text-foreground/80">
                {unplacedLabels[index]}
                <span className="text-muted-foreground">
                  {' '}— performance {e.performance},{' '}
                  {e.competencies_required === 0 ? 'no competencies set for their role' : 'no competency assessed'}
                </span>
              </li>
            ))}
            {unplacedEmployees.length > 12 && (
              <li className="text-[11px] text-muted-foreground">…and {unplacedEmployees.length - 12} more</li>
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
