import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import {
  addDays, agendaFor, eventsByDay, formatDay, formatMonth, parseDay, rangeFor, sameMonth, startOfWeekMonday, toIsoDay, type CalendarEvent,
} from '../../components/shared/dashboard/calendar-days'
import { sharePercent } from '../../components/shared/dashboard/trust-bar'

/**
 * THE DASHBOARD KIT (components/shared/dashboard): the date rules, then every building block rendered and clicked.
 *
 * The kit is props-only, so nothing here needs a server. "Today" in the date tests is Tuesday 8 December 2026 (1 Dec 2026 is a Tuesday), built from its parts the same way the
 * kit builds dates, so the tests agree with the kit in every time zone.
 */

afterEach(disposeAll)

const TODAY = new Date(2026, 11, 8)
const day = (iso: string) => parseDay(iso) as Date

const EVENTS: CalendarEvent[] = [
  { date: '2026-11-30', kind: 'plan_due', count: 1, label: '1 plan due', overdue: true },
  { date: '2026-12-08', kind: 'assessment_due', count: 2, label: '2 assessments due', overdue: false },
  { date: '2026-12-20', kind: 'credential_expiry', count: 3, label: '3 credentials expire', overdue: false },
  { date: '2026-12-30', kind: 'cycle_end', count: 1, label: 'Q4 review ends', overdue: false },
]

/* ------------------------------------------------------------------ the date rules */

describe('dashboard kit - dates', () => {
  it('turns a Y-m-d string into a LOCAL date, and refuses anything that is not a real day', () => {
    const d = day('2026-12-09')
    assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate()], [2026, 11, 9])
    for (const bad of ['', '0000-00-00', '2026-02-31', '2026-13-01', '2026-12-9', '09-12-2026', 'tomorrow', '2026-12-09T00:00:00']) {
      assert.equal(parseDay(bad), null, `"${bad}" is not a day`)
    }
    assert.equal(parseDay('2028-02-29')?.getDate(), 29, 'a leap day is real')
    assert.equal(parseDay('2027-02-29'), null)
  })

  it('writes a date back out the way it came in, with no shift across a time-zone edge', () => {
    assert.equal(toIsoDay(new Date(2026, 11, 9)), '2026-12-09')
    assert.equal(toIsoDay(new Date(2026, 0, 1)), '2026-01-01')
    assert.equal(toIsoDay(addDays(new Date(2026, 11, 31), 1)), '2027-01-01')
    assert.equal(formatDay(TODAY), 'Tue 8 Dec')
    assert.equal(formatMonth(TODAY), 'December 2026')
  })

  it('the week starts on Monday', () => {
    assert.equal(toIsoDay(startOfWeekMonday(day('2026-12-09'))), '2026-12-07')
    assert.equal(toIsoDay(startOfWeekMonday(day('2026-12-13'))), '2026-12-07', 'a Sunday belongs to the week before it')
    assert.equal(toIsoDay(startOfWeekMonday(day('2026-12-07'))), '2026-12-07')
  })

  it('drops a row whose date is not a real date instead of guessing', () => {
    const map = eventsByDay([...EVENTS, { date: '0000-00-00', kind: 'plan_due', count: 1, label: 'x', overdue: false }])
    assert.equal([...map.values()].flat().length, 4)
    assert.equal(map.has('0000-00-00'), false)
  })

  it('with no day chosen in the current month, the list is what is overdue and then the next 14 days', () => {
    const a = agendaFor({ events: EVENTS, selected: undefined, month: TODAY, today: TODAY })
    assert.equal(a.heading, 'Overdue and the next 14 days')
    assert.deepEqual(a.entries.map((e) => e.date), ['2026-11-30', '2026-12-08', '2026-12-20'])
    assert.equal(a.showDate, true)

    // nothing overdue: the heading does not claim there is
    const none = agendaFor({ events: EVENTS.filter((e) => !e.overdue), selected: undefined, month: TODAY, today: TODAY })
    assert.equal(none.heading, 'The next 14 days')
  })

  it('a chosen day shows only that day, and a past day that is still open is not hidden', () => {
    const a = agendaFor({ events: EVENTS, selected: day('2026-12-08'), month: TODAY, today: TODAY })
    assert.equal(a.heading, 'Tue 8 Dec')
    assert.deepEqual(a.entries.map((e) => e.label), ['2 assessments due'])
    assert.equal(a.showDate, false)

    const past = agendaFor({ events: EVENTS, selected: day('2026-11-30'), month: day('2026-11-01'), today: TODAY })
    assert.deepEqual(past.entries.map((e) => e.overdue), [true])
  })

  it('looking at another month lists that month, and only that month', () => {
    const jan = agendaFor({ events: EVENTS, selected: undefined, month: day('2027-01-01'), today: TODAY })
    assert.equal(jan.heading, 'January 2027')
    assert.deepEqual(jan.entries, [])

    const nov = agendaFor({ events: EVENTS, selected: undefined, month: day('2026-11-01'), today: TODAY })
    assert.deepEqual(nov.entries.map((e) => e.date), ['2026-11-30'])
  })

  it('asks the server for the six-week grid, plus 60 days back and 14 ahead in the current month, and never more than 120 days', () => {
    // another month: exactly the grid. 1 Jan 2027 is a Friday, so the grid starts on Monday 28 Dec 2026 and runs 42 days
    assert.deepEqual(rangeFor(day('2027-01-01'), TODAY), { from: '2026-12-28', to: '2027-02-07' })
    // the current month: reaches back to 9 Oct (today minus 60 days) so overdue things still show
    assert.deepEqual(rangeFor(day('2026-12-01'), TODAY), { from: '2026-10-09', to: '2027-01-10' })

    const span = (r: { from: string; to: string }) => Math.round((day(r.to).getTime() - day(r.from).getTime()) / 86_400_000)
    for (let m = 0; m < 36; m++) {
      const month = new Date(2025, m, 1)
      for (const t of [new Date(2026, 11, 8), new Date(2026, 0, 31), new Date(2026, 5, 15)]) {
        const r = rangeFor(month, t)
        assert.ok(span(r) <= 120, `${r.from} to ${r.to} is ${span(r)} days`)
        assert.ok(r.from <= r.to)
        if (sameMonth(month, t)) assert.ok(r.to >= toIsoDay(addDays(t, 14)), 'the next 14 days are never cut short')
      }
    }
  })

  it('a share is never rounded up to 100 when it is not all of it, and never shown as 0 when it exists', () => {
    assert.equal(sharePercent(0, 10), 0)
    assert.equal(sharePercent(10, 10), 100)
    assert.equal(sharePercent(999, 1000), 99)
    assert.equal(sharePercent(1, 1000), 1)
    assert.equal(sharePercent(5, 0), 0)
  })
})

