/**
 * MOBILITY, THE PURE PARTS OF THE UI REWORK (25 Dec 2026, track T2): the words and the options, and what the source of the screen may no longer contain.
 *
 *   - the Center filter (its choices are `locationFilterOptions`) offers the organisation's centers (value = the center's name), then each different location text typed on a job, marked
 *     "(not a configured center)";
 *   - the Grade filter writes each grade as the forms do ("G2 - Executive"), stores the grade alone, and the answer to "what is Grade?" is one plain sentence;
 *   - `?action=create-job` is understood, anything else is ignored, and the key comes out of the address;
 *   - a transfer is said in one sentence in the tense its status calls for; days are read as written; a role key is words;
 *   - the file of the screen has no Print button, no settings gear, no "Apply Filters", no auto-selected job and no "Select a job..." text, and the new drawer follows the design rules;
 *   - the jobs list has ONE filter row (round 2, 25 Dec 2026): no disabled Business Unit, no "Save View", no hand-made "Clear N Filters" / "No Filters" label, and the kit draws "Clear filters".
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import {
  ACTION_PARAM,
  GRADE_HELP,
  gradeFilterOptions,
  locationFilterOptions,
  mobilityActionFrom,
  withoutActionParam,
} from '../../components/domain/talent/mobility-succession/mobility-fields'
import { formatDay, roleLabel, transferSentence, waitingSentence } from '../../components/domain/talent/mobility-succession/mobility-transfer-sheet'

const ROOT = join(__dirname, '..', '..')
const MOBILITY = 'components/domain/talent/mobility-succession/mobility-center.tsx'
const SHEET = 'components/domain/talent/mobility-succession/mobility-transfer-sheet.tsx'

/** A source file without its comments (a comment may name what the rule forbids), line endings made plain. */
function code(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8')
    .replace(/\r\n/g, '\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
}

describe('the Location filter', () => {
  const centers = [{ id: '4', name: 'Adajan' }, { id: '5', name: 'Bopal' }]

  it('offers "All", every center by its name, then each different typed location that matches none, marked', () => {
    assert.deepEqual(locationFilterOptions(centers, ['adajan', ' Surat Campus ', 'Surat campus', '', null, undefined, 'Pal']), [
      { value: 'All', label: 'Location: All' },
      { value: 'Adajan', label: 'Location: Adajan' },
      { value: 'Bopal', label: 'Location: Bopal' },
      { value: 'Surat Campus', label: 'Location: Surat Campus (not a configured center)' },
      { value: 'Pal', label: 'Location: Pal (not a configured center)' },
    ])
  })

  it('is "All" alone when there are no centers and nothing typed: the screen disables the filter and says why', () => {
    assert.deepEqual(locationFilterOptions([], []), [{ value: 'All', label: 'Location: All' }])
    assert.deepEqual(locationFilterOptions([], [null, '  ']), [{ value: 'All', label: 'Location: All' }])
  })

  it('still lists the typed locations when the organisation has no centers: an old job stays filterable', () => {
    assert.deepEqual(locationFilterOptions([], ['Surat Campus']).map((option) => option.value), ['All', 'Surat Campus'])
  })

  it('lists the typed locations without the mark while the centers are not known yet (a guess about a list that has not arrived)', () => {
    assert.deepEqual(locationFilterOptions([], ['Surat Campus'], false).map((option) => option.label), ['Location: All', 'Location: Surat Campus'])
    assert.deepEqual(locationFilterOptions([{ id: '4', name: 'Adajan' }], ['Surat Campus'], false).map((option) => option.label), ['Location: All', 'Location: Adajan', 'Location: Surat Campus'])
  })
})

describe('the Grade filter', () => {
  const LADDER = [{ grade: 'G1', designation: 'Trainee' }, { grade: 'G2', designation: 'Executive' }, { grade: 'G3', designation: null }]
  const GRADES = [{ value: 'G1', label: 'G1' }, { value: 'G2', label: 'G2' }, { value: 'G3', label: 'G3' }]

  it('writes each grade as the forms do, with its designation from the ladder, and stores the grade alone', () => {
    const options = gradeFilterOptions({ grades: GRADES, grade_ladder: LADDER })

    assert.deepEqual(options.map((option) => option.label), ['Grade: All', 'Grade: G1 - Trainee', 'Grade: G2 - Executive', 'Grade: G3'])
    assert.deepEqual(options.map((option) => option.value), ['All', 'G1', 'G2', 'G3'], 'the jobs list compares the grade as it is stored')
  })

  it('matches a grade to the ladder in any case, and offers the grades as typed when there is no ladder', () => {
    assert.equal(gradeFilterOptions({ grades: [{ value: 'g2', label: 'g2' }], grade_ladder: LADDER })[1].label, 'Grade: g2 - Executive')
    assert.deepEqual(gradeFilterOptions({ grades: [{ value: 'G5', label: 'G5' }] }).map((option) => option.label), ['Grade: All', 'Grade: G5'])
    assert.deepEqual(gradeFilterOptions(null).map((option) => option.label), ['Grade: All'])
  })

  it('has one plain answer to "what is Grade?": the level of the job, not the employee\'s pay', () => {
    assert.match(GRADE_HELP, /level of the job/)
    assert.match(GRADE_HELP, /Designations and grades/)
    assert.match(GRADE_HELP, /not the employee's pay/)
  })
})

describe('?action=create-job', () => {
  it('is understood, in any padding, and nothing else is', () => {
    assert.equal(ACTION_PARAM, 'action')
    assert.equal(mobilityActionFrom('create-job'), 'create-job')
    assert.equal(mobilityActionFrom(' create-job '), 'create-job')
    for (const other of ['create-cycle', 'Create-Job', 'delete-everything', '', '   ', null, undefined]) assert.equal(mobilityActionFrom(other), null, String(other))
  })

  it('comes out of the address and leaves the rest of it alone', () => {
    assert.equal(withoutActionParam('/module/talent/mobility', 'action=create-job'), '/module/talent/mobility')
    assert.equal(withoutActionParam('/module/talent/mobility', 'tab=jobs&action=create-job&x=1'), '/module/talent/mobility?tab=jobs&x=1')
    assert.equal(withoutActionParam('/module/talent/mobility', new URLSearchParams('action=create-job&x=1')), '/module/talent/mobility?x=1')
    assert.equal(withoutActionParam('/module/talent/mobility', ''), '/module/talent/mobility')
  })
})

describe('the words of the transfer drawer', () => {
  const ASHA = { name: 'Asha Rao' }
  const SIDES = { from: { department: 'Accounts', jobrole: 'Accountant' }, to: { department: 'Finance', jobrole: 'Senior accountant' } }

  it('says the move in one sentence, in the tense its status calls for', () => {
    assert.equal(transferSentence({ status: 'Pending', effective_date: '2027-01-15', employee: ASHA, ...SIDES }), 'Asha Rao moves from Accounts (Accountant) to Finance (Senior accountant) on 15 Jan 2027.')
    assert.equal(transferSentence({ status: 'Approved', effective_date: '2027-01-15', employee: ASHA, ...SIDES }), 'Asha Rao moves from Accounts (Accountant) to Finance (Senior accountant) on 15 Jan 2027.')
    assert.equal(transferSentence({ status: 'Completed', effective_date: '2027-01-15', employee: ASHA, ...SIDES }), 'Asha Rao moved from Accounts (Accountant) to Finance (Senior accountant) on 15 Jan 2027.')
    assert.equal(transferSentence({ status: 'Cancelled', effective_date: '2027-01-15', employee: ASHA, ...SIDES }), 'The move of Asha Rao from Accounts (Accountant) to Finance (Senior accountant) on 15 Jan 2027 was cancelled.')
  })

  it('says only what is known: no origin, no role, a center, no name', () => {
    assert.equal(transferSentence({ status: 'Pending', effective_date: '2027-01-15', employee: ASHA, to: { department: 'Finance', jobrole: 'Senior accountant' } }), 'Asha Rao moves to Finance (Senior accountant) on 15 Jan 2027.')
    assert.equal(transferSentence({ status: 'Pending', effective_date: '2027-01-15', employee: ASHA, from: { department: 'Accounts' }, to: { department: 'Finance', center: 'Surat Campus' } }), 'Asha Rao moves from Accounts to Finance at Surat Campus on 15 Jan 2027.')
    assert.equal(transferSentence({ status: 'Pending', effective_date: null, employee: null, to: { jobrole: 'Lead' } }), 'This employee moves to Lead.')
  })

  it('reads the row of the list too, before the detail has arrived', () => {
    assert.equal(
      transferSentence({ status: 'Pending', effective_date: '2027-01-15T00:00:00.000000Z', employee: ASHA, from_department: 'Accounts', from_jobrole: null, to_department: 'Finance', to_jobrole: 'Analyst' }),
      'Asha Rao moves from Accounts to Finance (Analyst) on 15 Jan 2027.',
    )
  })

  it('reads a day as it was written, whatever time zone the person is in', () => {
    assert.equal(formatDay('2027-01-15'), '15 Jan 2027')
    assert.equal(formatDay('2027-12-01T00:00:00.000000Z'), '1 Dec 2027')
    assert.equal(formatDay(''), '')
    assert.equal(formatDay(null), '')
    assert.equal(formatDay('not a date'), '')
  })

  it('turns a role key into words, and says what a gated transfer is waiting for', () => {
    assert.equal(roleLabel('hr_manager'), 'HR manager')
    assert.equal(roleLabel('administrator'), 'Administrator')
    assert.equal(roleLabel('finance_head'), 'Finance head')
    assert.equal(roleLabel(null), '')

    assert.equal(waitingSentence({ pending: true, step_name: 'HR review', approver_role: 'hr_manager', step: 1, of: 2 }), 'Waiting for HR manager, step 1 of 2')
    assert.equal(waitingSentence({ pending: true, step_name: 'HR review', approver_role: null, step: null, of: null }), 'Waiting for HR review')
    assert.equal(waitingSentence({ pending: false, step_name: null, approver_role: null, step: null, of: 2 }), '')
    assert.equal(waitingSentence(null), '')
    assert.equal(waitingSentence(undefined), '')
  })
})

describe('what the source of the Mobility screen may no longer contain', () => {
  const source = code(MOBILITY)

  it('has no Print button, no settings gear, no "Apply Filters" (the list refetches on every change) and no "Export"', () => {
    assert.ok(!/window\.print/.test(source), 'Print is back')
    assert.ok(!/<Printer\b/.test(source) && !/<Settings\b/.test(source), 'the gear or the printer icon is back')
    assert.ok(!/Apply Filters/.test(source), 'the redundant Apply Filters button is back')
    assert.ok(!/>\s*Export\b/.test(source))
  })

  it('opens the panel only on a click: no auto-selected job, no "Select a job..." text, and selecting a job is not a reason to read the list again', () => {
    assert.ok(!/setSelectedJob\(jobsRes\.data\[0\]\)/.test(source), 'the first job is selected on its own again')
    assert.ok(!/Select a job to view details/.test(source))
    assert.ok(!/filterStatus, selectedJob\]/.test(source), 'selecting a job refetches the list again')
    assert.match(source, /selectedJob \? 'xl:col-span-9' : 'xl:col-span-12'/, 'the list takes the whole width while the panel is closed')
  })

  it('edits and applies for the job that was asked for, not whichever job the panel shows', () => {
    assert.match(source, /updateJob\(editingJob\.id,/)
    assert.match(source, /job_posting_id: applyingJob\.id/)
    assert.ok(!/updateJob\(selectedJob\.id/.test(source))
    assert.ok(!/job_posting_id: selectedJob\.id/.test(source))
  })

  it('clears the status filter with the others, and counts every filter of the row, the search included', () => {
    assert.match(source, /setFilterStatus\('All'\); setSearch\(''\)/)
    assert.match(source, /countActive\(\[search, filterDept, filterLoc, filterGrade, filterJobType, filterStatus\]\)/)
  })

  it('has ONE filter row: the kit\'s, with no disabled Business Unit, no "Save View" and no hand-made Clear or "No Filters" button', () => {
    assert.match(source, /<DashboardFilters\b/)
    assert.ok(!/Business Unit/.test(source), 'the disabled Business Unit is back')
    assert.ok(!/Save View|Bookmark/.test(source), 'the disabled Save View is back')
    assert.ok(!/No Filters|Clear \$\{/.test(source), 'a hand-made Clear button is back')
    assert.ok(!/Search jobs\.\.\./.test(source), 'the separate search box of the list header is back')
  })
})

describe('the transfer drawer follows the design rules of the Talent module', () => {
  const source = code(SHEET)

  it('has no tiny type, no heavy weight, no uppercase label, no red tint, no gradient, no native date box', () => {
    assert.ok(!/text-\[(?:9|10|11)px\]/.test(source), 'text smaller than 12px')
    assert.ok(!/font-(?:semibold|bold|extrabold|black)\b/.test(source), 'a weight other than 400 and 500')
    assert.ok(!/\buppercase\b|\btracking-(?:wide|wider|widest)\b/.test(source), 'an uppercase tracked label')
    assert.ok(!/bg-destructive\/\d+|bg-red-\d+/.test(source), 'a red tint')
    assert.ok(!/gradient|backdrop-blur|shadow-(?:lg|xl|2xl)/.test(source), 'a gradient, a blur or a large shadow')
    assert.ok(!/type=["']date["']/.test(source), 'a native date input')
    assert.ok(!/toLocale(?:Date|Time)?String/.test(source), 'a browser date format')
  })

  it('is a right sheet that is sm:max-w-xl wide and hands focus back to the row', () => {
    assert.match(source, /side="right"/)
    assert.match(source, /sm:max-w-xl/)
    assert.match(source, /onCloseAutoFocus=\{onCloseAutoFocus\}/)
  })
})
