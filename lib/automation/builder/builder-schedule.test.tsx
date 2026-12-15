import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../../scaffolds/dom-test-kit'
import { defaultPreview, held, manualTimers, mountBuilder, type Mounted } from './builder-kit'
import { templatesFixture } from './test-fixtures'

/**
 * The schedule part of the builder: the fields each frequency has and only those, the times the server says it will run, and where the server's sentences about the schedule land.
 * The real builder in a fake browser; only the server is faked.
 */

let mounted: Mounted | null = null
const open = async (world: Parameters<typeof mountBuilder>[0] = {}) => (mounted = await mountBuilder(world))

afterEach(async () => {
  mounted?.restore()
  mounted = null
  await disposeAll()
})

/** A new workflow from scratch, on a schedule. */
async function onASchedule(world: Parameters<typeof mountBuilder>[0] = {}) {
  const m = await open(world)
  await m.press('Start from scratch')
  await m.press(m.k.one('input[name="trigger-kind"][value="schedule"]') as HTMLElement)

  return m
}

const rule = (m: Mounted) => m.lastPreview().definition.trigger.rule

const pressed = (m: Mounted, groupId: string, label: string) => m.need(groupId).querySelector(`[aria-label="${label}"]`)?.getAttribute('aria-pressed')

describe('the fields of each frequency', () => {
  it('shows weekday buttons and no month-day field for a weekly schedule, and swaps them when it becomes monthly', async () => {
    const m = await onASchedule()
    assert.ok(m.byId('wfb-rule-weekdays'), 'weekdays are there')
    assert.equal(m.need('wfb-rule-weekdays').querySelectorAll('button').length, 7)
    assert.equal(pressed(m, 'wfb-rule-weekdays', 'Monday'), 'true', 'it starts on a Monday')
    assert.equal(pressed(m, 'wfb-rule-weekdays', 'Tuesday'), 'false')
    assert.ok(m.byId('wfb-rule-monthdays') === null)
    assert.ok(m.byId('wfb-rule-position') === null)

    await m.fillId('wfb-rule-freq', 'monthly')
    assert.ok(m.byId('wfb-rule-weekdays') === null, 'the weekdays are gone')
    assert.ok(m.byId('wfb-rule-monthdays'), 'the days of the month are there')
    assert.equal(m.need('wfb-rule-monthdays').querySelectorAll('button').length, 32, '31 days and the last day')
    assert.equal(pressed(m, 'wfb-rule-monthdays', 'Day 1'), 'true', 'it starts on the 1st')
    assert.equal(pressed(m, 'wfb-rule-monthdays', 'The last day of the month'), 'false')
  })

  it('gives "the first Monday" a position and a weekday instead of the days of the month', async () => {
    const m = await onASchedule()
    await m.fillId('wfb-rule-freq', 'monthly')
    await m.press(m.k.one('input[name="monthly-mode"][value="position"]') as HTMLElement)
    assert.ok(m.byId('wfb-rule-monthdays') === null)
    assert.deepEqual(m.optionsOf(m.need('wfb-rule-position')), ['First', 'Second', 'Third', 'Fourth', 'Last'])
    assert.equal(m.valueOf('wfb-rule-position'), '1')
    assert.equal(m.valueOf('wfb-rule-monthly-weekday'), 'MO')
    assert.equal(m.lastPreview().definition.trigger.rule.bysetpos, 1)
    assert.deepEqual(rule(m).byweekday, ['MO'])
    assert.deepEqual(rule(m).bymonthday, [])
  })

  it('gives a yearly schedule a month and a day, and nothing from the weekly or monthly parts', async () => {
    const m = await onASchedule()
    await m.fillId('wfb-rule-freq', 'yearly')
    assert.ok(m.byId('wfb-rule-year-month'))
    assert.ok(m.byId('wfb-rule-year-day'))
    assert.ok(m.byId('wfb-rule-weekdays') === null)
    assert.ok(m.byId('wfb-rule-monthdays') === null)
    assert.equal(m.optionsOf(m.need('wfb-rule-year-month')).length, 12)
    assert.equal(m.optionsOf(m.need('wfb-rule-year-day')).at(-1), 'The last day')
    assert.equal(rule(m).month, 1)
    assert.deepEqual(rule(m).bymonthday, [1])
  })

  it('gives "once" a date and a time and no "every", no end and no days', async () => {
    const m = await onASchedule()
    await m.fillId('wfb-rule-freq', 'once')
    assert.ok(m.byId('wfb-rule-interval') === null)
    assert.ok(m.byId('wfb-rule-end') === null)
    assert.ok(m.byId('wfb-rule-weekdays') === null)
    assert.ok(m.text().includes('On this date'))
    assert.deepEqual(rule(m), { freq: 'once', interval: 1, byweekday: [], bymonthday: [], bysetpos: null, month: null, time: '09:00', tz: 'Asia/Kolkata', start: rule(m).start, until: null, count: null })
  })

  it('gives every hour an "every" and calls the time its first run', async () => {
    const m = await onASchedule()
    await m.fillId('wfb-rule-freq', 'hourly')
    assert.ok(m.byId('wfb-rule-interval'))
    assert.ok(m.text().includes('First run at'))
    assert.ok(m.byId('wfb-rule-weekdays') === null)
    assert.ok(m.text().includes('Counted in hours from the first run below.'))
  })

  it('sends only the fields of the chosen frequency, and remembers the days when she changes her mind and back', async () => {
    const m = await onASchedule()
    await m.press(m.need('wfb-rule-weekdays').querySelector('[aria-label="Wednesday"]') as HTMLElement)
    assert.deepEqual(rule(m).byweekday, ['MO', 'WE'])

    await m.fillId('wfb-rule-freq', 'monthly')
    assert.deepEqual(rule(m).byweekday, [], 'the weekdays are not sent for a monthly rule')
    assert.deepEqual(rule(m).bymonthday, [1])

    await m.fillId('wfb-rule-freq', 'weekly')
    assert.equal(pressed(m, 'wfb-rule-weekdays', 'Wednesday'), 'true', 'still ticked')
    assert.deepEqual(rule(m).byweekday, ['MO', 'WE'])
    assert.deepEqual(rule(m).bymonthday, [], 'and the days of the month are not sent for a weekly one')
  })

  it('ticks days of the month and the last day, in the order the server keeps them, and warns about a day some months do not have', async () => {
    const m = await onASchedule()
    await m.fillId('wfb-rule-freq', 'monthly')
    await m.press(m.need('wfb-rule-monthdays').querySelector('[aria-label="Day 31"]') as HTMLElement)
    await m.press(m.need('wfb-rule-monthdays').querySelector('[aria-label="The last day of the month"]') as HTMLElement)
    assert.deepEqual(rule(m).bymonthday, [1, 31, -1])
    assert.ok(m.text().includes('In a month that has no day 31, that day is skipped.'))
  })

  it('says what "every 2" counts from, and sends the number', async () => {
    const m = await onASchedule()
    await m.fillId('wfb-rule-freq', 'daily')
    assert.ok(!m.text().includes('Counted from the first date below.'))
    await m.fillId('wfb-rule-interval', '2')
    assert.ok(m.text().includes('Counted from the first date below.'))
    assert.equal(rule(m).interval, 2)
  })

  it('has a 24-hour time of an hour and a minute, so a wrong time cannot be typed', async () => {
    const m = await onASchedule()
    const hours = m.optionsOf(m.need('wfb-rule-time-hour'))
    const minutes = m.optionsOf(m.need('wfb-rule-time-minute'))
    assert.deepEqual([hours[0], hours[1], hours.at(-1), hours.length], ['--', '00', '23', 25])
    assert.deepEqual([minutes[1], minutes.at(-1), minutes.length], ['00', '59', 61])
    await m.fillId('wfb-rule-time-hour', '16')
    await m.fillId('wfb-rule-time-minute', '30')
    assert.equal(rule(m).time, '16:30')
  })

  it('gives the weekday buttons the class that makes them 40 pixels tall on a phone (the class is read, not a measured height: jsdom has no layout), and they say they are pressed', async () => {
    const m = await onASchedule()
    const button = m.need('wfb-rule-weekdays').querySelector('button') as HTMLElement
    assert.ok(button.className.includes('min-h-10'), 'it carries the phone-sized class')
    assert.equal(button.getAttribute('aria-pressed'), 'true')
    assert.equal(button.getAttribute('aria-label'), 'Monday')
  })
})