/* ------------------------------------------------------------------ the blocks */

describe('dashboard kit - panel', () => {
  it('shows its title, runs its header action, and shows the body when ready', async () => {
    const k = await kit()
    const { Panel } = await import('../../components/shared/dashboard')
    let opened = 0
    await k.render(k.h(Panel, { title: 'Where the gaps are', description: 'quiet line', action: { label: 'See all', onSelect: () => { opened++ }, ariaLabel: 'See all gaps' } }, k.h('p', null, 'the body')))

    assert.equal(k.one('h2')?.textContent, 'Where the gaps are')
    assert.match(k.bodyText(), /quiet line/)
    assert.match(k.bodyText(), /the body/)
    assert.equal(k.one('[role="region"]')?.getAttribute('aria-labelledby'), k.one('h2')?.id, 'the region is named by its title')
    await k.click(k.one('button[aria-label="See all gaps"]')!)
    assert.equal(opened, 1)
  })

  it('fails alone: loading, error and empty each replace only the body, and the error can be retried', async () => {
    const k = await kit()
    const { Panel } = await import('../../components/shared/dashboard')
    let retried = 0
    let launched = 0

    await k.render(k.h(Panel, { title: 'Calendar', state: 'loading' }, k.h('p', null, 'the body')))
    assert.ok(k.one('[role="status"]'))
    assert.doesNotMatch(k.bodyText(), /the body/)

    await k.render(k.h(Panel, { title: 'Calendar', state: 'error', errorText: 'Could not load', onRetry: () => { retried++ } }, k.h('p', null, 'the body')))
    assert.match(k.one('[role="alert"]')?.textContent ?? '', /Could not load/)
    await k.click(k.withText('Try again')!)
    assert.equal(retried, 1)

    await k.render(k.h(Panel, { title: 'Calendar', state: 'empty', emptyText: 'Nothing here', emptyAction: { label: 'Create one', onSelect: () => { launched++ } } }, k.h('p', null, 'the body')))
    assert.match(k.bodyText(), /Nothing here/)
    await k.click(k.withText('Create one')!)
    assert.equal(launched, 1)
    assert.equal(k.one('h2')?.textContent, 'Calendar', 'the title stays in every state')
  })
})

