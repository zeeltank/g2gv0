import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { formatDay, parseDay, type Day } from './dates'
import {
  MAX_TIMELINE_DAYS,
  PX_PER_DAY,
  SCALES,
  alignRange,
  buildHeader,
  clampDay,
  containsDay,
  createTimeline,
  dateToX,
  dayCenterX,
  dayEndX,
  dayToX,
  deltaDaysFromPx,
  fitToRange,
  scaleForPxPerDay,
  snapX,
  spanRect,
  suggestRange,
  todayMarker,
  visibleDays,
  weekendBands,
  xToDate,
  xToDay,
  type GanttScale,
  type Timeline,
} from './scale'

/**
 * The timeline: days to pixels and back, the three headers, fit to range (WP-B2, 15 Dec 2026).
 * Run in three zones like dates.test.ts; nothing here may depend on the zone.
 */

const d = (text: string): Day => {
  const parsed = parseDay(text)
  assert.notEqual(parsed, null, `${text} should parse`)
  return parsed as number
}

function timeline(scale: GanttScale, from: string, to: string, pxPerDay?: number): Timeline {
  return createTimeline({ scale, startDay: d(from), endDay: d(to), pxPerDay })
}

/** The cells of a header row must tile the timeline: no gap, no overlap, widths adding up to the whole. */
function assertTiles(cells: Array<{ x: number; width: number; startDay: Day; endDay: Day }>, t: Timeline, what: string): void {
  assert.ok(cells.length > 0, `${what}: has cells`)
  // Whole pixel widths must tile exactly; a fractional width is summed in a different order than it was multiplied, so it is compared to a billionth of a pixel.
  const same = (a: number, b: number, message: string) => {
    if (Number.isInteger(t.pxPerDay)) assert.equal(a, b, message)
    else assert.ok(Math.abs(a - b) < 1e-6, `${message} (${a} vs ${b})`)
  }
  assert.equal(cells[0].x, 0, `${what}: first cell at 0`)
  assert.equal(cells[0].startDay, t.startDay, `${what}: first cell starts on the first day`)
  assert.equal(cells[cells.length - 1].endDay, t.endDay, `${what}: last cell ends on the last day`)
  let cursor = 0
  for (const cell of cells) {
    same(cell.x, cursor, `${what}: cell at day ${formatDay(cell.startDay)} starts where the one before ended`)
    same(cell.width, (cell.endDay - cell.startDay + 1) * t.pxPerDay, `${what}: width of ${formatDay(cell.startDay)}`)
    cursor += cell.width
  }
  same(cursor, t.width, `${what}: widths add up to the timeline`)
}

describe('createTimeline', () => {
  it('gives the three default widths, and a width for the whole timeline', () => {
    assert.deepEqual(PX_PER_DAY, { day: 40, week: 16, month: 5 })
    assert.deepEqual(SCALES, ['day', 'week', 'month'])
    const t = timeline('day', '2026-12-28', '2027-01-04')
    assert.equal(t.dayCount, 8)
    assert.equal(t.width, 320)
    assert.equal(timeline('week', '2026-12-28', '2027-01-04').width, 8 * 16)
    assert.equal(timeline('month', '2026-12-28', '2027-01-04').width, 8 * 5)
    assert.equal(timeline('day', '2026-12-28', '2026-12-28').dayCount, 1, 'a one-day timeline is allowed')
    assert.equal(timeline('day', '2026-12-28', '2027-01-04', 12.5).width, 100)
  })

  it('refuses what cannot be drawn', () => {
    const base = { scale: 'day' as const, startDay: d('2026-12-28'), endDay: d('2027-01-04') }
    assert.throws(() => createTimeline({ ...base, endDay: base.startDay - 1 }), RangeError)
    assert.throws(() => createTimeline({ ...base, startDay: 1.5 }), RangeError)
    assert.throws(() => createTimeline({ ...base, pxPerDay: 0 }), RangeError)
    assert.throws(() => createTimeline({ ...base, pxPerDay: -3 }), RangeError)
    assert.throws(() => createTimeline({ ...base, pxPerDay: Number.NaN }), RangeError)
    assert.throws(() => createTimeline({ ...base, scale: 'year' as unknown as GanttScale }), RangeError)
    assert.throws(() => createTimeline({ ...base, endDay: base.startDay + MAX_TIMELINE_DAYS }), RangeError)
    assert.doesNotThrow(() => createTimeline({ ...base, endDay: base.startDay + MAX_TIMELINE_DAYS - 1 }))
  })
})

