import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  CHART_HUES, DUE_SERIES, LEVELS_SERIES, RATINGS_SERIES, centerRows, doNext, dueChart, gapRows, gapsNote, glance, headline, kpiFigures, levelsChart, monthDelta, monthLabels,
  progressRows, ratingsChart, readyFigure, requirementNotes, requirementSlices, trustSegments, wholePercent, type AnalyticsSlot,
} from './dashboard-figures'
import { ANALYTICS, DEV_TENANT_6, IN_ORDER, NOBODY, QUIET_QUEUES, WITH_CENTERS, payload } from './dashboard-fixtures'

/**
 * THE WORDS AND NUMBERS ON THE REDESIGNED DASHBOARD (lib/competency/dashboard-figures.ts), on the real dev tenant-6 shape: 11 people, 5 who can be assessed, 12 requirements
 * (3 met), 56 ratings of which 30 are the person's own. No screen and no server: every sentence on the page is built here from counts, so each can be checked on its own.
 */

describe('dashboard figures - a share of a count', () => {
  it('never rounds a part up to 100, never shows 0 for something that exists, and is 0 for nothing', () => {
    assert.equal(wholePercent(3, 12), 25)
    assert.equal(wholePercent(12, 12), 100)
    assert.equal(wholePercent(999, 1000), 99)
    assert.equal(wholePercent(1, 1000), 1)
    assert.equal(wholePercent(0, 12), 0)
    assert.equal(wholePercent(5, 0), 0)
    assert.equal(wholePercent(-1, 10), 0)
  })
})

describe('dashboard figures - the page in one sentence', () => {
  it('says how many requirements are met, how much of it was checked by someone else, and how many things need a person', () => {
    assert.equal(
      headline(DEV_TENANT_6, 4),
      '25% of 12 role requirements are met. 46% of the ratings behind this were given by an assessor or a test. 4 things need you.',
    )
  })

  it('agrees in number: one thing needs you, nothing needs you, one requirement is met', () => {
    assert.match(headline(DEV_TENANT_6, 1) ?? '', /1 thing needs you\.$/)
    assert.match(headline(DEV_TENANT_6, 0) ?? '', /Nothing needs your attention\.$/)
    const single = { ...DEV_TENANT_6, requirements: { ...DEV_TENANT_6.requirements, total: 1, met: 1 } }
    assert.match(headline(single, 0) ?? '', /^100% of 1 role requirement is met\./)
  })

  it('says so plainly when no role has requirements, or nobody has been rated, instead of printing 0%', () => {
    const noRequirements = { ...DEV_TENANT_6, requirements: { total: 0, met: 0, gap: 0, unmeasured: 0, no_target: 0 } }
    assert.equal(headline(noRequirements, 0), 'No role requirements are set yet, so nobody can be measured. Nothing needs your attention.')

    const unrated = { ...DEV_TENANT_6, evidence: { ratings: 0, self_reported: 0, assessor_rated: 0, last_rated_at: null } }
    assert.match(headline(unrated, 2) ?? '', /Nobody has been rated yet\. 2 things need you\.$/)
  })

  it('has nothing to say when the capability block could not be measured or nobody is in view, so the page explains that itself', () => {
    assert.equal(headline(null, 3), null)
    assert.equal(headline(NOBODY, 0), null)
  })

  it('never uses an exclamation mark', () => {
    for (const attention of [0, 1, 5]) assert.doesNotMatch(headline(DEV_TENANT_6, attention) ?? '', /!/)
  })
})

describe('dashboard figures - are we ready, and can I trust it', () => {
  it('the readiness figure is the share of requirements met, with the people line and what is not rated yet', () => {
    const r = readyFigure(DEV_TENANT_6)
    assert.equal(r.value, '25%')
    assert.equal(r.label, 'of role requirements are met')
    assert.match(r.caption, /0 of 5 people who can be assessed meet every requirement\./)
    assert.match(r.caption, /7 role requirements have not been rated yet\./)
    assert.match(r.caption, /5 of 11 people can be assessed today\./)
  })

  it('with no requirements the figure is a dash, not 0%', () => {
    const r = readyFigure({ ...DEV_TENANT_6, requirements: { total: 0, met: 0, gap: 0, unmeasured: 0, no_target: 0 } })
    assert.equal(r.value, '—')
    assert.equal(r.label, 'no role requirements are set yet')
  })

  it('the trust bar has the checked ratings and the self-ratings, and an Other part only when some rating is neither', () => {
    const t = trustSegments(DEV_TENANT_6)
    assert.equal(t.total, 56)
    assert.deepEqual(t.segments.map((s) => [s.key, s.value, s.fill]), [['checked', 26, 'solid'], ['self', 30, 'striped']])
    assert.equal(t.notRated, 7)

    const other = trustSegments({ ...DEV_TENANT_6, evidence: { ratings: 80, self_reported: 11, assessor_rated: 60, last_rated_at: null } })
    assert.deepEqual(other.segments.map((s) => [s.key, s.value, s.fill]), [['checked', 60, 'solid'], ['self', 11, 'striped'], ['other', 9, 'plain']])
  })
})

