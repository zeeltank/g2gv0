import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ATTENDANCE_DESK_TAB_IDS,
  SHIFTS_TAB_HREF,
  applyPattern,
  briefWeek,
  buildShiftInput,
  currentPattern,
  deskHref,
  dayMinutes,
  emptyWeek,
  entriesToWeek,
  formatDuration,
  fromMinutes,
  headline,
  isOvernight,
  leftAloneList,
  normaliseTime,
  normaliseWeek,
  parseDeskTab,
  previewFigures,
  rosterFieldsForSave,
  sameWeek,
  setDay,
  shiftPaint,
  shiftToForm,
  spanMinutes,
  stripCells,
  summariseWeek,
  weekOf,
  weekProblems,
  weekdaysText,
  weeklyMinutes,
  MON_TO_FRI,
} from './shift-schedule'
import { assignBody } from '../../services/organization/shifts'

/** Monday-Friday 09:00-18:00 and a half-day Saturday: the shape tenants 3 and 7 really have. */
const SAT_HALF = [
  ...weekOf(MON_TO_FRI),
].map((day) => (day.weekday === 'saturday' ? { ...day, is_working: true, in_time: '09:00', out_time: '14:00' } : day))

describe('times', () => {
  it('reads HH:mm, HH:mm:ss and datetimes the same way, and nothing else as null', () => {
    assert.equal(normaliseTime('09:00'), '09:00')
    assert.equal(normaliseTime('09:00:00'), '09:00')
    assert.equal(normaliseTime('9:5x'), null)
    assert.equal(normaliseTime('2026-12-22 18:30:00'), '18:30')
    assert.equal(normaliseTime(''), null)
    assert.equal(normaliseTime(null), null)
    assert.equal(normaliseTime('25:00'), null)
  })

  it('knows an end that is not after the start runs into the next day', () => {
    assert.equal(isOvernight('22:00', '06:00'), true)
    assert.equal(isOvernight('09:00', '18:00'), false)
    assert.equal(isOvernight('09:00', '09:00'), true)
    assert.equal(isOvernight(null, '06:00'), false)
    assert.equal(spanMinutes('22:00', '06:00'), 480)
    assert.equal(spanMinutes('09:00', '18:00'), 540)
    assert.equal(spanMinutes('23:59', '00:00'), 1)
    assert.equal(spanMinutes(null, '18:00'), 0)
  })

  it('wraps minutes around midnight when writing a time back', () => {
    assert.equal(fromMinutes(13 * 60 + 30), '13:30')
    assert.equal(fromMinutes(26 * 60), '02:00')
    assert.equal(fromMinutes(-60), '23:00')
  })

  it('writes a duration the way people say it', () => {
    assert.equal(formatDuration(540), '9h')
    assert.equal(formatDuration(510), '8h 30m')
    assert.equal(formatDuration(0), '0h')
    assert.equal(formatDuration(-5), '0h')
  })
})