describe('days and pixels', () => {
  const t = timeline('day', '2026-12-28', '2027-01-04')

  it('puts a day column between its left and right edge', () => {
    assert.equal(dayToX(t, d('2026-12-28')), 0)
    assert.equal(dayToX(t, d('2026-12-31')), 120)
    assert.equal(dayToX(t, d('2027-01-01')), 160)
    assert.equal(dayEndX(t, d('2027-01-04')), 320)
    assert.equal(dayCenterX(t, d('2026-12-28')), 20)
    assert.equal(dayToX(t, d('2026-12-27')), -40, 'a day before the timeline is left of zero')
    assert.equal(dayToX(t, d('2027-01-06')), 360, 'a day after it is beyond the width')
  })

  it('reads a pixel as the day whose column holds it, a column owning its left edge', () => {
    assert.equal(xToDay(t, 0), d('2026-12-28'))
    assert.equal(xToDay(t, 39.999), d('2026-12-28'))
    assert.equal(xToDay(t, 40), d('2026-12-29'))
    assert.equal(xToDay(t, 319.9), d('2027-01-04'))
    assert.equal(xToDay(t, 320), d('2027-01-05'), 'the first pixel past the end is the next day')
    assert.equal(xToDay(t, -0.001), d('2026-12-27'), 'left of zero is the day before')
    assert.equal(xToDay(t, -40), d('2026-12-27'))
    assert.equal(xToDay(t, -40.001), d('2026-12-26'))
  })

  it('reads and writes dates as the feed does: yyyy-MM-dd in, yyyy-MM-dd out', () => {
    assert.equal(dateToX(t, '2026-12-31'), 120)
    assert.equal(dateToX(t, d('2026-12-31')), 120, 'a day number is accepted as well')
    assert.equal(dateToX(t, '2026-12-27'), -40)
    assert.equal(xToDate(t, 0), '2026-12-28')
    assert.equal(xToDate(t, 119.9), '2026-12-30')
    assert.equal(xToDate(t, 120), '2026-12-31')
    assert.equal(xToDate(t, -0.1), '2026-12-27')
    assert.equal(xToDate(t, dateToX(t, '2027-01-04')), '2027-01-04', 'round trip')
    for (const bad of ['2026-12-31T00:00:00Z', 'soon', '', '2026-02-30']) assert.throws(() => dateToX(t, bad), RangeError, bad)
    assert.throws(() => dateToX(t, 1.5), RangeError)
    assert.throws(() => xToDate(t, Number.NaN), /Not a position/)
    assert.throws(() => xToDate(t, Number.POSITIVE_INFINITY), /Not a position/)
  })

  it('snaps a pointer to the left edge of its day', () => {
    assert.equal(snapX(t, 0), 0)
    assert.equal(snapX(t, 59), 40)
    assert.equal(snapX(t, 79.9), 40)
    assert.equal(snapX(t, 80), 80)
    assert.equal(snapX(t, -1), -40)
  })

  it('round-trips every day at every pixel width, fractional ones included (a float division must not drop a day)', () => {
    for (const px of [0.7, 1, 3.37, 5, 12.5, 16, 33.33, 40, 64]) {
      const wide = createTimeline({ scale: 'day', startDay: d('2026-01-01'), endDay: d('2026-12-31'), pxPerDay: px })
      for (let day = wide.startDay; day <= wide.endDay; day++) {
        assert.equal(xToDay(wide, dayToX(wide, day)), day, `left edge of ${formatDay(day)} at ${px} px`)
        assert.equal(xToDay(wide, dayCenterX(wide, day)), day, `centre of ${formatDay(day)} at ${px} px`)
        assert.equal(xToDay(wide, dayEndX(wide, day) - px / 1000), day, `just inside the right edge of ${formatDay(day)} at ${px} px`)
      }
    }
  })

  it('draws a span from the left edge of its first day to the right edge of its last, so one day is one column', () => {
    assert.deepEqual(spanRect(t, d('2026-12-29'), d('2026-12-29')), { x: 40, width: 40 })
    assert.deepEqual(spanRect(t, d('2026-12-29'), d('2026-12-31')), { x: 40, width: 120 })
    assert.deepEqual(spanRect(t, d('2026-12-31'), d('2026-12-29')), { x: 40, width: 120 }, 'a reversed pair is the same span')
    assert.deepEqual(spanRect(timeline('month', '2026-12-28', '2027-01-04'), d('2026-12-29'), d('2026-12-29')), { x: 5, width: 5 })
  })

  it('contains and clamps days', () => {
    assert.equal(containsDay(t, d('2026-12-28')), true)
    assert.equal(containsDay(t, d('2027-01-04')), true)
    assert.equal(containsDay(t, d('2026-12-27')), false)
    assert.equal(containsDay(t, d('2027-01-05')), false)
    assert.equal(clampDay(t, d('2026-12-01')), d('2026-12-28'))
    assert.equal(clampDay(t, d('2027-03-01')), d('2027-01-04'))
    assert.equal(clampDay(t, d('2026-12-30')), d('2026-12-30'))
  })

  it('says which days a scrolled window shows, never past the ends', () => {
    assert.deepEqual(visibleDays(t, 0, 100), { firstDay: d('2026-12-28'), lastDay: d('2026-12-30') }, 'the third column is partly shown')
    assert.deepEqual(visibleDays(t, 0, 80), { firstDay: d('2026-12-28'), lastDay: d('2026-12-29') }, 'a column that starts exactly on the right edge shows no pixel')
    assert.deepEqual(visibleDays(t, 100, 100), { firstDay: d('2026-12-30'), lastDay: d('2027-01-01') })
    assert.deepEqual(visibleDays(t, 0, 5000), { firstDay: d('2026-12-28'), lastDay: d('2027-01-04') })
    assert.deepEqual(visibleDays(t, -50, 100), { firstDay: d('2026-12-28'), lastDay: d('2026-12-29') }, 'overscroll to the left shows less of the timeline')
    assert.deepEqual(visibleDays(t, 0, 0), { firstDay: d('2026-12-28'), lastDay: d('2026-12-28') }, 'a window with no width still names a day')
  })
})