describe('dashboard figures - what to do next', () => {
  it('puts what is already late first, then the capability recommendations, and shows only the first three as numbered', () => {
    const next = doNext(payload())
    assert.deepEqual(next.now.map((i) => i.key), ['overdue_plans', 'next_levels', 'next_verify'])
    assert.deepEqual(next.later.map((i) => i.key), ['next_course'])
    assert.equal(next.attention, 4)
    assert.equal(next.now[0].title, '1 development plan is overdue')
    assert.equal(next.now[0].target, 'plans')
    assert.equal(next.now[1].target, 'requirements')
    assert.equal(next.now[2].target, 'assessments')
  })

  it('the order when everything is open, with the right words for each count, and an open assessment is information, not a task', () => {
    const queues = payload().work_queues.map((q) => ({
      ...q,
      count: { my_approvals: 2, pending_reviews: 1, open_assessments: 6, expiring_certifications: 4, overdue_plans: 1, capability_gaps: 5 }[q.key] ?? 0,
    }))
    const next = doNext({ work_queues: queues, capability: DEV_TENANT_6 })

    assert.deepEqual(next.now.map((i) => i.key), ['overdue_plans', 'pending_reviews', 'my_approvals'])
    assert.deepEqual(next.later.map((i) => i.key), ['expiring_certifications', 'next_levels', 'next_verify', 'next_course', 'capability_gaps', 'open_assessments'])
    assert.equal(next.attention, 8, 'the six open assessments are not counted as something that needs a person')
    assert.deepEqual(
      next.now.map((i) => i.title),
      ['1 development plan is overdue', '1 assessment is waiting for review', '2 plans are waiting for your approval'],
    )
    assert.equal(next.later[0].title, '4 credentials expire soon')
    assert.equal(next.later[4].title, '5 gaps need a course')
    assert.equal(next.later[5].title, '6 open assessments')
  })

  it('an organisation in order has nothing to do, and the queues alone are enough when the capability block failed', () => {
    const quiet = doNext({ work_queues: QUIET_QUEUES, capability: IN_ORDER })
    assert.deepEqual([quiet.now, quiet.later, quiet.attention], [[], [], 0])

    const noCapability = doNext({ work_queues: payload().work_queues, capability: null })
    assert.deepEqual(noCapability.now.map((i) => i.key), ['overdue_plans'])
  })
})