describe('the end of a schedule', () => {
  it('ends never until she says otherwise, then asks for a date or a number of runs', async () => {
    const m = await onASchedule()
    assert.equal(m.valueOf('wfb-rule-end'), 'never')
    assert.ok(m.byId('wfb-rule-until') === null)
    await m.fillId('wfb-rule-end', 'date')
    await m.fillId('wfb-rule-until', '2027-06-30')
    assert.equal(rule(m).until, '2027-06-30')
    assert.equal(rule(m).count, null)
    await m.fillId('wfb-rule-end', 'count')
    assert.ok(m.byId('wfb-rule-until') === null)
    await m.fillId('wfb-rule-count', '12')
    assert.equal(rule(m).count, 12)
    assert.equal(rule(m).until, null)
  })

  it('refuses to switch on, before sending anything, an end that was chosen and left empty (a draft with it is saved: see R3-04)', async () => {
    const m = await onASchedule()
    await m.fillId('wfb-name', 'Reminder')
    await m.fillId('wfb-rule-end', 'count')
    await m.press('Save and switch on')
    assert.equal(m.callsTo('POST', '/platform/automations').length, 0, 'nothing was made')
    assert.ok(m.need('wfb-rule-count-problem').textContent?.includes('The number of runs must be a whole number from 1 to 10,000.'))
    assert.equal(m.need('wfb-rule-count').getAttribute('aria-invalid'), 'true')
  })

  it('says a yearly day the month never has would never run, next to the day', async () => {
    const m = await onASchedule()
    await m.fillId('wfb-rule-freq', 'yearly')
    await m.fillId('wfb-rule-year-month', '2')
    await m.fillId('wfb-rule-year-day', '30')
    assert.ok(m.need('wfb-rule-year-day-problem').textContent?.includes('February never has a day 30, so this would never run.'))
  })
})

