import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  checkMove, chipAppearance, chipAriaLabel, chipTime, clickTimeForDay, clickTimeForSlot, dotsForDay, dragRule, isPastDay, itemsOnDay, monthGrid, periodLabel, stepAnchor,
  timeLead, timeSentence, toCalendarEvent, toCalendarEvents, visibleRange, weekScrollTime, withMovedTime, type SocialEventProps,
} from './calendar-model'
import { makeItem, makeTarget, makeViewer } from './workspace-test-kit'

// Times are built from local parts, so every assertion holds in any time zone the test machine is set to.
const local = (month: number, day: number, hour = 0, minute = 0, year = 2027) => new Date(year, month - 1, day, hour, minute)
const iso = (date: Date) => date.toISOString()
const NOW = local(1, 8, 10, 0) // Fri 8 Jan 2027, 10:00 am

describe('where the week grid opens', () => {
  it('opens at 8 am, or an hour before the earliest post when that is earlier, and never before midnight', () => {
    assert.equal(weekScrollTime([]), '08:00:00')
    assert.equal(weekScrollTime([{ at: iso(local(1, 12, 9, 0)) }, { at: iso(local(1, 13, 15, 30)) }]), '08:00:00')
    assert.equal(weekScrollTime([{ at: iso(local(1, 12, 6, 30)) }, { at: iso(local(1, 13, 9, 0)) }]), '05:30:00')
    assert.equal(weekScrollTime([{ at: iso(local(1, 12, 0, 20)) }]), '00:00:00')
    assert.equal(weekScrollTime([{ at: 'not a time' }]), '08:00:00')
  })
})

describe('the range the calendar shows', () => {
  it('draws six whole weeks for a month, Monday first, and asks for all of them', () => {
    const { from, to } = visibleRange('month', local(1, 13))
    assert.equal(from.getTime(), local(12, 28, 0, 0, 2026).getTime(), 'January 2027 starts on a Friday, so the grid starts on Monday 28 Dec')
    assert.equal(from.getDay(), 1)
    assert.equal(to.getFullYear(), 2027)
    assert.equal(to.getMonth(), 1)
    assert.equal(to.getDate(), 7, 'six weeks later: Sunday 7 Feb')
    assert.equal(to.getHours(), 23)
    assert.equal(to.getMinutes(), 59)
  })

  it('shows Monday to Sunday for a week', () => {
    const { from, to } = visibleRange('week', local(1, 13))
    assert.equal(from.getTime(), local(1, 11).getTime())
    assert.equal(to.getDate(), 17)
    assert.equal(to.getDay(), 0)
  })

  it('keeps the range under the 70 days the server accepts, whatever month it is', () => {
    for (let month = 1; month <= 12; month += 1) {
      const { from, to } = visibleRange('month', local(month, 15))
      const days = (to.getTime() - from.getTime()) / 86_400_000
      assert.ok(days < 43 && days > 41, `month ${month}: ${days} days`)
    }
  })

  it('names the period the way a person says it', () => {
    assert.equal(periodLabel('month', local(1, 13)), 'January 2027')
    assert.equal(periodLabel('week', local(1, 13)), '11 - 17 Jan 2027')
    assert.equal(periodLabel('week', local(4, 1)), '29 Mar - 4 Apr 2027')
    assert.equal(periodLabel('week', local(12, 30, 0, 0, 2026)), '28 Dec 2026 - 3 Jan 2027')
  })

  it('steps by a month in the month view and by a week in the week view', () => {
    assert.equal(stepAnchor('month', local(1, 13), 1).getMonth(), 1)
    assert.equal(stepAnchor('month', local(1, 13), -1).getFullYear(), 2026)
    assert.equal(stepAnchor('week', local(1, 13), 1).getDate(), 20)
    assert.equal(stepAnchor('week', local(1, 13), -1).getDate(), 6)
  })

  it('lists the 42 days of the month grid, the first of them a Monday', () => {
    const days = monthGrid(local(1, 13))
    assert.equal(days.length, 42)
    assert.equal(days[0].getDay(), 1)
    assert.equal(days[41].getDay(), 0)
  })

  it('knows a day is over only when all of it is', () => {
    assert.equal(isPastDay(local(1, 7), NOW), true)
    assert.equal(isPastDay(local(1, 8), NOW), false, 'today is not over')
    assert.equal(isPastDay(local(1, 9), NOW), false)
  })
})