describe('deltaDaysFromPx: whole days from a pointer drag', () => {
  const t = timeline('day', '2026-12-28', '2027-01-04')

  it('rounds to the nearest day and a half rounds away from zero, alike left and right', () => {
    const table: Array<[number, number]> = [
      [0, 0], [19.99, 0], [20, 1], [39.99, 1], [40, 1], [59.99, 1], [60, 2], [400, 10],
      [-19.99, 0], [-20, -1], [-39.99, -1], [-40, -1], [-59.99, -1], [-60, -2], [-400, -10],
    ]
    for (const [dx, days] of table) assert.equal(deltaDaysFromPx(t, dx), days, `dx ${dx}`)
  })

  it('rounds an exact half away from zero at fractional widths too, where the division is not exact (a float must not decide a day)', () => {
    for (const px of [0.7, 3.37, 12.5, 33.33, 5.1]) {
      const wide = createTimeline({ scale: 'day', startDay: d('2026-01-01'), endDay: d('2026-12-31'), pxPerDay: px })
      for (let k = 0; k <= 60; k++) {
        const dx = (k + 0.5) * px
        assert.equal(deltaDaysFromPx(wide, dx), k + 1, `${px} px: half a day past ${k}`)
        assert.equal(deltaDaysFromPx(wide, -dx), -(k + 1), `${px} px: the same drag the other way`)
      }
    }
  })

  it('never answers negative zero (a strict deep-equal tells -0 from 0)', () => {
    for (const dx of [-0, -1, -10, -19.9, 0.0001, -0.0001]) assert.equal(Object.is(deltaDaysFromPx(t, dx), 0), true, `dx ${String(dx)}`)
  })

  it('reads a broken pointer value as no move at all', () => {
    for (const dx of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) assert.equal(deltaDaysFromPx(t, dx), 0, String(dx))
  })

  it('scales with the day width: the same pixels are more days at the month scale', () => {
    assert.equal(deltaDaysFromPx(timeline('week', '2026-12-28', '2027-01-04'), 80), 5)
    assert.equal(deltaDaysFromPx(timeline('month', '2026-12-28', '2027-01-04'), 80), 16)
    assert.equal(deltaDaysFromPx(timeline('month', '2026-12-28', '2027-01-04'), -80), -16)
  })
})