describe('the time zone', () => {
  it('lists the zones the server offers with their names, the organisation\'s own first and chosen', async () => {
    const m = await onASchedule()
    const zones = m.optionsOf(m.need('wfb-rule-tz'))
    assert.equal(zones[0], 'India (Asia/Kolkata), your organisation’s')
    assert.ok(zones.includes('US Eastern (America/New_York)'))
    assert.ok(zones.includes('Universal time, no daylight saving'), 'and never the abbreviation')
    assert.equal(m.valueOf('wfb-rule-tz'), 'Asia/Kolkata')
    await m.fillId('wfb-rule-tz', 'Europe/London')
    assert.equal(rule(m).tz, 'Europe/London')
  })
})

describe('"This will run at:"', () => {
  it('lists the next five times the server gave, in its words, under the schedule', async () => {
    const m = await onASchedule()
    const box = m.need('wfb-next-runs')
    assert.ok(box.textContent?.startsWith('This will run at:'))
    const items = Array.from(box.querySelectorAll('li')).map((li) => li.textContent)
    assert.deepEqual(items, [
      'Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata)',
      'Mon 28 Dec 2026, 10:00 AM (Asia/Kolkata)',
      'Mon 4 Jan 2027, 10:00 AM (Asia/Kolkata)',
      'Mon 11 Jan 2027, 10:00 AM (Asia/Kolkata)',
      'Mon 18 Jan 2027, 10:00 AM (Asia/Kolkata)',
    ])
    // It sits directly under the zone, which is the last of the schedule's own fields.
    assert.ok(m.need('wfb-rule-tz').closest('div.space-y-4')?.lastElementChild === box, 'the times are the last thing in the schedule\'s own fields')
  })

  it('is not drawn for a workflow that is not on a schedule', async () => {
    const m = await open()
    await m.press('Start from scratch')
    await m.press(m.k.one('input[name="trigger-kind"][value="manual"]') as HTMLElement)
    assert.ok(m.byId('wfb-next-runs') === null)
  })

  it('keeps the last answer on the page, dimmed, while a newer one is on its way, and then replaces it', async () => {
    const newer = held<ReturnType<typeof defaultPreview>>()
    const m = await onASchedule({ preview: (call, n) => (n < 3 ? defaultPreview(call.body) : newer.promise) })
    const first = Array.from(m.need('wfb-next-runs').querySelectorAll('li')).map((li) => li.textContent)
    assert.equal(first[0], 'Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata)')

    await m.fillId('wfb-rule-time-hour', '11')
    const dimmed = m.need('wfb-next-runs').querySelector('ol') as HTMLElement
    assert.ok(dimmed, 'the old times are still on the page while the new ones are on the way')
    assert.equal(dimmed.querySelectorAll('li')[0].textContent, 'Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata)')
    assert.ok(dimmed.className.includes('opacity-60'), 'and dimmed')
    assert.equal(m.need('wfb-next-runs').getAttribute('aria-busy'), 'true')

    await m.k.act(async () => { newer.release({ ...defaultPreview({}), next_runs: defaultPreview({ definition: { trigger: { kind: 'schedule' } } }).next_runs.map((t, i) => ({ ...t, label: `New time ${i + 1}` })) }) })
    await m.until(() => m.need('wfb-next-runs').querySelectorAll('li')[0]?.textContent === 'New time 1', 'the new times to replace the old ones')
    assert.ok(!(m.need('wfb-next-runs').querySelector('ol') as HTMLElement).className.includes('opacity-60'))
  })

  it('says so, instead of listing old times, when the schedule has something wrong with it', async () => {
    const m = await onASchedule({ preview: (call) => ({ ...defaultPreview(call.body), problems: { 'trigger.rule.time': 'Enter the time of day as hours and minutes on a 24-hour clock, for example 09:30.' }, next_runs: [] }) })
    assert.ok(m.need('wfb-next-runs').textContent?.includes('Fix the schedule above to see when it will run.'))
    assert.equal(m.need('wfb-next-runs').querySelectorAll('li').length, 0)
  })

  it('says when no time is left in the future', async () => {
    const m = await onASchedule({ preview: (call) => ({ ...defaultPreview(call.body), next_runs: [] }) })
    assert.ok(m.need('wfb-next-runs').textContent?.includes('No time was found in the future for this schedule.'))
  })

  it('says once, plainly, that it could not be worked out, and lets her keep editing', async () => {
    const m = await onASchedule({ preview: { __status: 500, message: 'Something broke.' } })
    assert.ok(m.need('wfb-next-runs').textContent?.includes('The times could not be worked out just now.'))
    assert.ok(m.text().includes('We could not check this just now. You can keep editing'), 'said once, in the check at the bottom')
    assert.equal((m.need('wfb-name') as HTMLInputElement).disabled, false, 'and nothing is blocked')
    await m.fillId('wfb-name', 'Still typing')
    assert.equal(m.valueOf('wfb-name'), 'Still typing')
  })
})