describe('dashboard kit - the readiness figure and its trust bar', () => {
  it('names, counts and percents every part of the bar, so it can be read without seeing it', async () => {
    const k = await kit()
    const { HeroMetric, TrustBar } = await import('../../components/shared/dashboard')
    const segments = [
      { key: 'checked', label: 'Given by an assessor or a test', value: 26, fill: 'solid' },
      { key: 'self', label: 'Self-ratings, not yet checked', value: 30, fill: 'striped' },
    ]
    await k.render(k.h(HeroMetric, { value: '25%', label: 'of role requirements are met', caption: 'Three sentences.' },
      k.h(TrustBar, { segments, total: 56, ariaLabel: '26 of 56 ratings were checked' })))

    assert.equal(k.bodyText().includes('25%'), true)
    assert.equal(k.one('[role="img"]')?.getAttribute('aria-label'), '26 of 56 ratings were checked')
    const items = k.all('li').map((li) => li.textContent?.replace(/\s+/g, ' ').trim())
    assert.deepEqual(items, ['Given by an assessor or a test26 · 46%', 'Self-ratings, not yet checked30 · 54%'])
    // texture as well as shade: the self-rated part is striped, the checked part is solid
    const fills = k.all('[role="img"] > div').map((el) => el.className)
    assert.match(fills[0], /bg-primary(?!\/)/)
    assert.match(fills[1], /repeating-linear-gradient/)
  })

  it('draws an empty bar, not a broken one, when nothing has been rated', async () => {
    const k = await kit()
    const { TrustBar } = await import('../../components/shared/dashboard')
    await k.render(k.h(TrustBar, { segments: [{ key: 'a', label: 'Given by an assessor', value: 0, fill: 'solid' }], total: 0, ariaLabel: 'No ratings' }))
    assert.equal(k.all('[role="img"] > div').length, 0)
    assert.doesNotMatch(k.bodyText(), /NaN|%/)
  })
})