describe('the header: two rows of cells that tile the timeline', () => {
  it('day scale: months above, one cell per day below, weekends and today marked', () => {
    const t = timeline('day', '2026-12-28', '2027-01-04')
    const header = buildHeader(t, { today: d('2026-12-30') })
    assertTiles(header.top, t, 'top')
    assertTiles(header.bottom, t, 'bottom')
    assert.deepEqual(header.top.map((c) => [c.label, c.x, c.width]), [['Dec 2026', 0, 160], ['Jan 2027', 160, 160]])
    assert.deepEqual(header.bottom.map((c) => c.label), ['28', '29', '30', '31', '1', '2', '3', '4'])
    assert.deepEqual(header.bottom.map((c) => c.weekend), [false, false, false, false, false, true, true, false], '2 and 3 Jan 2027 are the Saturday and Sunday')
    assert.deepEqual(header.bottom.map((c) => c.today), [false, false, true, false, false, false, false, false])
    assert.deepEqual(header.top.map((c) => c.today), [true, false])
    assert.equal(header.bottom[0].ariaLabel, 'Mon 28 Dec 2026')
    assert.equal(header.bottom[5].ariaLabel, 'Sat 2 Jan 2027')
    assert.equal(new Set([...header.top, ...header.bottom].map((c) => c.key)).size, header.top.length + header.bottom.length, 'keys are unique across both rows')
  })

  it('day scale: a tenant that rests on Friday and Saturday has those cells marked, and Sunday is a working day', () => {
    const t = timeline('day', '2026-12-28', '2027-01-04')
    const header = buildHeader(t, { weekendDays: [5, 6] })
    // 1 Jan 2027 is a Friday, 2 Jan a Saturday, 3 Jan a Sunday.
    assert.deepEqual(header.bottom.map((c) => c.weekend), [false, false, false, false, true, true, false, false])
  })

  it('week scale: months above, weeks below labelled with the date the week begins, the first cell cut at the timeline start', () => {
    const t = timeline('week', '2026-12-23', '2027-01-12')
    const header = buildHeader(t)
    assertTiles(header.top, t, 'top')
    assertTiles(header.bottom, t, 'bottom')
    assert.deepEqual(header.top.map((c) => [c.label, c.x, c.width]), [['Dec 2026', 0, 144], ['Jan 2027', 144, 192]])
    assert.deepEqual(header.bottom.map((c) => [c.label, c.x, c.width]), [['21 Dec', 0, 80], ['28 Dec', 80, 112], ['4 Jan', 192, 112], ['11 Jan', 304, 32]])
    assert.equal(header.bottom[0].startDay, d('2026-12-23'), 'cut at the first day...')
    assert.equal(header.bottom[1].ariaLabel, 'Week of 28 Dec 2026')
    assert.equal(header.bottom.every((c) => c.weekend === false), true)
  })

  it('week scale: the week starts where the feed says (Sunday here)', () => {
    const t = timeline('week', '2026-12-23', '2027-01-12')
    const header = buildHeader(t, { weekStart: 0 })
    assertTiles(header.bottom, t, 'bottom')
    assert.deepEqual(header.bottom.map((c) => c.label), ['20 Dec', '27 Dec', '3 Jan', '10 Jan'])
  })

  it('week scale: marks the week that holds today', () => {
    const t = timeline('week', '2026-12-23', '2027-01-12')
    const header = buildHeader(t, { today: d('2027-01-05') })
    assert.deepEqual(header.bottom.map((c) => c.today), [false, false, true, false])
  })

  it('month scale: years above, months below', () => {
    const t = timeline('month', '2026-11-15', '2027-02-10')
    const header = buildHeader(t)
    assertTiles(header.top, t, 'top')
    assertTiles(header.bottom, t, 'bottom')
    assert.deepEqual(header.top.map((c) => [c.label, c.x, c.width]), [['2026', 0, 235], ['2027', 235, 205]])
    assert.deepEqual(header.bottom.map((c) => [c.label, c.x, c.width]), [['Nov', 0, 80], ['Dec', 80, 155], ['Jan', 235, 155], ['Feb', 390, 50]])
    assert.deepEqual(header.bottom.map((c) => c.ariaLabel), ['Nov 2026', 'Dec 2026', 'Jan 2027', 'Feb 2027'])
  })

  it('tiles a long timeline across leap years and year ends at every scale, at fractional widths too', () => {
    for (const scale of SCALES) {
      for (const px of [undefined, 3.37]) {
        const t = createTimeline({ scale, startDay: d('2023-11-14'), endDay: d('2028-03-05'), pxPerDay: px })
        const header = buildHeader(t, { today: d('2024-02-29') })
        assertTiles(header.top, t, `${scale} top at ${String(px)}`)
        assertTiles(header.bottom, t, `${scale} bottom at ${String(px)}`)
      }
    }
    const feb = buildHeader(timeline('month', '2024-01-01', '2024-03-31')).bottom
    assert.deepEqual(feb.map((c) => c.endDay - c.startDay + 1), [31, 29, 31], '2024 has a 29-day February')
  })
})