describe('dashboard figures - gaps, centres, progress and the library line', () => {
  it('a gap row says the level, who is below, who is not rated and whether a course exists, and where Fix goes', () => {
    const [first] = gapRows(DEV_TENANT_6.top_gaps)
    assert.equal(first.label, 'Secure Software Engineering')
    assert.equal(first.valueLabel, '1 below')
    assert.equal(first.detail, 'Needs level 3, mandatory · 1 not rated · no course yet')
    assert.equal(first.hasCourse, false)
    assert.match(first.ariaLabel, /1 person is below the level\. Open the gap inbox$/)

    const withCourse = gapRows([{ ...DEV_TENANT_6.top_gaps[0], has_course: true, required: null, mandatory: false, people_below: 4, people_unmeasured: 0 }])[0]
    assert.equal(withCourse.detail, 'No level set · course linked')
    assert.match(withCourse.ariaLabel, /4 people are below the level\. Open assignments$/)
  })

  it('says how many gaps there are in all only when the server tells, and never claims more than it shows', () => {
    assert.equal(gapsNote(DEV_TENANT_6), undefined, 'an older server sends no total')
    assert.equal(gapsNote({ ...DEV_TENANT_6, top_gaps_total: 38 }), 'Showing the 2 biggest of 38 gaps.')
    assert.equal(gapsNote({ ...DEV_TENANT_6, top_gaps_total: 2 }), undefined, 'all of them are shown')
  })

  it('a centre is the share of its assessed people who meet every requirement; a centre nobody can be assessed in says so; "no center" is not a filter', () => {
    const [adajan, pal, none] = centerRows(WITH_CENTERS.by_center)
    assert.deepEqual([adajan.valueLabel, adajan.value, adajan.centerId], ['50%', 50, '54'])
    assert.equal(adajan.detail, '1 of 2 assessed people meet every requirement · 2 people')
    assert.equal(pal.valueLabel, 'Not assessed')
    assert.equal(pal.detail, '2 people, none can be assessed yet')
    assert.deepEqual([none.key, none.centerId], ['none', null])
  })

  it('progress is in plain sentence case, a measured 0% stays 0%, and nothing to measure is null (never 0%)', () => {
    const rows = progressRows(payload().progress)
    assert.deepEqual(rows.map((r) => [r.label, r.percent]), [
      ['Job roles mapped', 38],
      ['Assessments completed', null],
      ['Credentials valid', null],
      ['Development plans completed', 0],
    ])
    assert.equal(rows[0].detail, '3 of 8')
    // a percentage the server sent for a total of 0 is still "nothing to measure"
    assert.equal(progressRows([{ key: 'assessment', title: 'x', percent: 50, current: 0, total: 0, sub: '' }])[0].percent, null)
  })

  it('the library line counts what exists, in plural-correct plain words', () => {
    assert.deepEqual(glance(payload().summary).map((g) => `${g.value} ${g.label}`), [
      '30 competencies',
      '10 active frameworks',
      '3 of 8 job roles mapped',
      '0 active assessments',
      '0 valid credentials',
      '1 active development plan',
    ])
    assert.deepEqual(glance([{ key: 'something_new', label: 'Something New', value: 2, desc: '' }]).map((g) => g.label), ['something new'])
  })
})

