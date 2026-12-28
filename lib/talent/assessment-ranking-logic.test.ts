/**
 * THE WORDS AND THE SMALL DECISIONS OF THE RANKING SCREEN (Talent interviewer programme, wave 4, slice S7a), the pure functions of lib/talent/assessment-ranking.ts, one by one.
 *
 * Nothing here draws anything: the screen and the comparison dialog have their own file (lib/talent/assessment-ranking.test.tsx). The numbers come from the server (the exact JSON of the two
 * routes is in lib/talent/assessment-ranking-kit.ts); this file pins that the front end only chooses WORDS for them and never makes one up:
 *   - a figure the server did not send is a dash, an empty cell or "No result yet", NEVER 0; a real 0 stays 0;
 *   - a candidate with a test still to do keeps a partial composite marked "so far" and has no rank;
 *   - Compare needs two to five ticks and says why in a sentence when it does not have them;
 *   - the CSV has the columns the brief names, none of them an e-mail, a mobile number or a salary, a text that starts with = + - or @ is neutralised for a spreadsheet, and the file is named
 *     `ranking-<posting>-<date>.csv`.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  COMPARE_MAX,
  COMPARE_MIN,
  COMPOSITE_HOW,
  NOT_RANKED_NOTE,
  NO_RESULT,
  cleanFileWord,
  compareState,
  completeText,
  compositeText,
  csvFigure,
  formulaLine,
  interviewCountText,
  levelText,
  missingList,
  missingReasonText,
  postingLabels,
  rankText,
  rankingCsv,
  rankingCsvColumns,
  rankingFileName,
  recommendationsText,
  roundFor,
  testCellText,
  verdictText,
} from './assessment-ranking'
import { RANKING_JSON } from './assessment-ranking-kit'
import type { AssessmentRankingApi, RankingRoundApi, RankingRowApi } from '../../types/recruitment'

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const ranking = (): AssessmentRankingApi => clone(RANKING_JSON.data) as unknown as AssessmentRankingApi

const round = (over: Partial<RankingRoundApi> = {}): RankingRoundApi => ({
  round_no: 1, name: 'Aptitude', state: 'graded', band: 'strong', qualified: true, percent: 80, pass_percent: 60, weight: 1, attempt_no: 1, ...over,
})

describe('the picker\'s words for a posting', () => {
  const posting = (id: number, title: string, department_name: string | null, location = '', status = '') => ({ id, title, department_name, location, status })

  it('is "Title · Department", or the title alone when there is no department', () => {
    const labels = postingLabels([posting(1, 'Accountant', 'Finance'), posting(2, 'Quiet posting', null), posting(3, 'Librarian', '  ')])

    assert.equal(labels.get('1'), 'Accountant · Finance')
    assert.equal(labels.get('2'), 'Quiet posting')
    assert.equal(labels.get('3'), 'Librarian', 'a department that is only spaces is none')
  })

  // FOUND IN THE BROWSER RUN of 28 Dec 2026: two postings called "E2E-CLOSURE delete hired" read the same, and the first one chosen was the one nobody had applied to
  it('tells two postings that read the same apart by their place and status', () => {
    const labels = postingLabels([posting(381, 'Clerk', 'Admin', 'Pune', 'Active'), posting(383, 'Clerk', 'Admin', 'Surat', 'Closed'), posting(5, 'Peon', 'Admin', 'Pune', 'Active')])

    assert.equal(labels.get('381'), 'Clerk · Admin · Pune · Active')
    assert.equal(labels.get('383'), 'Clerk · Admin · Surat · Closed')
    assert.equal(labels.get('5'), 'Peon · Admin', 'a posting that reads differently is left as it was')
  })

  it('adds the posting\'s number when even the place and status read the same, so every label is its own', () => {
    const labels = postingLabels([posting(10, 'Clerk', 'Admin', 'Pune', 'Active'), posting(11, 'Clerk', 'Admin', 'Pune', 'Active'), posting(12, 'Clerk', 'Admin', 'Surat', 'Active')])

    assert.equal(labels.get('10'), 'Clerk · Admin · Pune · Active · no. 10')
    assert.equal(labels.get('11'), 'Clerk · Admin · Pune · Active · no. 11')
    assert.equal(labels.get('12'), 'Clerk · Admin · Surat · Active')
    assert.equal(new Set(labels.values()).size, 3)
  })

  it('works without a place or a status (the fields are optional) and for an empty list', () => {
    const labels = postingLabels([{ id: 1, title: 'Clerk' }, { id: 2, title: 'Clerk' }])

    assert.equal(labels.get('1'), 'Clerk · no. 1')
    assert.equal(labels.get('2'), 'Clerk · no. 2')
    assert.equal(postingLabels([]).size, 0)
  })
})

describe('the words for a test that is missing', () => {
  it('has a plain word for each of the four reasons the server sends', () => {
    assert.equal(missingReasonText('not_sent'), 'not sent yet')
    assert.equal(missingReasonText('in_progress'), 'not finished')
    assert.equal(missingReasonText('awaiting_marks'), 'waiting for marks')
    assert.equal(missingReasonText('no_result'), 'no result')
  })

  it('reads a reason it does not know (a newer server), or none, as "no result" rather than inventing one', () => {
    assert.equal(missingReasonText('something_new'), 'no result')
    assert.equal(missingReasonText(''), 'no result')
    assert.equal(missingReasonText(null), 'no result')
    assert.equal(missingReasonText(undefined), 'no result')
  })

  // FOUND BY THIS TEST and FIXED by the lead (28 Dec 2026): `reason in MISSING_REASON_WORDS` also finds the names every object inherits, so a reason called "toString", "constructor" or "valueOf" was
  // answered with a function instead of "no result". The server only ever sends the four codes, so nothing showed; the lookup is now of an own key.
  it('reads a reason that is a name every object has ("toString", "constructor") as "no result", not as a function', () => {
    for (const name of ['toString', 'constructor', 'valueOf', 'hasOwnProperty', '__proto__']) assert.equal(missingReasonText(name), 'no result', name)
  })

  it('lists the missing tests with their reasons, in the order the server sent them', () => {
    assert.equal(missingList([{ round_no: 2, name: 'Reasoning', reason: 'not_sent' }, { round_no: 3, name: 'Typing', reason: 'in_progress' }]), 'Reasoning (not sent yet), Typing (not finished)')
    assert.equal(missingList([]), '')
  })
})

describe('Complete, or what is missing', () => {
  it('says "Complete" for a complete candidate, whatever the list holds', () => {
    assert.equal(completeText({ complete: true, missing: [] }), 'Complete')
    assert.equal(completeText({ complete: true, missing: [{ round_no: 4, name: 'Old test', reason: 'no_result' }] }), 'Complete')
  })

  it('says "Missing: ..." with each test and why, for a candidate with a test still to do', () => {
    assert.equal(completeText({ complete: false, missing: [{ round_no: 2, name: 'Reasoning', reason: 'in_progress' }] }), 'Missing: Reasoning (not finished)')
    assert.equal(completeText({ complete: false, missing: [{ round_no: 2, name: 'Reasoning', reason: 'awaiting_marks' }, { round_no: 3, name: 'Typing', reason: 'not_sent' }] }), 'Missing: Reasoning (waiting for marks), Typing (not sent yet)')
  })

  it('says "Not complete" when the server did not say what is missing, and never claims completeness', () => {
    assert.equal(completeText({ complete: false, missing: [] }), 'Not complete')
  })
})

describe('the rank', () => {
  it('is the number, with "(tied)" for a tie, and "Not ranked" when the server gave no rank', () => {
    assert.equal(rankText({ rank: 1, tied: false }), '1')
    assert.equal(rankText({ rank: 1, tied: true }), '1 (tied)')
    assert.equal(rankText({ rank: 3, tied: false }), '3')
    assert.equal(rankText({ rank: null, tied: false }), 'Not ranked')
    assert.equal(rankText({ rank: undefined as unknown as null, tied: false }), 'Not ranked')
  })

  it('never ranks a candidate the server did not rank, whatever else the row says (a partial composite, a tie flag)', () => {
    assert.equal(rankText({ rank: null, tied: true }), 'Not ranked')
  })
})

describe('the composite in words', () => {
  it('is the percent as the server worked it out, to one decimal: "84.5%", "93.3%", "80%"', () => {
    assert.equal(compositeText({ percent: 84.5, complete: true }), '84.5%')
    assert.equal(compositeText({ percent: 93.33, complete: true }), '93.3%')
    assert.equal(compositeText({ percent: 80, complete: true }), '80%')
    assert.equal(compositeText({ percent: 100, complete: true }), '100%')
  })

  it('marks a candidate with a test still to do as "so far": "62% so far"', () => {
    assert.equal(compositeText({ percent: 62, complete: false }), '62% so far')
    assert.equal(compositeText({ percent: 95, complete: false }), '95% so far')
  })

  it('is "No result yet" when the server sent no figure, and never 0', () => {
    assert.equal(NO_RESULT, 'No result yet')
    assert.equal(compositeText({ percent: null, complete: false }), 'No result yet')
    assert.equal(compositeText({ percent: null, complete: true }), 'No result yet')
    assert.equal(compositeText({ percent: undefined as unknown as null, complete: false }), 'No result yet')
  })

  it('still says 0% for a candidate who really scored nothing: a zero the server sent is a result', () => {
    assert.equal(compositeText({ percent: 0, complete: true }), '0%')
    assert.equal(compositeText({ percent: 0, complete: false }), '0% so far')
  })
})

describe('what a test cell says', () => {
  it('is "Not sent yet" for a test the candidate was never sent', () => {
    assert.equal(testCellText(undefined), 'Not sent yet')
  })

  it('is the percent of a test that was decided', () => {
    assert.equal(testCellText(round({ percent: 80 })), '80%')
    assert.equal(testCellText(round({ percent: 72.5, band: 'meets' })), '72.5%')
    assert.equal(testCellText(round({ percent: 0, band: 'below', qualified: false })), '0%', 'a decided zero is a zero')
  })

  it('says where an undecided test stands, in words: "Waiting for marks", "In progress", "Not started"', () => {
    assert.equal(testCellText(round({ state: 'submitted', band: 'pending', percent: null, qualified: null })), 'Waiting for marks')
    assert.equal(testCellText(round({ state: 'started', band: 'pending', percent: null, qualified: null })), 'In progress')
    assert.equal(testCellText(round({ state: 'invited', band: 'pending', percent: null, qualified: null })), 'Not started')
  })

  it('does not show the partial percent of a paper that is still waiting for a mark', () => {
    assert.equal(testCellText(round({ state: 'submitted', band: 'pending', percent: 40, qualified: null })), 'Waiting for marks')
  })

  it('says "Not decided yet" for a graded test the server sent no percent for, never a number', () => {
    assert.equal(testCellText(round({ state: 'graded', band: 'strong', percent: null, qualified: null })), 'Not decided yet')
  })

  it('finds a candidate\'s round for a test of the table by the test\'s number', () => {
    const row = ranking().rows[2]
    assert.equal(roundFor(row, { round_no: 1 })?.name, 'Aptitude')
    assert.equal(roundFor(row, { round_no: 2 })?.state, 'invited')
    assert.equal(roundFor(row, { round_no: 9 }), undefined)
  })
})

describe('the decision', () => {
  it('is the server\'s word, "No decision yet" for none, and a dash for a server that has no decision to give', () => {
    assert.equal(verdictText({ verdict: { value: 'advance', label: 'Move to interview' } }), 'Move to interview')
    assert.equal(verdictText({ verdict: { value: 'hold', label: 'Hold' } }), 'Hold')
    assert.equal(verdictText({ verdict: { value: 'decline', label: 'Do not move forward' } }), 'Do not move forward')
    assert.equal(verdictText({ verdict: { value: null, label: 'No decision yet' } }), 'No decision yet')
    assert.equal(verdictText({ verdict: null }), '—')
  })
})

describe('Compare: how many ticks it needs, and the sentence when it does not have them', () => {
  it('asks for two to five', () => {
    assert.equal(COMPARE_MIN, 2)
    assert.equal(COMPARE_MAX, 5)
  })

  it('is off with none, and says to tick two to five', () => {
    assert.deepEqual(compareState(0), { enabled: false, reason: 'Tick two to five candidates to compare them.' })
  })

  it('is off with one, and says one more is needed', () => {
    assert.deepEqual(compareState(1), { enabled: false, reason: 'Tick at least one more candidate to compare.' })
  })

  it('is on with two, three, four and five, with no reason', () => {
    for (const ticked of [2, 3, 4, 5]) assert.deepEqual(compareState(ticked), { enabled: true, reason: null }, String(ticked))
  })

  it('is off with more than five, and says how many to untick', () => {
    assert.deepEqual(compareState(6), { enabled: false, reason: 'Tick at most 5 candidates to compare: untick 1 of them.' })
    assert.deepEqual(compareState(9), { enabled: false, reason: 'Tick at most 5 candidates to compare: untick 4 of them.' })
  })

  it('always gives a sentence when it is off (the reason is text, never only a tooltip), and none when it is on', () => {
    for (let ticked = 0; ticked <= 12; ticked += 1) {
      const state = compareState(ticked)
      assert.equal(state.enabled, ticked >= 2 && ticked <= 5, String(ticked))
      assert.equal(state.reason === null, state.enabled, String(ticked))
    }
  })
})

describe('the line under the table', () => {
  it('is the server\'s own formula of the chosen candidate, after the name', () => {
    const anna = ranking().rows[0]
    assert.equal(formulaLine(anna), 'Anna Aardvark: (Aptitude 80% x 1 + Reasoning 100% x 2) / 3 = 93.3%')
  })

  it('is the general sentence when no candidate is chosen', () => {
    assert.equal(formulaLine(null), COMPOSITE_HOW)
    assert.equal(COMPOSITE_HOW, 'The composite is each test\'s percent times its weight, added up and divided by the weights.')
  })

  it('says why some candidates have no rank', () => {
    assert.equal(NOT_RANKED_NOTE, 'A candidate with a test still to do is listed but not ranked.')
  })
})

describe('a competency level against the level the role needs', () => {
  it('says how far below: "Level 3 (1 below 4)"', () => {
    assert.equal(levelText({ level: 3, required_level: 4, gap: 1 }), 'Level 3 (1 below 4)')
    assert.equal(levelText({ level: 1, required_level: 4, gap: 3 }), 'Level 1 (3 below 4)')
  })

  it('says "meets" when the level reaches the one needed, or goes past it', () => {
    assert.equal(levelText({ level: 4, required_level: 4, gap: 0 }), 'Level 4 (meets 4)')
    assert.equal(levelText({ level: 5, required_level: 4, gap: 0 }), 'Level 5 (meets 4)')
  })

  it('says "Not measured" when the candidate has no level, and never a level 0', () => {
    assert.equal(levelText({ level: null, required_level: 4, gap: null }), 'Not measured')
    assert.equal(levelText({ level: undefined as unknown as null, required_level: 4, gap: null }), 'Not measured')
  })

  it('says only the level when the role needs none', () => {
    assert.equal(levelText({ level: 3, required_level: null, gap: null }), 'Level 3')
  })

  it('works the gap out itself only when the server sent none', () => {
    assert.equal(levelText({ level: 2, required_level: 4, gap: null }), 'Level 2 (2 below 4)')
    assert.equal(levelText({ level: 5, required_level: 4, gap: null }), 'Level 5 (meets 4)')
  })
})

describe('the interviews as counts only', () => {
  it('counts them in words: "0 interviews", "1 interview", "2 interviews"', () => {
    assert.equal(interviewCountText({ count: 0 }), '0 interviews')
    assert.equal(interviewCountText({ count: 1 }), '1 interview')
    assert.equal(interviewCountText({ count: 2 }), '2 interviews')
  })

  it('gives the four recommendations as numbers and no text of a scorecard', () => {
    assert.equal(recommendationsText({ recommendations: { strong_yes: 1, yes: 1, no: 1, strong_no: 0 } }), 'Strong yes 1, Yes 1, No 1, Strong no 0')
    assert.equal(recommendationsText({ recommendations: { strong_yes: 0, yes: 0, no: 0, strong_no: 0 } }), 'Strong yes 0, Yes 0, No 0, Strong no 0')
  })
})

// ── the file ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('a figure in the file', () => {
  it('is at most two decimals with no trailing zero: "80", "84.5", "93.33"', () => {
    assert.equal(csvFigure(80), '80')
    assert.equal(csvFigure(84.5), '84.5')
    assert.equal(csvFigure(93.333333), '93.33')
    assert.equal(csvFigure(12.3456), '12.35')
    assert.equal(csvFigure(100), '100')
  })

  it('is EMPTY, never 0, when the server sent none', () => {
    assert.equal(csvFigure(null), '')
    assert.equal(csvFigure(undefined), '')
    assert.equal(csvFigure(Number.NaN), '')
  })

  it('is "0" for a figure the server really sent as 0', () => {
    assert.equal(csvFigure(0), '0')
  })
})

describe('the columns of the file', () => {
  it('are Rank, Candidate, Position, each test\'s percent, Composite, Complete and Decision, in that order', () => {
    const data = ranking()
    assert.deepEqual(rankingCsvColumns(data.tests, data.job.title).map((column) => column.label), [
      'Rank', 'Candidate', 'Position', 'Aptitude (percent)', 'Reasoning (percent)', 'Composite', 'Complete', 'Decision',
    ])
  })

  it('carry no e-mail, mobile number, salary, resume or token', () => {
    const data = ranking()
    const labels = rankingCsvColumns(data.tests, data.job.title).map((column) => column.label).join('|')
    assert.doesNotMatch(labels, /mail|mobile|phone|salary|ctc|resume|token|address/i)
  })

  it('has one column for each test of the posting, whatever their number', () => {
    const data = ranking()
    const more = [...data.tests, { round_no: 3, name: 'Typing', weight: 1, pass_percent: 50, in_plan: true }]
    assert.equal(rankingCsvColumns(more, 'Accountant').length, 9)
    assert.equal(rankingCsvColumns([], 'Accountant').length, 6)
  })
})

describe('the text of the file for the exact answer of the server (three candidates)', () => {
  it('has a header and one line a candidate: the rank (empty for an unranked one), the percent of each decided test, the composite, Yes or No, the decision', () => {
    assert.equal(
      rankingCsv(ranking()),
      [
        'Rank,Candidate,Position,Aptitude (percent),Reasoning (percent),Composite,Complete,Decision',
        '1,Anna Aardvark,Accountant,80,100,93.33,Yes,No decision yet',
        '1,Bella Bishop,Accountant,100,90,93.33,Yes,Hold',
        ',Dev Dutta,Accountant,95,,95,No,No decision yet',
      ].join('\n'),
    )
  })

  it('leaves the cell of a test that is not decided EMPTY (Dev\'s second test), never 0', () => {
    const lines = rankingCsv(ranking()).split('\n')
    assert.equal(lines[3].split(',')[4], '', 'the Reasoning cell of Dev')
  })

  it('has an empty composite, never 0, for a candidate with no figure, and an empty decision for a server that has none', () => {
    const data = ranking()
    data.rows[2].composite.percent = null
    data.rows[2].rounds = []
    data.rows[2].verdict = null
    assert.equal(rankingCsv(data).split('\n')[3], ',Dev Dutta,Accountant,,,,No,')
  })

  it('writes a decided 0% as 0 (a real result) and an undecided test as empty', () => {
    const data = ranking()
    data.rows[0].rounds[0] = round({ percent: 0, band: 'below', qualified: false })
    const cells = rankingCsv(data).split('\n')[1].split(',')
    assert.equal(cells[3], '0')
  })

  it('carries nothing but the named columns, even if the server\'s row has more (an e-mail, a mobile number, a salary)', () => {
    const data = ranking()
    Object.assign(data.rows[0], { email: 'SENTINEL-EMAIL@leak.example.test', mobile: 'SENTINEL-MOBILE', expected_salary: 987654, resume_path: 'SENTINEL-RESUME', token: 'SENTINEL-TOKEN' })
    const text = rankingCsv(data)
    for (const sentinel of ['SENTINEL-EMAIL', 'SENTINEL-MOBILE', '987654', 'SENTINEL-RESUME', 'SENTINEL-TOKEN']) assert.ok(!text.includes(sentinel), `${sentinel} is not in the file`)
  })

  it('is just the header for a posting nobody sat a test for', () => {
    const data = ranking()
    data.rows = []
    assert.equal(rankingCsv(data), 'Rank,Candidate,Position,Aptitude (percent),Reasoning (percent),Composite,Complete,Decision')
  })
})

describe('a name that a spreadsheet would run as a formula', () => {
  const nameInLine = (name: string): string => {
    const data = ranking()
    data.rows[0].candidate = name

    return rankingCsv(data).split('\n')[1]
  }

  it('starts with an apostrophe when the name starts with =, +, - or @', () => {
    assert.ok(nameInLine('=SUM(A1:A9)').startsWith("1,'=SUM(A1:A9),"), nameInLine('=SUM(A1:A9)'))
    assert.ok(nameInLine('+91 98765').startsWith("1,'+91 98765,"))
    assert.ok(nameInLine('-2+3').startsWith("1,'-2+3,"))
    assert.ok(nameInLine('@cmd').startsWith("1,'@cmd,"))
  })

  it('also makes safe one that starts with a tab or a carriage return (quoted, because of the line break)', () => {
    assert.ok(nameInLine('\tcmd').startsWith("1,'\tcmd,"))
    assert.ok(nameInLine('\rcmd').startsWith('1,"\'\rcmd",'))
  })

  it('quotes a name with a comma or a quote and leaves an ordinary name alone', () => {
    assert.ok(nameInLine('Rao, Anil').startsWith('1,"Rao, Anil",'))
    assert.ok(nameInLine('Anil "Andy" Rao').startsWith('1,"Anil ""Andy"" Rao",'))
    assert.ok(nameInLine('Meera K Shah').startsWith('1,Meera K Shah,'))
  })

  it('makes the position safe the same way (it comes from the posting\'s title)', () => {
    const data = ranking()
    data.job.title = '=HYPERLINK("http://x")'
    assert.ok(rankingCsv(data).split('\n')[1].includes(`,"'=HYPERLINK(""http://x"")",`))
  })

  it('makes a test name in the header safe too', () => {
    const data = ranking()
    data.tests[0].name = '=Aptitude'
    const header = rankingCsv(data).split('\n')[0]
    assert.ok(header.includes(",'=Aptitude (percent),"), header)
    assert.ok(!header.includes(',=Aptitude'), 'no cell of the file starts with a bare "="')
  })
})

describe('the name of the file', () => {
  it('is ranking-<posting title>-<date>.csv, the title in lower case words joined by one hyphen', () => {
    assert.equal(rankingFileName('Accountant', new Date(2026, 11, 28, 15, 30)), 'ranking-accountant-2026-12-28.csv')
    assert.equal(rankingFileName('Senior Accountant (Finance)', new Date(2026, 11, 28)), 'ranking-senior-accountant-finance-2026-12-28.csv')
  })

  it('pads the month and the day', () => {
    assert.equal(rankingFileName('Accountant', new Date(2027, 0, 5)), 'ranking-accountant-2027-01-05.csv')
  })

  it('takes the accents off and leaves nothing a file name must not hold', () => {
    assert.equal(cleanFileWord('Café Manager'), 'cafe-manager')
    assert.equal(cleanFileWord('Maths / Science: Teacher?'), 'maths-science-teacher')
    assert.equal(cleanFileWord('..\\..\\evil name'), 'evil-name')
  })

  it('is never empty: a title of symbols or nothing is "posting"', () => {
    assert.equal(cleanFileWord('!!!'), 'posting')
    assert.equal(cleanFileWord(''), 'posting')
    assert.equal(cleanFileWord('   '), 'posting')
    assert.equal(rankingFileName('', new Date(2026, 11, 28)), 'ranking-posting-2026-12-28.csv')
  })

  it('is never long, and never ends on a hyphen where it was cut', () => {
    const long = cleanFileWord(`${'a'.repeat(58)} bbbbbb`)
    assert.ok(long.length <= 60, String(long.length))
    assert.ok(!long.endsWith('-'))
    assert.equal(cleanFileWord('x'.repeat(200)).length, 60)
  })
})

describe('the sample answer is the one the server sent', () => {
  it('has three candidates, two ranked and tied, one not ranked (so the cases above are real ones)', () => {
    const rows: RankingRowApi[] = ranking().rows
    assert.deepEqual(rows.map((row) => [row.candidate, row.rank, row.tied, row.composite.complete]), [
      ['Anna Aardvark', 1, true, true],
      ['Bella Bishop', 1, true, true],
      ['Dev Dutta', null, false, false],
    ])
  })
})