describe('a week', () => {
  it('is always seven days, Monday first, with times cut to HH:mm and an off day carrying none', () => {
    const week = normaliseWeek([
      { weekday: 'sunday', is_working: false, in_time: '10:00:00', out_time: '12:00:00' },
      { weekday: 'monday', is_working: true, in_time: '09:00:00', out_time: '18:00:00' },
    ])
    assert.deepEqual(week.map((day) => day.weekday), ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'])
    assert.deepEqual(week[0], { weekday: 'monday', is_working: true, in_time: '09:00', out_time: '18:00' })
    assert.deepEqual(week[6], { weekday: 'sunday', is_working: false, in_time: null, out_time: null })
    assert.equal(week.filter((day) => day.is_working).length, 1)
  })

  it('reads a missing or malformed list as a week with nothing worked', () => {
    for (const bad of [null, undefined, [] as never[]]) assert.deepEqual(normaliseWeek(bad), emptyWeek())
    assert.deepEqual(normaliseWeek('nope' as never), emptyWeek())
  })

  it('reads the flag the way a driver hands it back: 1 and "1" are working', () => {
    const week = normaliseWeek([{ weekday: 'monday', is_working: 1 as never, in_time: '09:00', out_time: '17:00' }, { weekday: 'tuesday', is_working: '1' as never, in_time: '09:00', out_time: '17:00' }])
    assert.equal(week[0].is_working, true)
    assert.equal(week[1].is_working, true)
    assert.equal(week[2].is_working, false)
  })

  it('compares weeks after normalising, so 09:00:00 and 09:00 are the same hours', () => {
    assert.equal(sameWeek(SAT_HALF, normaliseWeek(SAT_HALF.map((day) => ({ ...day, in_time: day.in_time ? `${day.in_time}:00` : null })))), true)
    assert.equal(sameWeek(SAT_HALF, weekOf(MON_TO_FRI)), false)
    assert.equal(sameWeek(null, emptyWeek()), true)
  })

  it('counts paid time per day and per week, over midnight and net of the break', () => {
    const night = weekOf(MON_TO_FRI, '22:00', '06:00')
    assert.equal(dayMinutes(night[0], 30), 450)
    assert.equal(dayMinutes(night[5], 30), 0)
    assert.equal(weeklyMinutes(weekOf(MON_TO_FRI), 60), 5 * 480)
    assert.equal(weeklyMinutes(SAT_HALF, 0), 5 * 540 + 300)
    assert.equal(dayMinutes({ weekday: 'monday', is_working: true, in_time: '09:00', out_time: '09:30' }, 60), 0)
  })

  it('takes the headline from the first working day, and none from an empty week', () => {
    assert.deepEqual(headline(SAT_HALF), { start_time: '09:00', end_time: '18:00' })
    assert.deepEqual(headline(weekOf(['saturday'], '06:00', '14:00')), { start_time: '06:00', end_time: '14:00' })
    assert.equal(headline(emptyWeek()), null)
  })
})

describe('the summary line', () => {
  it('joins neighbouring days of equal hours and names Saturday on its own', () => {
    assert.equal(summariseWeek(SAT_HALF), 'Mon–Fri 09:00–18:00 · Sat 09:00–14:00')
    assert.equal(summariseWeek(weekOf(MON_TO_FRI)), 'Mon–Fri 09:00–18:00')
    assert.equal(summariseWeek(emptyWeek()), 'No working days')
  })

  it('lists days that are not neighbours, and two neighbours with a comma', () => {
    assert.equal(summariseWeek(weekOf(['monday', 'wednesday'])), 'Mon 09:00–18:00 · Wed 09:00–18:00')
    assert.equal(summariseWeek(weekOf(['monday', 'tuesday'])), 'Mon, Tue 09:00–18:00')
  })

  it('says so when a worked day has no hours', () => {
    assert.equal(summariseWeek([{ weekday: 'monday', is_working: true, in_time: null, out_time: null }]), 'Mon hours not set')
  })

  it('shortens a long line for a table cell', () => {
    const odd = normaliseWeek([
      { weekday: 'monday', is_working: true, in_time: '09:00', out_time: '18:00' },
      { weekday: 'wednesday', is_working: true, in_time: '10:00', out_time: '18:00' },
      { weekday: 'friday', is_working: true, in_time: '11:00', out_time: '18:00' },
    ])
    assert.equal(briefWeek(odd), 'Mon 09:00–18:00 · Wed 10:00–18:00 +1')
    assert.equal(weekdaysText(['monday', 'friday']), 'Mon, Fri')
    assert.equal(weekdaysText([]), 'every day')
  })
})

describe('the strip', () => {
  it('draws a half-day Saturday shorter than a full Monday, and an off day with no bar', () => {
    const cells = stripCells(SAT_HALF)
    assert.equal(cells.length, 7)
    assert.equal(cells[0].ratio, 1)
    assert.ok(cells[5].ratio < cells[0].ratio, 'Saturday is shorter')
    assert.ok(cells[5].ratio >= 1 / 3, 'but never so short that it reads as off')
    assert.equal(cells[6].ratio, 0)
    assert.equal(cells[6].working, false)
    assert.equal(cells[5].label, 'Sat 09:00–14:00')
    assert.equal(cells[6].label, 'Sun off')
  })

  it('marks a day that ends the next morning', () => {
    const cells = stripCells(weekOf(MON_TO_FRI, '22:00', '06:00'))
    assert.equal(cells[0].overnight, true)
    assert.match(cells[0].label, /ends next day/)
    assert.equal(stripCells(weekOf(MON_TO_FRI))[0].overnight, false)
  })

  it('gives a worked day with no hours a middle bar rather than nothing', () => {
    const cells = stripCells([{ weekday: 'monday', is_working: true, in_time: null, out_time: null }])
    assert.equal(cells[0].working, true)
    assert.ok(cells[0].ratio > 0)
  })
})

describe('editing a week', () => {
  it('gives a day the week\'s usual hours when it is turned on, and clears them when it is turned off', () => {
    const turnedOn = setDay(weekOf(MON_TO_FRI, '08:00', '16:30'), 'saturday', { is_working: true })
    assert.deepEqual(turnedOn[5], { weekday: 'saturday', is_working: true, in_time: '08:00', out_time: '16:30' })
    const off = setDay(turnedOn, 'saturday', { is_working: false })
    assert.deepEqual(off[5], { weekday: 'saturday', is_working: false, in_time: null, out_time: null })
  })

  it('changes one time and leaves the rest of the week alone', () => {
    const next = setDay(SAT_HALF, 'saturday', { out_time: '13:00' })
    assert.equal(next[5].out_time, '13:00')
    assert.equal(next[0].out_time, '18:00')
  })

  it('makes a half-day Saturday from half of the first day, to the half hour, without guessing hours', () => {
    assert.equal(applyPattern(weekOf(MON_TO_FRI), 'half-saturday')[5].out_time, '13:30')
    assert.equal(applyPattern(weekOf(MON_TO_FRI, '08:00', '16:00'), 'half-saturday')[5].out_time, '12:00')
    assert.equal(applyPattern(weekOf(MON_TO_FRI), 'half-saturday')[5].is_working, true)
    assert.equal(applyPattern(weekOf(MON_TO_FRI), 'half-saturday')[6].is_working, false)
  })

  it('moves between Mon-Fri and Mon-Sat without touching Sunday', () => {
    const sat = applyPattern(weekOf(MON_TO_FRI), 'mon-sat')
    assert.equal(currentPattern(sat), 'mon-sat')
    assert.equal(sat[6].is_working, false)
    assert.equal(currentPattern(applyPattern(sat, 'mon-fri')), 'mon-fri')
    assert.equal(currentPattern(emptyWeek()), null)
  })

  it('copies the first day\'s hours onto every day that is already worked, leaving off days off', () => {
    const odd = setDay(weekOf(MON_TO_FRI), 'friday', { out_time: '15:00' })
    const copied = applyPattern(odd, 'copy-first')
    assert.equal(copied[4].out_time, '18:00')
    assert.equal(copied[5].is_working, false)
  })
})

describe('what stops a save', () => {
  it('says nothing about a sound week', () => {
    assert.deepEqual(weekProblems(SAT_HALF, 60).errors, [])
  })

  it('refuses a week with no working day', () => {
    assert.deepEqual(weekProblems(emptyWeek()).errors, ['Pick at least one working day.'])
  })

  it('names the day that has no hours, or the same start and end', () => {
    const week = setDay(setDay(weekOf(MON_TO_FRI), 'monday', { in_time: null }), 'tuesday', { out_time: '09:00' })
    const problems = weekProblems(week)
    assert.equal(problems.byDay.monday, 'Set a start and an end.')
    assert.equal(problems.byDay.tuesday, 'Start and end are the same.')
    assert.ok(problems.errors.some((line) => line.startsWith('Monday:')))
  })

  it('refuses a break as long as the shortest working day', () => {
    assert.match(weekProblems(SAT_HALF, 300).errors.join(' '), /break has to be shorter/)
    assert.deepEqual(weekProblems(SAT_HALF, 299).errors, [])
  })

  it('lets a night shift through: an end before the start is a shift into the morning, not a mistake', () => {
    assert.deepEqual(weekProblems(weekOf(MON_TO_FRI, '22:00', '06:00'), 30).errors, [])
  })
})

describe('the body of a shift save', () => {
  const form = { ...shiftToForm(null), name: '  Morning ', code: ' MO ', category: 'morning' as const, week: SAT_HALF, breakMinutes: 45, graceMinutes: 10 }

  it('sends the seven days and derives the headline hours from them', () => {
    const body = buildShiftInput(form)
    assert.equal(body.name, 'Morning')
    assert.equal(body.code, 'MO')
    assert.equal(body.start_time, '09:00')
    assert.equal(body.end_time, '18:00')
    assert.equal(body.days?.length, 7)
    assert.deepEqual(body.days?.[5], { weekday: 'saturday', is_working: true, in_time: '09:00', out_time: '14:00' })
    assert.equal(body.category, 'morning')
    assert.equal(body.break_minutes, 45)
    assert.equal(body.status, 1)
  })

  it('leaves out what is empty and sends custom fields only when there are answers', () => {
    const plain = buildShiftInput({ ...form, code: '', description: '  ' })
    assert.equal('code' in plain, false)
    assert.equal('description' in plain, false)
    assert.equal('custom_fields' in plain, false)
    assert.equal('custom_fields' in buildShiftInput(form, {}), false)
    assert.deepEqual(buildShiftInput(form, { '61': 'note' }).custom_fields, { '61': 'note' })
  })

  it('opens an existing shift whose server sent no days from its headline hours', () => {
    const values = shiftToForm({ name: 'General', code: null, color: null, break_minutes: 60, grace_minutes: 10, description: null, status: 1, start_time: '09:00', end_time: '18:00' })
    assert.equal(summariseWeek(values.week), 'Mon–Fri 09:00–18:00')
    assert.equal(values.category, 'custom')
    assert.equal(values.active, true)
  })

  it('paints a shift with no colour in a neutral that exists', () => {
    assert.equal(shiftPaint(null), 'var(--muted-foreground)')
    assert.equal(shiftPaint('#2563eb'), '#2563eb')
  })
})

describe('what an Employee save may say about the roster', () => {
  const week = SAT_HALF

  it('says nothing when nothing changed: no schedule, no shift_id', () => {
    assert.deepEqual(rosterFieldsForSave({ week, shiftId: 4 }, { week, shiftId: 4 }), {})
    assert.deepEqual(rosterFieldsForSave({ week, shiftId: null }, { week, shiftId: '' }), {})
  })

  it('says nothing for the same hours written differently (09:00:00 against 09:00)', () => {
    const verbose = week.map((day) => ({ ...day, in_time: day.in_time ? `${day.in_time}:00` : null, out_time: day.out_time ? `${day.out_time}:00` : null }))
    assert.deepEqual(rosterFieldsForSave({ week: verbose }, { week }), {})
  })

  it('says nothing when the form never carried a roster at all', () => {
    assert.deepEqual(rosterFieldsForSave({ week, shiftId: 4 }, {}), {})
  })

  it('sends the schedule only when the week differs, and only the schedule', () => {
    const changed = setDay(week, 'friday', { out_time: '17:00' })
    const sent = rosterFieldsForSave({ week, shiftId: 4 }, { week: changed, shiftId: 4 })
    assert.deepEqual(Object.keys(sent), ['schedule'])
    assert.equal(sent.schedule?.length, 7)
    assert.deepEqual(sent.schedule?.[4], { day: 'friday', working: true, in_time: '09:00', out_time: '17:00' })
  })

  it('sends the shift only when it differs, and a cleared shift as null', () => {
    assert.deepEqual(rosterFieldsForSave({ shiftId: 4 }, { shiftId: 5 }), { shift_id: 5 })
    assert.deepEqual(rosterFieldsForSave({ shiftId: 4 }, { shiftId: '' }), { shift_id: null })
  })

  it('turns the Directory\'s own entries back into a week and back again', () => {
    const entries = [{ day: 'monday' as const, working: true, in_time: '09:00', out_time: '18:00' }]
    assert.equal(entriesToWeek(entries)[0].is_working, true)
    assert.equal(entriesToWeek(null).every((day) => !day.is_working), true)
  })
})

describe('assigning people', () => {
  it('builds the body with the days and the override only when they mean something', () => {
    assert.deepEqual(assignBody(3, [1, 2]), { shift_id: 3, employee_ids: [1, 2] })
    assert.deepEqual(assignBody(3, [1], { weekdays: [] }), { shift_id: 3, employee_ids: [1] })
    assert.deepEqual(assignBody(3, [1], { weekdays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] }), { shift_id: 3, employee_ids: [1] })
    assert.deepEqual(assignBody(3, [1], { weekdays: ['saturday'], overrideEmployeeHours: true }, true), {
      shift_id: 3, employee_ids: [1], weekdays: ['saturday'], override_employee_hours: true, preview: true,
    })
    assert.equal('override_employee_hours' in assignBody(3, [1], { overrideEmployeeHours: false }), false)
  })

  it('reads the people left alone from the contract\'s list and from the older name map', () => {
    assert.deepEqual(leftAloneList([{ user_id: 7, weekdays: ['saturday'] }, { user_id: 'x' }]), [{ user_id: 7, weekdays: ['saturday'] }])
    assert.deepEqual(leftAloneList({ '9': 'Asha Patel' }), [{ user_id: 9, weekdays: [], name: 'Asha Patel' }])
    assert.deepEqual(leftAloneList(undefined), [])
  })

  it('works out how many already match from the three numbers the server sends', () => {
    assert.deepEqual(previewFigures({ employees: 10, employees_touched: 6, employees_left_alone: 2, total_would_change: 3 }), {
      people: 10, willChange: 6, keepOwn: 2, alreadyMatch: 2, overwrites: 3,
    })
    assert.deepEqual(previewFigures(null), { people: 0, willChange: 0, keepOwn: 0, alreadyMatch: 0, overwrites: 0 })
    assert.equal(previewFigures({ employees: 2, employees_touched: 5 }).alreadyMatch, 0, 'never negative')
  })
})

