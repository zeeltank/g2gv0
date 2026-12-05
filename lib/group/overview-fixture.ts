import type { GroupOverview, GroupOverviewMetric, GroupOverviewTotal } from '../../services/group'

/**
 * A group overview answer shaped like the server's, for the formatting and screen tests: a parent and two branches (one with its term
 * ended), a real zero, a metric that could not be measured, a ratio with its 5 / 7, a rate whose group total is null with a note, and a
 * module this front end has never heard of.
 */

type Overrides = Partial<GroupOverviewMetric>

const metric = (key: string, module: string, label: string, over: Overrides = {}): GroupOverviewMetric => ({
  key, module, label, unit: null, kind: 'count', value: null, numerator: null, denominator: null, empty_reason: null, ...over,
})

const total = (key: string, module: string, label: string, over: Partial<GroupOverviewTotal> = {}): GroupOverviewTotal => ({
  key, module, label, unit: null, kind: 'count', value: null, numerator: null, denominator: null, note: null, ...over,
})

export const NOT_TRACKED = 'Tasks are not tracked for this institute.'
export const NO_REGISTER = 'No attendance register has been set up.'
export const RATE_NOTE = 'A rate cannot be added up across institutes.'
export const LEFT_OUT_NOTE = '1 institute(s) have nothing recorded and are left out.'

export function overviewPayload(): GroupOverview['data'] {
  return {
    as_of: '2026-11-30',
    parent_sub_institute_id: 10,
    // Sent branch first on purpose: the page, not the server's ordering, puts the headquarters on top.
    entities: [
      {
        id: 21, name: 'Branch A', short_code: 'BA', is_parent: false, syear: '2026', term_open: true,
        metrics: {
          total_employees: metric('total_employees', 'workforce', 'Total employees', { value: 30 }),
          compliance_rate: metric('compliance_rate', 'workforce', 'Compliance rate', { kind: 'percent', unit: '%', value: 80 }),
          attendance_today: metric('attendance_today', 'workforce', 'Attendance today', { kind: 'ratio', unit: '%', value: 50, numerator: 15, denominator: 30 }),
          overdue_tasks: metric('overdue_tasks', 'tasks', 'Overdue tasks', { value: 4 }),
          course_completion: metric('course_completion', 'learning', 'Course completion', { kind: 'ratio', unit: '%', value: 40, numerator: 2, denominator: 5 }),
          pilot_score: metric('pilot_score', 'newthing', 'Pilot score', { value: 9 }),
        },
      },
      {
        id: 10, name: 'Parent Group', short_code: 'PG', is_parent: true, syear: '2026', term_open: true,
        metrics: {
          total_employees: metric('total_employees', 'workforce', 'Total employees', { value: 12 }),
          compliance_rate: metric('compliance_rate', 'workforce', 'Compliance rate', { kind: 'percent', unit: '%', value: 83.3 }),
          attendance_today: metric('attendance_today', 'workforce', 'Attendance today', { kind: 'ratio', unit: '%', value: 71.4, numerator: 5, denominator: 7 }),
          overdue_tasks: metric('overdue_tasks', 'tasks', 'Overdue tasks', { value: null, empty_reason: NOT_TRACKED }),
          course_completion: metric('course_completion', 'learning', 'Course completion', { kind: 'ratio', unit: '%', value: 60, numerator: 3, denominator: 5 }),
          pilot_score: metric('pilot_score', 'newthing', 'Pilot score', { value: 7 }),
        },
      },
      {
        id: 22, name: 'Branch B', short_code: 'BB', is_parent: false, syear: '2025', term_open: false,
        metrics: {
          // A real zero: nobody is employed here yet. It must read "0", not a dash.
          total_employees: metric('total_employees', 'workforce', 'Total employees', { value: 0 }),
          compliance_rate: metric('compliance_rate', 'workforce', 'Compliance rate', { kind: 'percent', unit: '%', value: null, empty_reason: 'No compliance items are assigned.' }),
          attendance_today: metric('attendance_today', 'workforce', 'Attendance today', { kind: 'ratio', unit: '%', value: null, numerator: null, denominator: 0, empty_reason: NO_REGISTER }),
          overdue_tasks: metric('overdue_tasks', 'tasks', 'Overdue tasks', { value: 0 }),
          course_completion: metric('course_completion', 'learning', 'Course completion', { kind: 'ratio', unit: '%', value: null, empty_reason: 'No enrolments yet.' }),
          pilot_score: metric('pilot_score', 'newthing', 'Pilot score', { value: 5 }),
        },
      },
    ],
    totals: {
      total_employees: total('total_employees', 'workforce', 'Total employees', { value: 42 }),
      // Deliberately null: a rate cannot be added across institutes, and the server says so rather than averaging.
      compliance_rate: total('compliance_rate', 'workforce', 'Compliance rate', { kind: 'percent', unit: '%', value: null, note: RATE_NOTE }),
      attendance_today: total('attendance_today', 'workforce', 'Attendance today', { kind: 'ratio', unit: '%', value: 66.7, numerator: 20, denominator: 30, note: LEFT_OUT_NOTE }),
      overdue_tasks: total('overdue_tasks', 'tasks', 'Overdue tasks', { value: 4 }),
      course_completion: total('course_completion', 'learning', 'Course completion', { kind: 'ratio', unit: '%', value: 50, numerator: 5, denominator: 10 }),
      // Not 7 + 9 + 5: a total is whatever the server measured (a weighted figure, say), and the page must show that, not a sum.
      pilot_score: total('pilot_score', 'newthing', 'Pilot score', { value: 99 }),
    },
  }
}