describe('dashboard kit - lists', () => {
  it('the action list numbers the first few, lists the rest quietly, and says so when there is nothing to do', async () => {
    const k = await kit()
    const { ActionList } = await import('../../components/shared/dashboard')
    const picked: string[] = []
    const item = (key: string) => ({ key, title: `Do ${key}`, detail: `why ${key}`, onSelect: () => { picked.push(key) } })

    await k.render(k.h(ActionList, { items: [item('a'), item('b')], more: [item('c')], emptyText: 'Nothing needs your attention.' }))
    assert.deepEqual(k.all('ol > li').map((li) => li.getAttribute('data-action')), ['a', 'b'])
    assert.deepEqual(k.all('ul > li').map((li) => li.getAttribute('data-action')), ['c'])
    assert.match(k.all('ol > li')[0].textContent ?? '', /^1Do a/)
    await k.click(k.one('[data-action="b"] button')!)
    await k.click(k.one('[data-action="c"] button')!)
    assert.deepEqual(picked, ['b', 'c'])

    await k.render(k.h(ActionList, { items: [], emptyText: 'Nothing needs your attention.' }))
    assert.match(k.bodyText(), /Nothing needs your attention\./)
    assert.equal(k.all('button').length, 0, 'no button is offered when there is nothing to do')
  })

  it('ranked bars: the longest bar fills the row, the others are in proportion, and a toggle row says whether it is on', async () => {
    const k = await kit()
    const { RankedBars } = await import('../../components/shared/dashboard')
    let chosen = 0
    await k.render(k.h(RankedBars, {
      ariaLabel: 'Gaps',
      rows: [
        { key: 'a', label: 'Negotiation', value: 24, valueLabel: '24 below', detail: 'Needs level 3', onSelect: () => { chosen++ }, selected: false },
        { key: 'b', label: 'Data analysis', value: 12, valueLabel: '12 below' },
        { key: 'c', label: 'Safe driving', value: 0, valueLabel: '0 below' },
      ],
    }))

    const widths = k.all('li').map((li) => (li.querySelector('[aria-hidden="true"] > div') as HTMLElement | null)?.style.width ?? '')
    assert.deepEqual(widths, ['100%', '50%', '0%'])
    assert.equal(k.one('li[data-row="a"] button')?.getAttribute('aria-pressed'), 'false')
    assert.equal(k.one('li[data-row="b"] button'), null, 'a row with no action is not a button')
    await k.click(k.one('li[data-row="a"] button')!)
    assert.equal(chosen, 1)
  })

  it('a bar that is not empty never disappears: a tiny share still gets a visible stub', async () => {
    const k = await kit()
    const { RankedBars } = await import('../../components/shared/dashboard')
    await k.render(k.h(RankedBars, { ariaLabel: 'x', rows: [{ key: 'a', label: 'A', value: 1, valueLabel: '1' }, { key: 'b', label: 'B', value: 1000, valueLabel: '1000' }] }))
    const first = k.all('li')[0].querySelector('[aria-hidden="true"] > div') as HTMLElement
    assert.equal(first.style.width, '2%')
  })

  it('progress: nothing to measure says "No data yet" (never 0%), and a real 0 still says 0%', async () => {
    const k = await kit()
    const { ProgressList } = await import('../../components/shared/dashboard')
    await k.render(k.h(ProgressList, {
      ariaLabel: 'Progress',
      rows: [
        { key: 'a', label: 'Assessments completed', percent: null, detail: '0 of 0' },
        { key: 'b', label: 'Plans completed', percent: 0, detail: '0 of 1' },
        { key: 'c', label: 'Roles mapped', percent: 38, detail: '3 of 8' },
      ],
    }))
    const rows = k.all('li').map((li) => li.textContent?.replace(/\s+/g, ' ').trim())
    assert.deepEqual(rows, ['Assessments completedNo data yet', 'Plans completed0%0 of 1', 'Roles mapped38%3 of 8'])
  })

  it('activity: who, what and when, or a plain sentence when there is none', async () => {
    const k = await kit()
    const { ActivityList } = await import('../../components/shared/dashboard')
    await k.render(k.h(ActivityList, { ariaLabel: 'Recent activity', emptyText: 'No recent activity.', rows: [{ id: 1, actor: 'Asha', action: 'Approved a plan', time: '2 hours ago' }] }))
    assert.match(k.bodyText(), /Asha/)
    assert.match(k.bodyText(), /Approved a plan/)
    await k.render(k.h(ActivityList, { ariaLabel: 'Recent activity', emptyText: 'No recent activity.', rows: [] }))
    assert.match(k.bodyText(), /No recent activity\./)
  })

  it('the glance strip is one quiet line of links, and draws nothing when there are none', async () => {
    const k = await kit()
    const { GlanceStrip } = await import('../../components/shared/dashboard')
    const opened: string[] = []
    await k.render(k.h(GlanceStrip, { ariaLabel: 'Library at a glance', items: [{ key: 'c', value: '412', label: 'competencies', onSelect: () => { opened.push('c') } }] }))
    assert.equal(k.one('nav')?.getAttribute('aria-label'), 'Library at a glance')
    await k.click(k.all('nav button')[0])
    assert.deepEqual(opened, ['c'])
    await k.render(k.h(GlanceStrip, { ariaLabel: 'Library at a glance', items: [] }))
    assert.equal(k.one('nav'), null)
  })
})

