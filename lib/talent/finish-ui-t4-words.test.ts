/**
 * THE ONBOARDING CENTER, REWORKED (25 Dec 2026, Talent UI rework, track T4): the words, the pure rules and the source gates.
 *
 * Pinned here without a screen:
 *   - the one-sentence summary of the page and of the probation list: built from the numbers, singular and plural agreeing, never a number without what it counts;
 *   - the lifecycle timeline as months (newest first, milestones and activity merged, the month read from the written date and never through a Date);
 *   - the deduction flags in HRIT's own words (Y / N), whatever an older row holds, and the salary-structure sentence;
 *   - `?action=new-journey` leaves the address bar clean and nothing else in it;
 *   - the source gates the owner asked for: no dollar icon, no "No hire selected" card, no sidebar, no fake breadcrumb, no tiny type and no icon tile in the folder; the owner's design rules
 *     (lib/talent/my-test-kit.ts `designBreaches`) hold for the files that were rebuilt; the dashboard's access link is untouched.
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { designBreaches } from './my-test-kit'
import {
  ACTION_PARAM,
  NEW_JOURNEY_ACTION,
  joinClauses,
  kpiAriaLabel,
  onboardingSummary,
  probationSentence,
  stageStatusWord,
  timelineMonths,
  withoutActionParam,
  workstreamStatusVariant,
} from '../../components/domain/talent/onboarding/onboarding-shared'
import { flagState, salaryStructureSentence } from '../../components/domain/talent/onboarding/onboarding-tabs'
import { HRIT_SALARY_STRUCTURE_ACCESS_LINK, TALENT_ONBOARDING_ACCESS_LINK } from '../gtg-navigation'
import type { OnbTimeline, OnbTimelineEntry } from '../../services/talent/onboarding'

const ROOT = join(__dirname, '..', '..')
const FOLDER = join(ROOT, 'components/domain/talent/onboarding')
const source = (name: string) => readFileSync(join(FOLDER, name), 'utf8').replace(/\r\n/g, '\n')

const totals = (over: Partial<Parameters<typeof onboardingSummary>[0] & object> = {}) => ({
  total_journeys: 9, open_journeys: 4, total_tasks: 60, completed_tasks: 20, overdue_tasks: 5, completion_pct: 33, probation_due: 3, first_day_thisweek: 2, ...over,
})

describe('the sentence at the top of the page', () => {
  it('says who is being onboarded and what needs a hand, from the totals', () => {
    assert.equal(onboardingSummary(totals()), '4 people are being onboarded: 2 start this week, 5 tasks are overdue and 3 probation decisions are due.')
  })

  it('agrees in number: one person, one task, one decision, one start', () => {
    assert.equal(
      onboardingSummary(totals({ open_journeys: 1, first_day_thisweek: 1, overdue_tasks: 1, probation_due: 1 })),
      '1 person is being onboarded: 1 starts this week, 1 task is overdue and 1 probation decision is due.',
    )
  })

  it('says "no task is overdue" when there are tasks and none is late, and leaves out what is zero', () => {
    assert.equal(onboardingSummary(totals({ overdue_tasks: 0, first_day_thisweek: 0, probation_due: 0 })), '4 people are being onboarded: no task is overdue.')
    assert.equal(onboardingSummary(totals({ overdue_tasks: 0, total_tasks: 0, first_day_thisweek: 0, probation_due: 0 })), '4 people are being onboarded.')
  })

  it('is honest about an empty organisation, and about nobody being in flight', () => {
    assert.match(onboardingSummary(totals({ total_journeys: 0, open_journeys: 0 })) ?? '', /^Nobody is being onboarded yet\./)
    assert.equal(onboardingSummary(totals({ open_journeys: 0, probation_due: 2 })), 'Nobody is being onboarded right now: 2 probation decisions are due.')
    assert.equal(onboardingSummary(totals({ open_journeys: 0, probation_due: 0 })), 'Nobody is being onboarded right now.')
  })

  it('says nothing until the totals have arrived', () => {
    assert.equal(onboardingSummary(null), null)
    assert.equal(onboardingSummary(undefined), null)
  })

  it('joins clauses the way a person writes them', () => {
    assert.equal(joinClauses([]), '')
    assert.equal(joinClauses(['a']), 'a')
    assert.equal(joinClauses(['a', 'b']), 'a and b')
    assert.equal(joinClauses(['a', 'b', 'c']), 'a, b and c')
  })

  it('keeps the figure and where a card leads in the name of a key-figure card', () => {
    const label = kpiAriaLabel({ id: 'probation-due', title: 'Probation due', value: '3', subtitle: 'in the next 30 days' })
    assert.equal(label, 'Probation due: 3. in the next 30 days. Open the list')
    assert.match(kpiAriaLabel({ id: 'onboarding-completion', title: 'Completion', value: '33%', subtitle: 'of tasks' }), /Show the pending tasks$/)
  })
})

describe('the sentence of the probation list', () => {
  it('counts what is waiting and what was decided', () => {
    assert.equal(
      probationSentence({ total: 7, pending: 3, confirmed: 2, extended: 1, terminated: 1 }),
      '7 hires have a probation window: 3 are waiting for a decision, 2 confirmed, 1 extended and 1 terminated.',
    )
    assert.equal(probationSentence({ total: 1, pending: 1, confirmed: 0, extended: 0, terminated: 0 }), '1 hire has a probation window: 1 is waiting for a decision.')
    assert.equal(probationSentence({ total: 2, pending: 0, confirmed: 2, extended: 0, terminated: 0 }), '2 hires have a probation window: 2 confirmed.')
  })

  it('says so when nobody has a window, and nothing before the counts arrive', () => {
    assert.match(probationSentence({ total: 0, pending: 0, confirmed: 0, extended: 0, terminated: 0 }) ?? '', /^Nobody has a probation window yet\./)
    assert.equal(probationSentence(null), null)
  })
})

describe('the lifecycle timeline as months', () => {
  const entry = (id: string, date: string, source: 'milestone' | 'activity', title = id): OnbTimelineEntry => ({ id, type: 'x', title, detail: null, date, date_label: date, source })
  const timeline: OnbTimeline = {
    milestones: [entry('m-dec', '2026-12-14', 'milestone'), entry('m-oct', '2026-10-30', 'milestone'), entry('m-none', '', 'milestone')],
    activity: [entry('a-dec-late', '2026-12-14', 'activity'), entry('a-dec-early', '2026-12-02', 'activity'), entry('a-jan', '2027-01-04', 'activity')],
  }

  it('groups newest first by month, merges both kinds, and puts a milestone first on a day that has both', () => {
    const months = timelineMonths(timeline)
    assert.deepEqual(months.map((month) => month.label), ['January 2027', 'December 2026', 'October 2026', 'No date'])
    assert.deepEqual(months[1].entries.map((item) => item.id), ['m-dec', 'a-dec-late', 'a-dec-early'])
    assert.deepEqual(months.map((month) => month.key), ['2027-01', '2026-12', '2026-10', 'undated'])
  })

  it('narrows to one kind', () => {
    assert.deepEqual(timelineMonths(timeline, 'milestone').flatMap((month) => month.entries.map((item) => item.id)), ['m-dec', 'm-oct', 'm-none'])
    assert.deepEqual(timelineMonths(timeline, 'activity').flatMap((month) => month.entries.map((item) => item.id)), ['a-jan', 'a-dec-late', 'a-dec-early'])
  })

  it('reads the month from the written date: the last day of a month is not moved by a time zone', () => {
    const months = timelineMonths({ milestones: [entry('x', '2026-12-31', 'milestone'), entry('y', '2027-01-01', 'milestone')], activity: [] })
    assert.deepEqual(months.map((month) => `${month.label}:${month.entries[0].id}`), ['January 2027:y', 'December 2026:x'])
  })

  it('is empty for nothing', () => {
    assert.deepEqual(timelineMonths(null), [])
    assert.deepEqual(timelineMonths({ milestones: [], activity: [] }), [])
  })

  it('says a stage in words, never by its marker alone', () => {
    assert.deepEqual((['completed', 'in_progress', 'pending', 'skipped'] as const).map(stageStatusWord), ['Done', 'In progress', 'Not started', 'Skipped'])
    assert.equal(workstreamStatusVariant('Completed'), 'success')
    assert.equal(workstreamStatusVariant('In Progress'), 'processing')
    assert.equal(workstreamStatusVariant('Not Started'), 'inactive')
  })
})

describe('the deduction flags and the salary structure sentence', () => {
  it('reads every encoding as HRIT does: Y, N, or nothing', () => {
    for (const yes of ['Y', 'y', '1', 1, true, 'yes', 'YES', 'true', ' Y ']) assert.equal(flagState(yes), 'Y', String(yes))
    for (const no of ['N', 'n', '0', 0, false, 'no', 'No', 'false']) assert.equal(flagState(no), 'N', String(no))
    for (const nothing of [null, undefined, '', '  ', 'maybe', 2, 'Y/N']) assert.equal(flagState(nothing), null, String(nothing))
  })

  it('says whether HRIT holds a salary structure, and only when the server told', () => {
    assert.equal(salaryStructureSentence({ exists: true, latest_year: 2026 }), 'Salary structure: set for 2026.')
    assert.equal(salaryStructureSentence({ exists: true, latest_year: null }), 'Salary structure: set.')
    assert.match(salaryStructureSentence({ exists: false, latest_year: null }) ?? '', /^Salary structure: not set\./)
    assert.equal(salaryStructureSentence(null), null)
    assert.equal(salaryStructureSentence(undefined), null)
  })
})

describe('?action=new-journey', () => {
  it('names the key the dashboard sends', () => {
    assert.equal(ACTION_PARAM, 'action')
    assert.equal(NEW_JOURNEY_ACTION, 'new-journey')
  })

  it('takes only the action out of the address and keeps the rest', () => {
    assert.equal(withoutActionParam('/module/talent-management/onboarding', 'action=new-journey'), '/module/talent-management/onboarding')
    assert.equal(withoutActionParam('/module/talent-management/onboarding', 'action=new-journey&offerId=4'), '/module/talent-management/onboarding?offerId=4')
    assert.equal(withoutActionParam('/x', new URLSearchParams('tab=probation&action=new-journey')), '/x?tab=probation')
    assert.equal(withoutActionParam('/x', ''), '/x')
  })
})

describe('the links', () => {
  it('points at the HRIT salary structure, and leaves the dashboard\'s own access link as it was', () => {
    assert.equal(HRIT_SALARY_STRUCTURE_ACCESS_LINK, '/module/hrit-solutions/payroll-management/salary-structure')
    assert.equal(TALENT_ONBOARDING_ACCESS_LINK, '/module/talent-management/onboarding')
  })
})

describe('the source of the Onboarding center', () => {
  const REBUILT = ['onboarding-center.tsx', 'onboarding-tabs.tsx', 'onboarding-hire-strip.tsx', 'onboarding-workstream-sheet.tsx']
  const OURS = [...REBUILT, 'onboarding-shared.tsx', 'onboarding-sheets.tsx']
  const folder = readdirSync(FOLDER).filter((name) => /\.tsx?$/.test(name))

  it('reads the whole folder (a scan of nothing proves nothing)', () => {
    assert.ok(folder.length >= 12, `${folder.length} files`)
    for (const name of OURS) assert.ok(existsSync(join(FOLDER, name)), name)
  })

  it('has no dollar icon and no "No hire selected" card anywhere in the folder', () => {
    for (const name of folder) {
      const text = source(name)
      assert.ok(!/DollarSign/.test(text), `${name}: the dollar icon is back`)
      assert.ok(!/No hire selected/.test(text), `${name}: the "No hire selected" card is back`)
      assert.ok(!/Choose an onboarding journey to see their profile/.test(text), `${name}: the card's sentence is back`)
    }
  })

  it('has no sidebar: the file is gone, nothing imports it, and the screen has no 3-column split', () => {
    assert.equal(existsSync(join(FOLDER, 'onboarding-sidebar.tsx')), false)
    for (const name of folder) assert.ok(!/onboarding-sidebar|OnboardingSidebar/.test(source(name)), name)
    const center = source('onboarding-center.tsx')
    assert.ok(!/xl:col-span-9|xl:col-span-3/.test(center), 'the 9 + 3 split of the main column and the sidebar is back')
    assert.ok(center.includes("'lg:col-span-12'") && center.includes("'lg:col-span-8'"), 'the task table is full width without a hire and eight twelfths with one')
  })

  it('has no fake breadcrumb and no icon tile on a workstream', () => {
    const center = source('onboarding-center.tsx')
    assert.ok(!/<span>Home<\/span>/.test(center) && !/<span>New Hire Journey<\/span>/.test(center), 'the trail of crumbs is back')
    assert.ok(!/workstreamIcon/.test(center), 'the icon of a workstream card is back')
    for (const name of OURS) assert.ok(!/rounded-lg bg-muted\/50 p-2|rounded-lg bg-primary\/10 p-2/.test(source(name)), `${name}: an icon tile is back`)
  })

  it('has no type below 12px anywhere in the files of the screen', () => {
    for (const name of OURS) assert.ok(!/text-\[(9|10|11)px\]/.test(source(name)), `${name}: text-[9|10|11px]`)
  })

  it('keeps to the owner\'s design rules in the files that were rebuilt', () => {
    assert.deepEqual(designBreaches(REBUILT.map((name) => `components/domain/talent/onboarding/${name}`)), [])
  })

  it('writes no red tint (the rule of closure-fe2-red-tint) in the files of the screen', () => {
    for (const name of OURS) assert.ok(!/bg-destructive\/\d+|bg-red-\d+/.test(source(name)), `${name}: a red tint`)
  })

  it('draws the key figures once, as whole-card buttons, with no "View all"', () => {
    const center = source('onboarding-center.tsx')
    assert.equal((center.match(/<KpiCard/g) ?? []).length, 2, 'one for the loading cards and one for the figures: one row')
    assert.ok(!/View all/.test(center) && !/View pending tasks/.test(center))
    assert.ok(/onSelect=\{\(\) => drillIntoKpi\(kpi\)\}/.test(center), 'a card opens what it counts')
  })

  it('uses a real tab list for the four tabs', () => {
    const center = source('onboarding-center.tsx')
    assert.ok(center.includes('<PageTabs') && center.includes('role="tabpanel"'))
  })
})