describe('the desk\'s tabs and addresses', () => {
  it('has the four tabs of the contract in order', () => {
    assert.deepEqual([...ATTENDANCE_DESK_TAB_IDS], ['attendance', 'shifts', 'schedules', 'history'])
  })

  it('opens a tab from ?tab=, a repeated value reading as its first, and anything else as Attendance', () => {
    assert.equal(parseDeskTab('shifts'), 'shifts')
    assert.equal(parseDeskTab(['history', 'shifts']), 'history')
    assert.equal(parseDeskTab('nonsense'), 'attendance')
    assert.equal(parseDeskTab(null), 'attendance')
    assert.equal(parseDeskTab(undefined), 'attendance')
  })

  it('sends the retired tab names of the old desk to where their content went', () => {
    assert.equal(parseDeskTab('hours'), 'schedules')
    assert.equal(parseDeskTab('grid'), 'attendance')
  })

  it('writes the address Shift Master now leads to, and keeps the menu row\'s own path', () => {
    assert.equal(SHIFTS_TAB_HREF, '/module/hrit-solutions/attendance-management/manage-employee-attendance?tab=shifts')
    assert.equal(deskHref('schedules', { state: 'unset' }), '/module/hrit-solutions/attendance-management/manage-employee-attendance?tab=schedules&state=unset')
    assert.equal(deskHref(null), '/module/hrit-solutions/attendance-management/manage-employee-attendance')
  })
})