describe('what the server says about the schedule, where it says it', () => {
  const problems = { 'trigger.rule.time': 'Enter the time of day as hours and minutes on a 24-hour clock, for example 09:30.', 'steps.0.params.title': 'Title is needed.', 'steps.0.params.to': 'Choose who this reaches.' }

  it('puts each sentence under the field it is about, quietly, before a save is tried', async () => {
    const m = await open({ preview: (call) => ({ ...defaultPreview(call.body), problems }) })
    await m.press(m.k.all('button').find((b) => (b.textContent ?? '').includes('A reminder for me')))
    assert.equal(m.need('wfb-rule-time-problem').textContent, problems['trigger.rule.time'])
    assert.equal(m.need('wfb-step-0-param-title-problem').textContent, 'Title is needed.')
    assert.equal(m.need('wfb-step-0-param-to-problem').textContent, 'Choose who this reaches.')
    assert.ok(m.need('wfb-rule-time-problem').getAttribute('role') === null, 'not an alarm yet')
    assert.ok(m.need('wfb-rule-time-hour').getAttribute('aria-invalid') === null)
  })

  it('becomes an error, announced, with the box marked, once a save has been tried', async () => {
    const m = await open({ preview: (call) => ({ ...defaultPreview(call.body), problems }) })
    await m.press(m.k.all('button').find((b) => (b.textContent ?? '').includes('A reminder for me')))
    await m.press('Save and switch on')
    assert.equal(m.callsTo('POST', '/platform/automations').length, 0, 'nothing was made while things are missing')
    assert.equal(m.need('wfb-rule-time-problem').getAttribute('role'), 'alert')
    assert.equal(m.need('wfb-rule-time-hour').getAttribute('aria-invalid'), 'true')
    assert.equal(m.need('wfb-step-0-param-title').getAttribute('aria-invalid'), 'true')
    assert.ok(m.text().includes('3 things to fix'))
  })
})

