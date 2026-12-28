import { toCsv, type CsvColumn } from '@/lib/export-csv'
import { decisionLabel, percentText, roundResult } from '@/components/domain/talent/recruitment/candidate-report-format'
import type {
  AssessmentRankingApi,
  CompareCompetencyApi,
  CompareInterviewsApi,
  CompositeApi,
  CompositeMissingApi,
  CompositeMissingReason,
  RankingRoundApi,
  RankingRowApi,
  RankingTestApi,
} from '@/types/recruitment'

/**
 * THE WORDS AND THE SMALL DECISIONS OF THE RANKING SCREEN (Talent interviewer programme, wave 4, 26 Dec 2026, slice S7a), kept out of the screen so each can be read and tested on its own.
 *
 * The server does the sums (App\Services\Talent\CandidateComposite and CandidateRanking): the composite, the rank, whether a candidate is complete and why a test is missing. NOTHING HERE
 * COMPUTES A FIGURE. This file chooses words for what the server sent, builds the CSV from the rows it sent, and never shows a number the server did not send: a missing figure is a dash or
 * "No result yet", never 0, and a candidate with a test still to do is listed but never given a rank by this side.
 *
 * Words: "Ranking", "Composite", "Compare". A percent is a percent, never "score". Nothing of this reaches an interviewer: the server does not send it to one.
 */

/** How a test that is not decided is explained, in the plain words of the screen (the server sends the reason as one of four codes). */
export const MISSING_REASON_WORDS: Record<CompositeMissingReason, string> = {
  not_sent: 'not sent yet',
  in_progress: 'not finished',
  awaiting_marks: 'waiting for marks',
  no_result: 'no result',
}

/** The most candidates one comparison holds, and the fewest. The server refuses anything else; the screen says so before it asks. */
export const COMPARE_MIN = 2
export const COMPARE_MAX = 5

/** The word for a composite nobody has a figure for. */
export const NO_RESULT = 'No result yet'

/** The sentence under the table when no row is chosen: how the composite is made, in words. */
export const COMPOSITE_HOW = 'The composite is each test\'s percent times its weight, added up and divided by the weights.'

/** Said under the table whatever is chosen: why some candidates have no rank. */
export const NOT_RANKED_NOTE = 'A candidate with a test still to do is listed but not ranked.'

/** What the picker needs of a posting. */
export interface PostingForLabel {
  id: number | string
  title: string
  department_name?: string | null
  location?: string | null
  status?: string | null
}

/**
 * The text of each posting in the picker, by posting number: "Title · Department". Two postings that read the same (one role opened twice) get their place and their status as well, and when
 * even that reads the same, their number: HR must be able to tell which opening they are choosing (found in the browser run of 28 Dec 2026: two "E2E-CLOSURE delete hired" postings, and the
 * first one chosen was the one nobody had applied to).
 */
export function postingLabels(jobs: ReadonlyArray<PostingForLabel>): Map<string, string> {
  const clean = (value: string | null | undefined) => (typeof value === 'string' ? value.trim() : '')
  const base = (job: PostingForLabel) => (clean(job.department_name) ? `${job.title} · ${clean(job.department_name)}` : job.title)

  const groups = new Map<string, PostingForLabel[]>()
  for (const job of jobs) groups.set(base(job), [...(groups.get(base(job)) ?? []), job])

  const labels = new Map<string, string>()

  for (const [label, same] of groups) {
    if (same.length === 1) {
      labels.set(String(same[0].id), label)
      continue
    }

    const fuller = same.map((job) => ({ job, text: [label, clean(job.location), clean(job.status)].filter(Boolean).join(' · ') }))
    const times = new Map<string, number>()
    for (const { text } of fuller) times.set(text, (times.get(text) ?? 0) + 1)

    for (const { job, text } of fuller) labels.set(String(job.id), (times.get(text) ?? 0) > 1 ? `${text} · no. ${job.id}` : text)
  }

  return labels
}

/** The reason a test is missing, as words; an unknown code (a newer server) reads as "no result" rather than inventing a reason. */
export function missingReasonText(reason: string | null | undefined): string {
  // an OWN key only: `in` also finds what every object inherits ("toString", "constructor"), which would print a function
  return reason !== undefined && reason !== null && Object.prototype.hasOwnProperty.call(MISSING_REASON_WORDS, reason) ? MISSING_REASON_WORDS[reason as CompositeMissingReason] : MISSING_REASON_WORDS.no_result
}

/** "Reasoning (not sent yet), Typing (not finished)". */
export function missingList(missing: ReadonlyArray<CompositeMissingApi>): string {
  return missing.map((test) => `${test.name} (${missingReasonText(test.reason)})`).join(', ')
}

/** What the "Complete" column says: "Complete", or what the candidate still has to do. */
export function completeText(composite: Pick<CompositeApi, 'complete' | 'missing'>): string {
  if (composite.complete) return 'Complete'

  return composite.missing.length > 0 ? `Missing: ${missingList(composite.missing)}` : 'Not complete'
}

/** The candidate's place: "1", "1 (tied)", or "Not ranked" (the server gave no rank: a test is still to do). */
export function rankText(row: Pick<RankingRowApi, 'rank' | 'tied'>): string {
  if (row.rank === null || row.rank === undefined) return 'Not ranked'

  return row.tied ? `${row.rank} (tied)` : String(row.rank)
}

/** The composite as the table shows it: the percent, "so far" while a test is still to do, and "No result yet" for none. A figure is the server's; this only chooses the words around it. */
export function compositeText(composite: Pick<CompositeApi, 'percent' | 'complete'>): string {
  if (composite.percent === null || composite.percent === undefined) return NO_RESULT

  return composite.complete ? percentText(composite.percent) : `${percentText(composite.percent)} so far`
}