describe('category starting points', () => {
  it('moves the worked days to the category\'s usual hours and leaves the days that are off alone', async () => {
    const { applyCategoryHours } = await import('./shift-schedule')
    const night = applyCategoryHours(SAT_HALF, 'night')
    assert.equal(night[0].in_time, '22:00')
    assert.equal(night[5].out_time, '06:00')
    assert.equal(night[6].is_working, false)
    assert.deepEqual(applyCategoryHours(SAT_HALF, 'custom'), normaliseWeek(SAT_HALF))
  })
})

import { personSchedule, weekDifferences, weekFromColumns } from './shift-schedule'

describe('reading a person', () => {
  const COLUMNS = {
    monday: 1, tuesday: 1, wednesday: 1, thursday: 1, friday: 1, saturday: 1, sunday: 0,
    monday_in_date: '09:00:00', monday_out_date: '18:00:00',
    tuesday_in_date: '09:00:00', tuesday_out_date: '18:00:00',
    wednesday_in_date: '09:00:00', wednesday_out_date: '18:00:00',
    thursday_in_date: '09:00:00', thursday_out_date: '18:00:00',
    friday_in_date: '09:00:00', friday_out_date: '18:00:00',
    saturday_in_date: '09:00:00', saturday_out_date: '14:00:00',
    sunday_in_date: '00:00:00', sunday_out_date: '00:00:00',
  }

  it('reads the twenty-one columns as a week, an off day carrying no time even when 00:00:00 is stored', () => {
    const week = weekFromColumns(COLUMNS)
    assert.equal(summariseWeek(week), 'Mon–Fri 09:00–18:00 · Sat 09:00–14:00')
    assert.deepEqual(week[6], { weekday: 'sunday', is_working: false, in_time: null, out_time: null })
  })

  it('reads 00:00:00 on a worked day as no time, and a real midnight start as midnight', () => {
    assert.equal(weekFromColumns({ saturday: 1, saturday_in_date: '00:00:00', saturday_out_date: '00:00:00' })[5].in_time, null)
    assert.equal(weekFromColumns({ monday: 1, monday_in_date: '00:00', monday_out_date: '08:00' })[0].in_time, '00:00')
  })

  it('says unset for a person with no working day and no shift: never a guess', () => {
    assert.equal(personSchedule(null, { monday: 0, tuesday: 0 }).kind, 'unset')
    assert.equal(personSchedule(null, null).kind, 'unset')
  })

  it('says custom hours for a rostered person with no shift, and shift when the row has one', () => {
    assert.equal(personSchedule(null, COLUMNS).kind, 'custom')
    const onShift = personSchedule(null, { ...COLUMNS, shift_id: 4, shift_name: 'General' })
    assert.equal(onShift.kind, 'shift')
    assert.equal(onShift.shiftName, 'General')
    assert.equal(onShift.drift, false, 'an older server cannot say drifted, so it never claims it')
  })

  it('trusts the server\'s own answer over the columns', () => {
    const answer = personSchedule({ kind: 'shift', shift_id: 2, shift_name: 'Early', color: 'var(--chart-teal)', week: weekOf(MON_TO_FRI, '08:00', '16:30'), drift: true }, COLUMNS)
    assert.equal(answer.shiftName, 'Early')
    assert.equal(answer.drift, true)
    assert.equal(summariseWeek(answer.week), 'Mon–Fri 08:00–16:30')
  })

  it('lists the days on which a person\'s hours differ from their shift, saying both', () => {
    const own = setDay(weekOf(MON_TO_FRI), 'friday', { out_time: '17:00' })
    assert.deepEqual(weekDifferences(weekOf(MON_TO_FRI), own), [{ weekday: 'friday', shift: '09:00–18:00', own: '09:00–17:00' }])
    assert.deepEqual(weekDifferences(weekOf(MON_TO_FRI), weekOf(MON_TO_FRI)), [])
    assert.equal(weekDifferences(weekOf(MON_TO_FRI), SAT_HALF)[0].shift, 'off')
  })
})