describe('what a click on an empty place does', () => {
  it('starts a post at 9 am on a future day', () => {
    assert.equal(clickTimeForDay(local(1, 12), NOW)?.getTime(), local(1, 12, 9, 0).getTime())
  })

  it('does nothing on a day that is over', () => {
    assert.equal(clickTimeForDay(local(1, 7), NOW), null)
  })

  it('starts today at 9 am when 9 am has not come, and later when it has', () => {
    assert.equal(clickTimeForDay(local(1, 8), local(1, 8, 7, 15))?.getTime(), local(1, 8, 9, 0).getTime())
    // 10:07 + 30 minutes = 10:37, rounded up to the next quarter hour
    assert.equal(clickTimeForDay(local(1, 8), local(1, 8, 10, 7))?.getTime(), local(1, 8, 10, 45).getTime())
  })

  it('gives up on today when the next sensible time would fall on tomorrow', () => {
    assert.equal(clickTimeForDay(local(1, 8), local(1, 8, 23, 40)), null)
  })

  it('opens a week slot only when it starts after now', () => {
    assert.equal(clickTimeForSlot(local(1, 8, 10, 30), NOW)?.getTime(), local(1, 8, 10, 30).getTime())
    assert.equal(clickTimeForSlot(local(1, 8, 10, 0), NOW), null, 'a slot that starts exactly now is already past')
    assert.equal(clickTimeForSlot(local(1, 8, 9, 30), NOW), null)
  })
})

describe('which posts can be moved, and where', () => {
  const admin = makeViewer({ canDecide: true })
  const writer = makeViewer({ canDecide: false })

  it('lets anyone move a post nobody has scheduled yet, by changing the date the author wants', () => {
    for (const status of ['draft', 'pending_approval', 'approved'] as const) {
      for (const viewer of [admin, writer]) {
        const rule = dragRule({ status, locked: false }, viewer)
        assert.deepEqual([rule.allowed, rule.via, rule.reason], [true, 'plan', null], `${status}`)
      }
    }
  })

  it('lets only an administrator move a scheduled post, and by its binding time', () => {
    assert.deepEqual(dragRule({ status: 'scheduled', locked: false }, admin), { allowed: true, via: 'schedule', reason: null })
    const refused = dragRule({ status: 'scheduled', locked: false }, writer)
    assert.equal(refused.allowed, false)
    assert.match(refused.reason ?? '', /administrator/)
  })

  it('moves nothing that is being published, live, failed or doubtful, and says why', () => {
    for (const status of ['publishing', 'published', 'failed', 'needs_check', 'removed'] as const) {
      const rule = dragRule({ status, locked: false }, admin)
      assert.equal(rule.allowed, false, status)
      assert.ok((rule.reason ?? '').length > 10, `${status} has a reason`)
    }
  })

  it('moves nothing that has reached an account, whatever its status says', () => {
    const rule = dragRule({ status: 'draft', locked: true }, admin)
    assert.equal(rule.allowed, false)
    assert.match(rule.reason ?? '', /account/)
  })

  it('refuses a drop in the past before any call', () => {
    assert.deepEqual(checkMove(local(1, 8, 9, 59), NOW), { ok: false, message: 'Pick a time in the future.' })
    assert.deepEqual(checkMove(NOW, NOW), { ok: false, message: 'Pick a time in the future.' })
    assert.deepEqual(checkMove(local(1, 8, 10, 1), NOW), { ok: true })
    assert.deepEqual(checkMove(null, NOW), { ok: false, message: 'Pick a time in the future.' })
  })

  it('shows a move at once, and keeps the other time fields as the server had them', () => {
    const item = makeItem({ at: iso(local(1, 12, 10, 30)), at_kind: 'scheduled', status: 'scheduled', scheduled_for: iso(local(1, 12, 10, 30)), planned_for: iso(local(1, 11, 9, 0)) })
    const moved = withMovedTime(item, local(1, 14, 10, 30), 'schedule')
    assert.equal(moved.at, iso(local(1, 14, 10, 30)))
    assert.equal(moved.scheduled_for, iso(local(1, 14, 10, 30)))
    assert.equal(moved.planned_for, item.planned_for)
    const planned = withMovedTime(makeItem({ at: iso(local(1, 12, 10, 30)), planned_for: iso(local(1, 12, 10, 30)) }), local(1, 15, 9, 0), 'plan')
    assert.equal(planned.planned_for, iso(local(1, 15, 9, 0)))
    assert.equal(planned.scheduled_for, null)
  })
})