describe('weekend bands and the Today marker', () => {
  it('merges a Saturday and its Sunday into one band, nothing skipped', () => {
    const t = timeline('day', '2026-12-18', '2026-12-28')
    assert.deepEqual(weekendBands(t).map((b) => [formatDay(b.startDay), formatDay(b.endDay), b.x, b.width]), [
      ['2026-12-19', '2026-12-20', 40, 80],
      ['2026-12-26', '2026-12-27', 320, 80],
    ])
  })

  it('keeps a band that is cut by either end of the timeline', () => {
    // Starts on a Sunday and ends on a Saturday.
    const t = timeline('day', '2026-12-20', '2026-12-26')
    assert.deepEqual(weekendBands(t).map((b) => [formatDay(b.startDay), formatDay(b.endDay), b.x, b.width]), [
      ['2026-12-20', '2026-12-20', 0, 40],
      ['2026-12-26', '2026-12-26', 240, 40],
    ])
  })

  it('follows the tenant\'s weekend', () => {
    const t = timeline('day', '2026-12-18', '2026-12-28')
    assert.deepEqual(weekendBands(t, [5, 6]).map((b) => [formatDay(b.startDay), formatDay(b.endDay)]), [
      ['2026-12-18', '2026-12-19'],
      ['2026-12-25', '2026-12-26'],
    ])
    assert.deepEqual(weekendBands(t, []).length, 0)
  })

  it('places the Today marker on today\'s column, and nowhere when today is outside', () => {
    const t = timeline('day', '2026-12-28', '2027-01-04')
    assert.deepEqual(todayMarker(t, d('2026-12-30')), { day: d('2026-12-30'), x: 80, centerX: 100, width: 40 })
    assert.equal(todayMarker(t, d('2026-12-27')), null)
    assert.equal(todayMarker(t, d('2027-01-05')), null)
    assert.equal(todayMarker(t, null), null)
    assert.equal(todayMarker(t, undefined), null)
    assert.notEqual(todayMarker(t, d('2027-01-04')), null, 'the last day is inside')
  })
})