/** What one test's cell says for a candidate: the percent when it was decided, else where the test stands ("In progress", "Waiting for marks"), and "Not sent yet" for a test with no sitting. */
export function testCellText(round: RankingRoundApi | undefined): string {
  if (!round) return 'Not sent yet'
  if (round.band !== 'pending' && round.percent !== null && round.percent !== undefined) return percentText(round.percent)

  return roundResult(round)
}

/** The round of a candidate for one test of the table, if the candidate sat it. */
export function roundFor(row: Pick<RankingRowApi, 'rounds'>, test: Pick<RankingTestApi, 'round_no'>): RankingRoundApi | undefined {
  return row.rounds.find((round) => round.round_no === test.round_no)
}

/** "The decision" as the table and the file say it: the server's word, and a dash for a server that has no decision to give. */
export function verdictText(row: Pick<RankingRowApi, 'verdict'>): string {
  return row.verdict ? decisionLabel(row.verdict.value) : '—'
}

/** Whether Compare can be pressed, and the sentence that says why not (shown as text beside the button, never only as a tooltip). */
export function compareState(ticked: number): { enabled: boolean; reason: string | null } {
  if (ticked < COMPARE_MIN) {
    return { enabled: false, reason: ticked === 0 ? 'Tick two to five candidates to compare them.' : 'Tick at least one more candidate to compare.' }
  }

  if (ticked > COMPARE_MAX) return { enabled: false, reason: `Tick at most ${COMPARE_MAX} candidates to compare: untick ${ticked - COMPARE_MAX} of them.` }

  return { enabled: true, reason: null }
}

/** The sentence under the table: the server's own formula for the chosen candidate, else how the composite is made in general. */
export function formulaLine(row: Pick<RankingRowApi, 'candidate' | 'composite'> | null): string {
  if (!row) return COMPOSITE_HOW

  return `${row.candidate}: ${row.composite.formula}`
}

/** "Level 3 (1 below 4)", "Level 4 (meets 4)", "Not measured": a candidate's level in one competency against the level the role needs. */
export function levelText(competency: Pick<CompareCompetencyApi, 'level' | 'required_level' | 'gap'>): string {
  if (competency.level === null || competency.level === undefined) return 'Not measured'
  if (competency.required_level === null || competency.required_level === undefined) return `Level ${competency.level}`

  const gap = competency.gap ?? Math.max(0, competency.required_level - competency.level)

  return gap > 0 ? `Level ${competency.level} (${gap} below ${competency.required_level})` : `Level ${competency.level} (meets ${competency.required_level})`
}

/** The interviews of a candidate in counts: "2 interviews". */
export function interviewCountText(interviews: Pick<CompareInterviewsApi, 'count'>): string {
  return `${interviews.count} ${interviews.count === 1 ? 'interview' : 'interviews'}`
}

/** "Strong yes 1, Yes 1, No 1, Strong no 0": the four recommendations as counts only. */
export function recommendationsText(interviews: Pick<CompareInterviewsApi, 'recommendations'>): string {
  const counts = interviews.recommendations

  return `Strong yes ${counts.strong_yes}, Yes ${counts.yes}, No ${counts.no}, Strong no ${counts.strong_no}`
}

// ── the CSV ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A figure for a spreadsheet: at most two decimals, no trailing zero, and EMPTY (never 0) when the server sent none. */
export function csvFigure(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return ''

  return String(Math.round(Number(value) * 100) / 100)
}

/**
 * The columns of the file: Rank, Candidate, Position, the percent of each test, Composite, Complete, Decision. No e-mail, no mobile number, no salary: the ranking does not carry them. Every
 * cell goes through `toCsv`, which makes a value that starts with `=`, `+`, `-` or `@` safe for a spreadsheet; a candidate is written by name only.
 */
export function rankingCsvColumns(tests: ReadonlyArray<RankingTestApi>, position: string): CsvColumn<RankingRowApi>[] {
  return [
    { label: 'Rank', value: (row) => (row.rank === null ? '' : row.rank) },
    { label: 'Candidate', value: (row) => row.candidate },
    { label: 'Position', value: () => position },
    ...tests.map((test): CsvColumn<RankingRowApi> => ({
      label: `${test.name} (percent)`,
      value: (row) => {
        const round = roundFor(row, test)

        // a test that was not decided has no percent to hand on: the figure of a paper still waiting for a mark is partial, and an empty cell says "nothing yet" better than a number would
        return round && round.band !== 'pending' ? csvFigure(round.percent) : ''
      },
    })),
    { label: 'Composite', value: (row) => csvFigure(row.composite.percent) },
    { label: 'Complete', value: (row) => (row.composite.complete ? 'Yes' : 'No') },
    { label: 'Decision', value: (row) => (row.verdict ? decisionLabel(row.verdict.value) : '') },
  ]
}

/** The text of the file for the rows the screen shows. */
export function rankingCsv(data: Pick<AssessmentRankingApi, 'rows' | 'tests' | 'job'>): string {
  return toCsv([...data.rows], rankingCsvColumns(data.tests, data.job.title))
}

/** A piece of a file name: letters and digits, one hyphen between words, lower case, no accents, never empty and never long. */
export function cleanFileWord(text: string, limit = 60): string {
  const plain = text.normalize('NFKD').replace(/[̀-ͯ]/g, '')
  const word = plain.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, limit).replace(/-+$/g, '')

  return word === '' ? 'posting' : word
}

/** `ranking-<posting title>-<date>.csv`, the date as `YYYY-MM-DD` in the person's own day. */
export function rankingFileName(title: string, date: Date): string {
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

  return `ranking-${cleanFileWord(title)}-${day}.csv`
}