describe('how a post looks on the calendar', () => {
  it('draws posts that are only wanted (draft, waiting, approved) as a dashed outline, and decided ones as a fill', () => {
    assert.equal(chipAppearance('draft', 'planned'), 'planned')
    assert.equal(chipAppearance('pending_approval', 'planned'), 'planned')
    assert.equal(chipAppearance('approved', 'planned'), 'planned')
    assert.equal(chipAppearance('scheduled', 'scheduled'), 'scheduled')
    assert.equal(chipAppearance('publishing', 'scheduled'), 'publishing')
    assert.equal(chipAppearance('published', 'published'), 'published')
    assert.equal(chipAppearance('failed', 'scheduled'), 'failed')
    assert.equal(chipAppearance('needs_check', 'scheduled'), 'needs_check')
  })

  it('draws a removed post as the neutral grey one, whatever kind of time it sits at', () => {
    assert.equal(chipAppearance('removed', 'published'), 'removed')
    assert.equal(chipAppearance('removed', 'planned'), 'removed')
    assert.equal(timeLead('removed', 'published'), 'Was published')
  })

  it('never lets a planned post look decided, even if the server sends an odd status', () => {
    assert.equal(chipAppearance('approved', 'scheduled'), 'planned')
    assert.equal(chipAppearance('scheduled', 'planned'), 'planned')
  })

  it('leads a time with what it means', () => {
    assert.equal(timeLead('scheduled', 'scheduled'), 'Scheduled for')
    assert.equal(timeLead('published', 'published'), 'Published')
    assert.equal(timeLead('failed', 'scheduled'), 'Was due')
    assert.equal(timeLead('draft', 'planned'), 'Planned for')
    assert.equal(timeLead('draft', 'none'), 'No date yet')
    assert.match(timeSentence('scheduled', 'scheduled', local(1, 12, 10, 30)), /^Scheduled for Tue 12 Jan, 10:30 AM/)
    assert.equal(timeSentence('draft', 'none', null), 'No date yet')
  })

  it('writes the time on a chip as short as it can: no minutes on the hour, no space before am or pm', () => {
    assert.equal(chipTime(local(1, 12, 10, 30)), '10:30am')
    assert.equal(chipTime(local(1, 12, 9, 0)), '9am')
    assert.equal(chipTime(local(1, 12, 15, 5)), '3:05pm')
    assert.equal(chipTime(local(1, 12, 0, 0)), '12am')
    assert.equal(chipTime(local(1, 12, 12, 0)), '12pm')
  })

  it('reads a tooltip to a screen reader as sentences, without doubling a full stop', () => {
    assert.equal(
      chipAriaLabel('Scheduled. Tue 12 Jan\nFacebook Acme\nOpen day is on Saturday.\nDrag it to another time to move it.'),
      'Scheduled. Tue 12 Jan. Facebook Acme. Open day is on Saturday. Drag it to another time to move it.',
    )
  })

  it('turns a calendar item into an event that sits at its time and can be picked up only when allowed', () => {
    const item = makeItem({ id: 7, status: 'draft', at: iso(local(1, 12, 9, 0)), at_kind: 'planned', message: 'Open day on Saturday' })
    const event = toCalendarEvent(item, { viewer: makeViewer(), filters: { platforms: [], connectorIds: [] }, movingId: null })
    assert.ok(event)
    assert.equal(event.id, '7')
    assert.equal((event.start as Date).getTime(), local(1, 12, 9, 0).getTime())
    assert.equal(event.allDay, false)
    assert.equal(event.startEditable, true)
    assert.equal(event.durationEditable, false)
    assert.ok((event.classNames as string[]).includes('g2g-social-event--planned'))
    const props = event.extendedProps as SocialEventProps
    assert.equal(props.excerpt, 'Open day on Saturday')
    assert.match(props.tooltip, /Drag it to another time/)
  })

  it('does not let a published post be picked up, and says why in its tooltip', () => {
    const item = makeItem({ id: 8, status: 'published', locked: true, at: iso(local(1, 5, 9, 0)), at_kind: 'published' })
    const event = toCalendarEvent(item, { viewer: makeViewer({ canDecide: true }), filters: { platforms: [], connectorIds: [] }, movingId: null })
    assert.equal(event?.startEditable, false)
    assert.match((event?.extendedProps as SocialEventProps).tooltip, /already live/)
    assert.ok((event?.classNames as string[]).includes('g2g-social-event--fixed'))
  })

  it('freezes the chip of a post whose move is being saved', () => {
    const item = makeItem({ id: 9, at: iso(local(1, 12, 9, 0)) })
    const event = toCalendarEvent(item, { viewer: makeViewer(), filters: { platforms: [], connectorIds: [] }, movingId: 9 })
    assert.equal(event?.startEditable, false)
    assert.equal((event?.extendedProps as SocialEventProps).moving, true)
  })

  it('shows only the networks that match the chosen scope', () => {
    const item = makeItem({
      id: 10, at: iso(local(1, 12, 9, 0)),
      targets: [makeTarget({ id: 1, connector_id: 1, platform: 'facebook_page' }), makeTarget({ id: 2, connector_id: 2, platform: 'linkedin' }), makeTarget({ id: 3, connector_id: 3, platform: 'instagram_business' })],
    })
    const all = toCalendarEvent(item, { viewer: makeViewer(), filters: { platforms: [], connectorIds: [] }, movingId: null })
    assert.deepEqual((all?.extendedProps as SocialEventProps).platforms, ['facebook_page', 'linkedin', 'instagram_business'])
    const onlyLinkedIn = toCalendarEvent(item, { viewer: makeViewer(), filters: { platforms: ['linkedin'], connectorIds: [] }, movingId: null })
    assert.deepEqual((onlyLinkedIn?.extendedProps as SocialEventProps).platforms, ['linkedin'])
    const oneAccount = toCalendarEvent(item, { viewer: makeViewer(), filters: { platforms: [], connectorIds: [3] }, movingId: null })
    assert.deepEqual((oneAccount?.extendedProps as SocialEventProps).platforms, ['instagram_business'])
  })

  it('reads a video and an image as media, and a text post as none', () => {
    const base = { at: iso(local(1, 12, 9, 0)) }
    const none = toCalendarEvent(makeItem({ ...base }), { viewer: makeViewer(), filters: { platforms: [], connectorIds: [] }, movingId: null })
    assert.equal((none?.extendedProps as SocialEventProps).media, null)
    const video = toCalendarEvent(makeItem({ ...base, media: { kind: 'video', url: 'https://x/v.mp4', mime: 'video/mp4', size: 1, width: 1, height: 1, duration_ms: 1000 } }), { viewer: makeViewer(), filters: { platforms: [], connectorIds: [] }, movingId: null })
    assert.deepEqual((video?.extendedProps as SocialEventProps).media, { kind: 'video', url: 'https://x/v.mp4' })
    const oldImage = toCalendarEvent(makeItem({ ...base, image_url: 'https://x/i.jpg' }), { viewer: makeViewer(), filters: { platforms: [], connectorIds: [] }, movingId: null })
    assert.deepEqual((oldImage?.extendedProps as SocialEventProps).media, { kind: 'image', url: 'https://x/i.jpg' })
  })

  it('leaves a post with an unreadable time off the calendar instead of drawing it at today', () => {
    const events = toCalendarEvents([makeItem({ id: 1, at: 'not a time' }), makeItem({ id: 2, at: iso(local(1, 12, 9, 0)) })], { viewer: makeViewer(), filters: { platforms: [], connectorIds: [] }, movingId: null })
    assert.deepEqual(events.map((event) => event.id), ['2'])
  })
})

describe('the phone calendar', () => {
  const items = [
    makeItem({ id: 3, at: iso(local(1, 12, 15, 0)) }),
    makeItem({ id: 1, at: iso(local(1, 12, 9, 0)) }),
    makeItem({ id: 2, at: iso(local(1, 12, 9, 0)), status: 'scheduled', at_kind: 'scheduled' }),
    makeItem({ id: 4, at: iso(local(1, 12, 18, 0)) }),
    makeItem({ id: 5, at: iso(local(1, 13, 9, 0)) }),
  ]

  it('lists a day\'s posts earliest first, ties by id', () => {
    assert.deepEqual(itemsOnDay(items, local(1, 12)).map((item) => item.id), [1, 2, 3, 4])
    assert.deepEqual(itemsOnDay(items, local(1, 14)).map((item) => item.id), [])
  })

  it('gives a day up to three dots and counts the rest', () => {
    const dots = dotsForDay(items, local(1, 12))
    assert.equal(dots.appearances.length, 3)
    assert.equal(dots.extra, 1)
    assert.deepEqual(dots.appearances.slice(0, 2), ['planned', 'scheduled'])
    assert.deepEqual(dotsForDay(items, local(1, 14)), { appearances: [], extra: 0 })
  })
})