describe('fit to range, and which scale a width belongs to', () => {
  it('chooses the scale whose header reads well at a width of a day: month under 10, week under 28, day from 28', () => {
    assert.equal(scaleForPxPerDay(5), 'month')
    assert.equal(scaleForPxPerDay(9.99), 'month')
    assert.equal(scaleForPxPerDay(10), 'week')
    assert.equal(scaleForPxPerDay(16), 'week')
    assert.equal(scaleForPxPerDay(27.99), 'week')
    assert.equal(scaleForPxPerDay(28), 'day')
    assert.equal(scaleForPxPerDay(40), 'day')
  })

  it('fits a range to the viewport: the widest day that shows every day', () => {
    assert.deepEqual(fitToRange(30, 1200), { scale: 'day', pxPerDay: 40, fits: true }, 'capped at a comfortable width')
    assert.deepEqual(fitToRange(120, 1200), { scale: 'week', pxPerDay: 10, fits: true })
    assert.deepEqual(fitToRange(400, 1000), { scale: 'month', pxPerDay: 2.5, fits: true })
    assert.deepEqual(fitToRange(3, 1200), { scale: 'day', pxPerDay: 40, fits: true }, 'a three-day project does not become 400 px a day')
  })

  it('rounds the width down so the fitted range cannot be a pixel over the viewport', () => {
    const fit = fitToRange(7, 100)
    assert.equal(fit.pxPerDay, 14.28)
    assert.ok(7 * fit.pxPerDay <= 100)
    const odd = fitToRange(13, 1000)
    assert.ok(13 * odd.pxPerDay <= 1000, `${odd.pxPerDay}`)
  })

  it('says so when even the narrowest day is too wide, and keeps the narrowest', () => {
    assert.deepEqual(fitToRange(3000, 1000), { scale: 'month', pxPerDay: 1, fits: false })
    assert.deepEqual(fitToRange(10, 0), { scale: 'month', pxPerDay: 1, fits: false }, 'a viewport that has no width yet')
    assert.deepEqual(fitToRange(10, Number.NaN), { scale: 'month', pxPerDay: 1, fits: false })
    assert.deepEqual(fitToRange(100, 1000, { minPxPerDay: 2, maxPxPerDay: 8 }), { scale: 'month', pxPerDay: 8, fits: true })
  })

  it('refuses a range with no days', () => {
    assert.throws(() => fitToRange(0, 1000), RangeError)
    assert.throws(() => fitToRange(Number.NaN, 1000), RangeError)
  })

  it('widens a range to whole header cells so the first and last cell are not cut', () => {
    assert.deepEqual(alignRange({ startDay: d('2026-12-23'), endDay: d('2027-01-12') }, 'day'), { startDay: d('2026-12-23'), endDay: d('2027-01-12') })
    const week = alignRange({ startDay: d('2026-12-23'), endDay: d('2027-01-12') }, 'week')
    assert.deepEqual([formatDay(week.startDay), formatDay(week.endDay)], ['2026-12-21', '2027-01-17'])
    const sunday = alignRange({ startDay: d('2026-12-23'), endDay: d('2027-01-12') }, 'week', 0)
    assert.deepEqual([formatDay(sunday.startDay), formatDay(sunday.endDay)], ['2026-12-20', '2027-01-16'])
    const month = alignRange({ startDay: d('2026-11-15'), endDay: d('2027-02-10') }, 'month')
    assert.deepEqual([formatDay(month.startDay), formatDay(month.endDay)], ['2026-11-01', '2027-02-28'])
    const leap = alignRange({ startDay: d('2024-01-10'), endDay: d('2024-02-10') }, 'month')
    assert.equal(formatDay(leap.endDay), '2024-02-29')
  })
})

describe('suggestRange: which days to draw', () => {
  const today = d('2026-12-15')

  it('with nothing dated: a fortnight back and two months ahead', () => {
    const range = suggestRange({ extent: null, today, scale: 'day' })
    assert.deepEqual([formatDay(range.startDay), formatDay(range.endDay)], ['2026-12-01', '2027-02-13'])
  })

  it('always includes today, even when the work is all in the past (the real main project ended on 5 Sep 2026), with air around it', () => {
    const range = suggestRange({ extent: { startDay: d('2026-07-13'), endDay: d('2026-09-05') }, today, scale: 'day' })
    assert.deepEqual([formatDay(range.startDay), formatDay(range.endDay)], ['2026-07-06', '2026-12-29'])
  })

  it('includes today when the work is all in the future too', () => {
    const range = suggestRange({ extent: { startDay: d('2027-02-01'), endDay: d('2027-03-01') }, today, scale: 'day' })
    assert.deepEqual([formatDay(range.startDay), formatDay(range.endDay)], ['2026-12-08', '2027-03-15'])
  })

  it('keeps the whole extent when today is inside it', () => {
    const range = suggestRange({ extent: { startDay: d('2026-12-01'), endDay: d('2027-01-31') }, today, scale: 'day', padBeforeDays: 0, padAfterDays: 0 })
    assert.deepEqual([formatDay(range.startDay), formatDay(range.endDay)], ['2026-12-01', '2027-01-31'])
  })

  it('is aligned to the scale\'s cells', () => {
    const week = suggestRange({ extent: null, today, scale: 'week' })
    assert.deepEqual([formatDay(week.startDay), formatDay(week.endDay)], ['2026-11-30', '2027-02-14'])
    const month = suggestRange({ extent: null, today, scale: 'month' })
    assert.deepEqual([formatDay(month.startDay), formatDay(month.endDay)], ['2026-12-01', '2027-02-28'])
  })
})