describe('dashboard figures - the six key figures', () => {
  const slot = (data: typeof ANALYTICS | null = ANALYTICS, status: 'loading' | 'ready' | 'error' | 'unavailable' = 'ready'): AnalyticsSlot => ({ status, data })

  it('reads each figure off the counts the server sent, with the count it is out of, on the real dev tenant-6 shape', () => {
    const [met, ready, checked, gaps, attention, ratings] = kpiFigures(DEV_TENANT_6, 4, slot())

    assert.deepEqual([met.key, met.value, met.caption], ['met', '25%', '3 of 12 role requirements'])
    assert.deepEqual([ready.value, ready.caption], ['0', 'of 5 people who can be assessed'])
    assert.deepEqual([checked.value, checked.caption, checked.showTrust], ['46%', '26 of 56 ratings', true])
    assert.deepEqual([gaps.value, gaps.caption], ['2', 'competencies · 2 people below a level'])
    assert.deepEqual([attention.value, attention.caption], ['4', 'things are waiting on a person'])
    assert.deepEqual([ratings.value, ratings.caption, ratings.state], ['9', 'ratings given', 'ready'])
  })

  it('the gap figure is the TOTAL number of gaps when the server says it, not the length of the shortened list', () => {
    const withTotal = { ...DEV_TENANT_6, top_gaps_total: 38 }
    assert.equal(kpiFigures(withTotal, 0, slot())[3].value, '38')
    assert.equal(kpiFigures(DEV_TENANT_6, 0, slot())[3].value, '2', 'an older server: the list it sent is all there is to count')
  })

  it('agrees in number, and says plainly what nothing means', () => {
    const one = { ...DEV_TENANT_6, top_gaps_total: 1, people: { ...DEV_TENANT_6.people, with_gap: 1, assessable: 1, meeting_all: 1 }, evidence: { ...DEV_TENANT_6.evidence, ratings: 1, assessor_rated: 1, self_reported: 0 }, requirements: { ...DEV_TENANT_6.requirements, total: 1, met: 1 } }
    const [met, ready, checked, gaps, attention] = kpiFigures(one, 1, slot())
    assert.equal(met.caption, '1 of 1 role requirement')
    assert.equal(ready.caption, 'of 1 person who can be assessed')
    assert.equal(checked.caption, '1 of 1 rating')
    assert.equal(gaps.caption, 'competency · 1 person below a level')
    assert.equal(attention.caption, 'thing is waiting on a person')

    const [, , , noGaps, noAttention] = kpiFigures({ ...DEV_TENANT_6, top_gaps: [], people: { ...DEV_TENANT_6.people, with_gap: 0 } }, 0, slot())
    assert.equal(noGaps.caption, 'Nobody measured is below a level')
    assert.equal(noGaps.target, null)
    assert.equal(noAttention.caption, 'Nothing is waiting on a person')
    assert.equal(noAttention.target, null)
  })

  it('a dash, not 0%, when there is nothing to take a share of', () => {
    const [met, , checked] = kpiFigures({ ...DEV_TENANT_6, requirements: { ...DEV_TENANT_6.requirements, total: 0, met: 0 }, evidence: { ...DEV_TENANT_6.evidence, ratings: 0, assessor_rated: 0, self_reported: 0 } }, 0, slot())
    assert.deepEqual([met.value, met.caption, met.target], ['—', 'No role requirements are set yet', 'requirements'])
    assert.deepEqual([checked.value, checked.caption, checked.showTrust], ['—', 'Nobody has been rated yet', false])
  })

  it('where a card goes: the gaps to the gap inbox, the needs-attention card to the list, and nothing else is a link', () => {
    const targets = kpiFigures(DEV_TENANT_6, 4, slot()).map((f) => f.target)
    assert.deepEqual(targets, [null, null, null, 'gapInbox', 'doNext', null])
  })

  it('the ratings card: this month against last month in words, a missing month compares with nothing, and the feed states are honest', () => {
    const rows = (a: [number, number], b: [number, number]) => slot({ ...ANALYTICS, ratings_by_month: [{ month: '2026-11', checked: a[0], self: a[1] }, { month: '2026-12', checked: b[0], self: b[1] }] })

    assert.equal(kpiFigures(DEV_TENANT_6, 0, rows([3, 0], [5, 1]))[5].delta?.text, '3 more than last month')
    assert.equal(kpiFigures(DEV_TENANT_6, 0, rows([5, 1], [1, 0]))[5].delta?.text, '5 fewer than last month')
    assert.equal(kpiFigures(DEV_TENANT_6, 0, rows([2, 1], [3, 0]))[5].delta?.direction, 'flat')
    assert.equal(kpiFigures(DEV_TENANT_6, 0, rows([0, 0], [0, 0]))[5].delta, undefined, 'nothing in either month: no comparison')
    assert.equal(kpiFigures(DEV_TENANT_6, 0, slot({ ...ANALYTICS, ratings_by_month: [{ month: '2026-12', checked: 2, self: 0 }] }))[5].delta, undefined, 'one month only: nothing to compare with')

    assert.equal(kpiFigures(DEV_TENANT_6, 0, slot(null, 'loading'))[5].state, 'loading')
    assert.equal(kpiFigures(DEV_TENANT_6, 0, slot(null, 'unavailable'))[5].state, 'unavailable')
    assert.equal(kpiFigures(DEV_TENANT_6, 0, slot(null, 'error'))[5].state, 'unavailable')
    assert.equal(kpiFigures(DEV_TENANT_6, 0, slot({ ...ANALYTICS, ratings_by_month: null }))[5].state, 'unavailable', 'a section the server could not measure is not shown as 0')
    // while a newer request loads, the last answer stays on screen instead of flashing a placeholder
    assert.equal(kpiFigures(DEV_TENANT_6, 0, slot(ANALYTICS, 'loading'))[5].state, 'ready')
  })

  it('monthDelta: more, fewer, the same, and nothing', () => {
    assert.deepEqual(monthDelta(5, 2), { text: '3 more than last month', direction: 'up' })
    assert.deepEqual(monthDelta(1, 1001), { text: '1,000 fewer than last month', direction: 'down' })
    assert.deepEqual(monthDelta(4, 4), { text: 'The same as last month', direction: 'flat' })
    assert.equal(monthDelta(0, 0), undefined)
  })
})