describe('asking the server', () => {
  it('asks once, after a pause, for a burst of changes to the schedule, and never again for the name (the server does not take one)', async () => {
    // The pause is a clock the test turns by hand: with the real half second, a loaded machine could let it pass between two keystrokes and ask early.
    const clock = manualTimers()
    const m = await open({ props: { previewTimers: clock.timers, previewDelayMs: 500 } })
    await m.press('Start from scratch')
    await m.press(m.k.one('input[name="trigger-kind"][value="schedule"]') as HTMLElement)
    await clock.pass(m)
    const before = m.previews().length
    assert.equal(before, 1, 'the form asked once for what it is now')

    await m.fillId('wfb-rule-time-hour', '10')
    await m.fillId('wfb-rule-time-hour', '11')
    await m.fillId('wfb-rule-time-hour', '12')
    assert.equal(m.previews().length, before, 'nothing is asked while she is still changing it')
    assert.equal(clock.waiting(), 1, 'one pause is waiting: the newest change replaced the older ones')
    assert.deepEqual(clock.lengths(), [500], 'and it is the half second the form is built with')

    await clock.pass(m)
    assert.equal(m.previews().length, before + 1, 'one question for the whole burst')
    assert.equal(rule(m).time, '12:00', 'about the last of the changes')

    await m.fillId('wfb-name', 'a')
    await m.fillId('wfb-name', 'ab')
    assert.equal(clock.waiting(), 0, 'the name is not part of what the server is asked: typing it starts no pause')
    assert.equal(m.previews().length, before + 1)
    assert.equal('name' in m.lastPreview(), false)
    assert.equal(m.lastPreview().scope_type, 'personal')
  })

  it('does not ask for a department workflow until a department is chosen, and says why', async () => {
    const m = await open()
    await m.press(m.k.all('button').find((b) => (b.textContent ?? '').includes('A weekly review for my department')))
    assert.equal(m.previews().length, 0)
    assert.ok(m.need('wfb-sentence').textContent?.includes('Choose the department first, then this shows what the workflow does.'))
    await m.pick('wfb-scope-ref', 'Finance')
    assert.equal(m.previews().length, 1)
    assert.equal(m.lastPreview().scope_type, 'department')
    assert.equal(m.lastPreview().scope_ref, 3)
  })

  it('uses the schedule of a ready-made workflow as it is', async () => {
    const m = await open({ props: { template: templatesFixture()[0] } })
    assert.equal(rule(m).freq, 'weekly')
    assert.deepEqual(rule(m).byweekday, ['FR'])
    assert.equal(rule(m).time, '16:00')
  })
})