describe('dashboard kit - controls and frame', () => {
  it('the segmented control says which side is pressed, and pressing the side already shown does nothing', async () => {
    const k = await kit()
    const { SegmentedControl } = await import('../../components/shared/dashboard')
    const picked: string[] = []
    await k.render(k.h(SegmentedControl, {
      ariaLabel: 'Show figures for', value: 'a', onChange: (v: string) => { picked.push(v) },
      options: [{ value: 'a', label: 'Whole organisation' }, { value: 'b', label: 'My direct reports' }],
    }))
    assert.equal(k.withText('Whole organisation')?.getAttribute('aria-pressed'), 'true')
    await k.click(k.withText('Whole organisation')!)
    await k.click(k.withText('My direct reports')!)
    assert.deepEqual(picked, ['b'])
  })

  it('filters: each dropdown has its label as its name, and Clear appears only while something is filtered', async () => {
    const k = await kit()
    const { DashboardFilters } = await import('../../components/shared/dashboard')
    let cleared = 0
    const fields = [
      { key: 'center', label: 'Center', value: 'all', options: [{ label: 'Adajan', value: '54' }], onChange: () => undefined, disabled: true, allLabel: 'None set up', title: 'No centers' },
      { key: 'department', label: 'Department', value: 'all', options: [], onChange: () => undefined },
    ]
    await k.render(k.h(DashboardFilters, { fields, onReset: () => { cleared++ }, canReset: false }))
    assert.equal(k.one('button[aria-label="Center"]')?.hasAttribute('disabled'), true)
    assert.ok(k.one('button[aria-label="Department"]'))
    assert.equal(k.withText('Clear filters'), null, 'a quiet page stays quiet')

    await k.render(k.h(DashboardFilters, { fields, onReset: () => { cleared++ }, canReset: true }))
    await k.click(k.withText('Clear filters')!)
    assert.equal(cleared, 1)
  })

  it('the page frame: one h1, the summary under it, actions beside it, the filters, then the cards', async () => {
    const k = await kit()
    const { DashboardPage } = await import('../../components/shared/dashboard')
    await k.render(k.h(DashboardPage, {
      eyebrow: 'Capability Intelligence', title: 'Dashboard', summary: '62% of 412 role requirements are met.',
      actions: k.h('button', null, 'Create'), toolbar: k.h('div', { 'data-testid': 'bar' }, 'filters'), note: 'a quiet note',
    }, k.h('p', { 'data-testid': 'cards' }, 'cards')))

    assert.equal(k.all('h1').length, 1)
    assert.equal(k.one('h1')?.textContent, 'Dashboard')
    assert.match(k.bodyText(), /62% of 412 role requirements are met\./)
    assert.ok(k.withText('Create'))
    assert.ok(k.one('[data-testid="bar"]'))
    assert.match(k.bodyText(), /a quiet note/)
    assert.ok(k.one('[data-testid="cards"]'))
  })
})

describe('dashboard kit - calendar', () => {
  it('draws the month, the list for today, and opens the screen for an event', async () => {
    const k = await kit()
    const { MiniCalendar } = await import('../../components/shared/dashboard')
    const { ClipboardCheck } = await import('lucide-react')
    const opened: string[] = []
    await k.render(k.h(MiniCalendar, {
      events: EVENTS, month: TODAY, onMonthChange: () => undefined, selected: undefined, onSelect: () => undefined, today: TODAY,
      kinds: { assessment_due: { icon: ClipboardCheck } }, onOpenEvent: (e: CalendarEvent) => { opened.push(e.kind) },
    }))

    assert.match(k.bodyText(), /December 2026/)
    assert.match(k.bodyText(), /Overdue and the next 14 days/)
    const rows = k.all('li[data-event]')
    assert.deepEqual(rows.map((r) => r.getAttribute('data-event')), ['plan_due', 'assessment_due', 'credential_expiry'])
    assert.match(rows[0].textContent ?? '', /Overdue/, 'overdue is said in words, not only in colour')

    await k.click(rows[1].querySelector('button')!)
    assert.deepEqual(opened, ['assessment_due'])
  })

  it('a day button says what is on it, and the month can be paged', async () => {
    const k = await kit()
    const { MiniCalendar } = await import('../../components/shared/dashboard')
    const months: Date[] = []
    await k.render(k.h(MiniCalendar, {
      events: EVENTS, month: TODAY, onMonthChange: (m: Date) => { months.push(m) }, selected: undefined, onSelect: () => undefined, today: TODAY, kinds: {}, onOpenEvent: () => undefined,
    }))

    const eighth = k.all('button').find((b) => /Tuesday 8 December 2026/.test(b.getAttribute('aria-label') ?? ''))
    assert.ok(eighth, 'the day button for 8 December exists')
    assert.match(eighth!.getAttribute('aria-label') ?? '', /2 items scheduled/)
    const quiet = k.all('button').find((b) => /Wednesday 9 December 2026/.test(b.getAttribute('aria-label') ?? ''))
    assert.doesNotMatch(quiet?.getAttribute('aria-label') ?? '', /scheduled/)

    const next = k.all('button').find((b) => /next month/i.test(b.getAttribute('aria-label') ?? ''))
    assert.ok(next, 'a next-month button exists')
    await k.click(next!)
    assert.equal(months.length, 1)
    assert.equal(months[0].getMonth(), 0, 'January')
  })

  it('the previous / next arrows stay inside the calendar: their container is positioned, so they cannot jump to the corners of the page', async () => {
    const k = await kit()
    const { MiniCalendar } = await import('../../components/shared/dashboard')
    await k.render(k.h(MiniCalendar, {
      events: EVENTS, month: TODAY, onMonthChange: () => undefined, selected: undefined, onSelect: () => undefined, today: TODAY, kinds: {}, onOpenEvent: () => undefined,
    }))
    for (const name of [/previous month/i, /next month/i]) {
      const arrow = k.all('button').find((b) => name.test(b.getAttribute('aria-label') ?? ''))!
      // button > nav > months: the arrows are absolutely positioned inside `nav`, which anchors to the nearest positioned ancestor
      const months = arrow.parentElement!.parentElement!
      assert.match(months.className, /(^|\s)relative(\s|$)/, 'the element the arrows anchor to must be positioned')
    }
  })

  it('an empty month says nothing is scheduled and offers the one useful action', async () => {
    const k = await kit()
    const { MiniCalendar } = await import('../../components/shared/dashboard')
    let launched = 0
    await k.render(k.h(MiniCalendar, {
      events: [], month: TODAY, onMonthChange: () => undefined, selected: undefined, onSelect: () => undefined, today: TODAY, kinds: {}, onOpenEvent: () => undefined,
      emptyAction: { label: 'Launch an assessment', onSelect: () => { launched++ } },
    }))
    assert.match(k.bodyText(), /Nothing scheduled/)
    await k.click(k.withText('Launch an assessment')!)
    assert.equal(launched, 1)
  })
})