describe('dashboard figures - the charts', () => {
  it('month names: short on the axis (a January shows its year), long in the hover card and the table, and nonsense is refused', () => {
    assert.deepEqual(monthLabels('2026-07'), { short: 'Jul', long: 'July 2026' })
    assert.deepEqual(monthLabels('2027-01'), { short: 'Jan ’27', long: 'January 2027' })
    assert.deepEqual(monthLabels('2026-12'), { short: 'Dec', long: 'December 2026' })
    for (const bad of ['', '2026-13', '2026-00', '26-07', '2026-7', 'July']) assert.equal(monthLabels(bad), null, `"${bad}" is not a month`)
  })

  it('ratings: six months in order, checked and self-rated, and a total that is 0 only when nothing was rated', () => {
    const chart = ratingsChart(ANALYTICS.ratings_by_month!)
    assert.deepEqual(chart.data.map((d) => d.label), ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])
    assert.deepEqual(chart.data[1], { label: 'Aug', fullLabel: 'August 2026', values: { checked: 40, self: 20 } })
    assert.equal(chart.total, 91)
    assert.equal(ratingsChart([{ month: '2026-07', checked: 0, self: 0 }]).total, 0)
    assert.equal(ratingsChart([{ month: 'bad', checked: 5, self: 5 }]).data.length, 0, 'a row with no real month is dropped, not guessed')
  })

  it('levels: always the five, in order, with 0 where the server sent nothing, and any level outside 1 to 5 ignored', () => {
    const chart = levelsChart([{ level: 3, count: 7 }, { level: 1, count: 2 }, { level: 9, count: 100 }])
    assert.deepEqual(chart.data.map((d) => [d.label, d.values.count]), [['Level 1', 2], ['Level 2', 0], ['Level 3', 7], ['Level 4', 0], ['Level 5', 0]])
    assert.equal(chart.total, 9)
    assert.equal(levelsChart([]).total, 0)
  })

  it('coming due: the next six months by kind, and a total', () => {
    const chart = dueChart(ANALYTICS.due_by_month!)
    assert.equal(chart.data.length, 6)
    assert.deepEqual(chart.data[0], { label: 'Dec', fullLabel: 'December 2026', values: { assessments: 2, credentials: 1, plans: 1, learning: 3 } })
    assert.equal(chart.data[1].label, 'Jan ’27')
    assert.equal(chart.total, 11)
  })

  it('the same kind of thing is the same hue on every chart, the four due kinds are four different hues, and the self-rated series is the checked hue striped', () => {
    assert.equal(CHART_HUES.checked, CHART_HUES.assessments)
    assert.equal(new Set(DUE_SERIES.map((s) => s.color)).size, 4)
    assert.equal(RATINGS_SERIES[0].color, RATINGS_SERIES[1].color)
    assert.equal(RATINGS_SERIES[1].texture, 'striped')
    assert.equal(RATINGS_SERIES[0].texture, undefined)
    assert.deepEqual(LEVELS_SERIES.map((s) => s.key), ['count'])
    for (const s of [...RATINGS_SERIES, ...LEVELS_SERIES, ...DUE_SERIES]) assert.match(s.color, /^var\(--/, `${s.key} uses a colour token, never a hex`)
  })

  it('the ring: met, below the level, not rated yet (and no level set only when there is one) always add up to the total', () => {
    const slices = requirementSlices(DEV_TENANT_6)
    assert.deepEqual(slices.map((s) => [s.key, s.value]), [['met', 3], ['gap', 2], ['unmeasured', 7]])
    assert.equal(slices.reduce((n, s) => n + s.value, 0), DEV_TENANT_6.requirements.total)

    const withNoTarget = requirementSlices({ ...DEV_TENANT_6, requirements: { total: 14, met: 3, gap: 2, unmeasured: 7, no_target: 2 } })
    assert.deepEqual(withNoTarget.map((s) => s.key), ['met', 'gap', 'unmeasured', 'no_target'])
    assert.equal(withNoTarget[3].texture, 'striped')
    assert.equal(withNoTarget.reduce((n, s) => n + s.value, 0), 14)
  })

  it('the sentences under the ring: who is fully ready, then what stops people being assessed', () => {
    assert.deepEqual(requirementNotes(DEV_TENANT_6).slice(0, 2), [
      '0 of 5 people who can be assessed meet every requirement.',
      '5 of 11 people can be assessed today.',
    ])
    assert.ok(requirementNotes(DEV_TENANT_6).some((l) => /5 of 8 job roles in use have no requirement levels yet\./.test(l)))
    assert.equal(requirementNotes(NOBODY)[0], '0 of 0 people can be assessed today.', 'with nobody who can be assessed there is no "meets every requirement" line')
  })
})