import { graceFromProblem, nextMonthKey } from './shift-schedule'

describe('the grace switch', () => {
  it('finds next month, across the new year too', () => {
    assert.equal(nextMonthKey(new Date(2026, 11, 22)), '2027-01')
    assert.equal(nextMonthKey(new Date(2026, 0, 31)), '2026-02')
  })

  it('refuses a start that is this month or earlier, and accepts next month onwards', () => {
    const today = new Date(2026, 11, 22)
    assert.match(graceFromProblem('2026-12', today) ?? '', /next month/)
    assert.match(graceFromProblem('2026-01', today) ?? '', /next month/)
    assert.equal(graceFromProblem('2027-01', today), null)
    assert.equal(graceFromProblem('2027-06', today), null)
    assert.ok(graceFromProblem('', today))
    assert.ok(graceFromProblem('2027-13', today))
  })
})

import { initialRosterChoice, rosterFieldsForCreate } from './shift-schedule'

describe('adding an employee', () => {
  it('sends the shift alone, the schedule alone, or nothing: never both and never a made-up week', () => {
    assert.deepEqual(rosterFieldsForCreate({ mode: 'shift', shiftId: '4', week: SAT_HALF }), { shift_id: 4 })
    assert.deepEqual(Object.keys(rosterFieldsForCreate({ mode: 'custom', shiftId: '4', week: SAT_HALF })), ['schedule'])
    assert.deepEqual(rosterFieldsForCreate({ mode: 'later', shiftId: '4', week: SAT_HALF }), {})
  })

  it('sends nothing for a shift that was never chosen or a custom week with no working day', () => {
    assert.deepEqual(rosterFieldsForCreate({ mode: 'shift', shiftId: '' }), {})
    assert.deepEqual(rosterFieldsForCreate({ mode: 'shift', shiftId: null }), {})
    assert.deepEqual(rosterFieldsForCreate({ mode: 'custom', week: emptyWeek() }), {})
    assert.deepEqual(rosterFieldsForCreate({ mode: 'custom' }), {})
  })

  it('opens on the department\'s shift, else the organisation\'s own week, else "later"', () => {
    assert.equal(initialRosterChoice({ departmentDefaultShiftId: 3, defaultWeek: SAT_HALF }), 'shift')
    assert.equal(initialRosterChoice({ defaultWeek: SAT_HALF }), 'custom')
    assert.equal(initialRosterChoice({ defaultWeek: emptyWeek() }), 'later')
    assert.equal(initialRosterChoice({}), 'later')
  })
})