describe('dashboard kit - key figure cards', () => {
  it('a card is a label, one figure, what it counts and (only when given) a change in words; it is a button only when it opens something', async () => {
    const k = await kit()
    const { KpiCard, KPI_GRID } = await import('../../components/shared/dashboard')
    let opened = 0

    await k.render(k.h('div', { className: KPI_GRID },
      k.h(KpiCard, { label: 'Requirements met', value: '25%', caption: '3 of 12 role requirements', testId: 'a' }),
      k.h(KpiCard, { label: 'Ratings this month', value: '9', caption: 'ratings given', delta: { text: '3 more than last month', direction: 'up' }, testId: 'b' }),
      k.h(KpiCard, { label: 'Open gaps', value: '2', caption: 'competencies', onSelect: () => { opened++ }, ariaLabel: 'Open gaps: 2. Open the gap inbox', testId: 'c' }),
    ))
    const text = (id: string) => (k.one(`[data-testid="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()

    assert.equal(text('a'), 'Requirements met25%3 of 12 role requirements')
    assert.equal(text('b'), 'Ratings this month9ratings given3 more than last month')
    assert.equal(k.all('[data-testid="a"] button, [data-testid="b"] button').length, 0, 'a card with nowhere to go is not a button')
    const button = k.one('[data-testid="c"] button')!
    assert.equal(button.getAttribute('aria-label'), 'Open gaps: 2. Open the gap inbox')
    await k.click(button)
    assert.equal(opened, 1)
    assert.match(k.one('[data-testid="a"]')?.parentElement?.className ?? '', /grid-cols-2/, 'two across on a phone')
    assert.match(k.one('[data-testid="a"]')?.parentElement?.className ?? '', /xl:grid-cols-6/, 'six across on a wide screen')
  })

  it('a card that is loading shows a placeholder, and one the server cannot send says so with a dash instead of a number', async () => {
    const k = await kit()
    const { KpiCard } = await import('../../components/shared/dashboard')
    const onSelect = () => undefined

    await k.render(k.h('div', null,
      k.h(KpiCard, { label: 'A', value: '1', caption: 'x', state: 'loading', onSelect, testId: 'l' }),
      k.h(KpiCard, { label: 'B', value: '2', caption: 'y', state: 'unavailable', onSelect, testId: 'u' }),
    ))
    assert.ok(k.one('[data-testid="l"] [role="status"]'))
    assert.doesNotMatch(k.one('[data-testid="l"]')?.textContent ?? '', /\b1\b/)
    assert.equal((k.one('[data-testid="u"]')?.textContent ?? '').replace(/\s+/g, ' ').trim(), 'B—Not available on this server yet')
    assert.equal(k.all('button').length, 0, 'a card with no figure is never a button')
  })

  it('the slim trust bar has no legend but is still described for a screen reader', async () => {
    const k = await kit()
    const { TrustBar } = await import('../../components/shared/dashboard')
    await k.render(k.h(TrustBar, { compact: true, segments: [{ key: 'a', label: 'Checked', value: 26, fill: 'solid' }, { key: 'b', label: 'Self', value: 30, fill: 'striped' }], total: 56, ariaLabel: '26 of 56 checked' }))
    assert.equal(k.one('[role="img"]')?.getAttribute('aria-label'), '26 of 56 checked')
    assert.equal(k.all('li').length, 0)
    assert.match(k.one('[role="img"]')?.className ?? '', /h-1\.5/)
  })
})

describe('dashboard kit - charts', () => {
  it('the ring names, counts and gives the share of every part (a part with nobody in it too), puts the figure in its hole, and adds a table', async () => {
    const k = await kit()
    const { DonutChart } = await import('../../components/shared/dashboard')
    await k.render(k.h(DonutChart, {
      slices: [
        { key: 'met', label: 'Met', value: 3, color: 'var(--chart-blue)' },
        { key: 'gap', label: 'Below the level needed', value: 2, color: 'var(--chart-orange)' },
        { key: 'none', label: 'Not rated yet', value: 0, color: 'var(--muted-foreground)', opacity: 0.45 },
      ],
      centerValue: '60%', centerLabel: 'met', ariaLabel: 'Requirements by status', categoryHeader: 'Status', notes: ['One note.'],
    }))
    const text = k.bodyText().replace(/\s+/g, ' ')

    assert.match(text, /60%met/)
    assert.match(text, /Met3 · 60%/)
    assert.match(text, /Below the level needed2 · 40%/)
    assert.match(text, /Not rated yet0 · 0%/)
    assert.match(text, /One note\./)
    assert.equal(k.one('figure')?.getAttribute('aria-label'), 'Requirements by status')
    assert.equal(k.one('figure > div')?.getAttribute('aria-hidden'), 'true', 'the drawing is hidden from assistive technology: the legend and table carry the numbers')
    assert.deepEqual(
      k.all('table tbody tr').map((tr) => Array.from(tr.children).map((c) => c.textContent)),
      [['Met', '3', '60%'], ['Below the level needed', '2', '40%'], ['Not rated yet', '0', '0%']],
    )
  })

  it('the ring with nothing in it does not divide by zero', async () => {
    const k = await kit()
    const { DonutChart } = await import('../../components/shared/dashboard')
    await k.render(k.h(DonutChart, { slices: [{ key: 'a', label: 'Met', value: 0, color: 'var(--chart-blue)' }], centerValue: '—', centerLabel: 'met', ariaLabel: 'Empty' }))
    assert.doesNotMatch(k.bodyText(), /NaN|Infinity/)
  })

  it('columns: one key entry per series (striped for the second shade of one hue), the drawing hidden, and every figure in a table', async () => {
    const k = await kit()
    const { ColumnChart } = await import('../../components/shared/dashboard')
    await k.render(k.h(ColumnChart, {
      ariaLabel: 'Ratings each month',
      categoryHeader: 'Month',
      series: [
        { key: 'checked', label: 'Checked by someone else', color: 'var(--chart-blue)' },
        { key: 'self', label: 'Self-rated', color: 'var(--chart-blue)', texture: 'striped' },
      ],
      data: [
        { label: 'Jul', fullLabel: 'July 2026', values: { checked: 3, self: 1 } },
        { label: 'Aug', fullLabel: 'August 2026', values: { checked: 0 } },
      ],
    }))

    assert.equal(k.one('figure')?.getAttribute('aria-label'), 'Ratings each month')
    assert.equal(k.one('figure > div')?.getAttribute('aria-hidden'), 'true')
    assert.deepEqual(k.all('figure ul li').map((li) => li.textContent?.trim()), ['Checked by someone else', 'Self-rated'])
    assert.match(k.one('figure ul li:nth-child(2) span')?.getAttribute('style') ?? '', /repeating-linear-gradient/, 'the self-rated swatch is striped, not just another shade')
    assert.deepEqual(
      k.all('table thead th').map((th) => th.textContent),
      ['Month', 'Checked by someone else', 'Self-rated'],
    )
    assert.deepEqual(
      k.all('table tbody tr').map((tr) => Array.from(tr.children).map((c) => c.textContent)),
      [['July 2026', '3', '1'], ['August 2026', '0', '0']],
      'a series with no value for a month is 0, never blank',
    )
  })

  it('one series needs no key', async () => {
    const k = await kit()
    const { ColumnChart } = await import('../../components/shared/dashboard')
    await k.render(k.h(ColumnChart, { ariaLabel: 'Levels', categoryHeader: 'Level', series: [{ key: 'count', label: 'Ratings', color: 'var(--chart-blue)' }], data: [{ label: 'Level 1', values: { count: 2 } }] }))
    assert.equal(k.all('figure ul').length, 0)
  })

  it('horizontal bars: the longest fills its track, the rest are in proportion, grid lines and a scale appear only when asked, and a toggle row says whether it is on', async () => {
    const k = await kit()
    const { HorizontalBars } = await import('../../components/shared/dashboard')
    let chosen = 0
    await k.render(k.h(HorizontalBars, {
      ariaLabel: 'By center',
      max: 100,
      ticks: [0, 50, 100],
      formatTick: (p: number) => `${p}%`,
      rows: [
        { key: 'a', label: 'Adajan', value: 50, valueLabel: '50%', detail: '1 of 2 assessed', onSelect: () => { chosen++ }, selected: true, ariaLabel: 'Adajan: 50%. Show all centers' },
        { key: 'b', label: 'Pal', value: 100, valueLabel: '100%', onSelect: () => { chosen++ }, selected: false },
        { key: 'c', label: 'No center', value: 0, valueLabel: 'Not assessed' },
      ],
    }))

    const widths = k.all('ul li').map((li) => (li.querySelector('[aria-hidden="true"] > span') as HTMLElement | null)?.style.width ?? '')
    assert.deepEqual(widths, ['50%', '100%', '0%'])
    assert.equal(k.all('li button').length, 2, 'a row with nothing to open is not a button')
    assert.equal(k.one('li button')?.getAttribute('aria-pressed'), 'true')
    assert.equal(k.all('li button')[1].getAttribute('aria-pressed'), 'false')
    await k.click(k.one('li button')!)
    assert.equal(chosen, 1)
    assert.match(k.bodyText(), /0%.*50%.*100%/, 'the scale is written under the bars')
    assert.equal(k.all('[aria-hidden="true"].pointer-events-none > span').length, 3, 'one grid line per tick')
    assert.match(k.bodyText(), /1 of 2 assessed/)
    await k.render(k.h(HorizontalBars, { ariaLabel: 'Gaps', rows: [{ key: 'a', label: 'X', value: 2, valueLabel: '2 below' }] }))
    assert.equal(k.all('[aria-hidden="true"].pointer-events-none').length, 0, 'no grid lines without ticks')
  })

  it('a bar that is not empty never disappears, and an empty chart does not divide by zero', async () => {
    const k = await kit()
    const { HorizontalBars } = await import('../../components/shared/dashboard')
    await k.render(k.h(HorizontalBars, { ariaLabel: 'Tiny', rows: [{ key: 'a', label: 'Big', value: 1000, valueLabel: '1000' }, { key: 'b', label: 'Tiny', value: 1, valueLabel: '1' }] }))
    const width = (i: number) => (k.all('ul li')[i].querySelector('[aria-hidden="true"] > span') as HTMLElement).style.width
    assert.equal(width(0), '100%')
    assert.equal(width(1), '2%')
    await k.render(k.h(HorizontalBars, { ariaLabel: 'None', rows: [{ key: 'a', label: 'Zero', value: 0, valueLabel: '0' }] }))
    assert.doesNotMatch(k.bodyText(), /NaN|Infinity/)
  })
})
