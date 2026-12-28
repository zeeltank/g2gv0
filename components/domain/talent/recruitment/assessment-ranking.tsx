'use client'

import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { CheckCircle2, Download } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Panel } from '@/components/shared/dashboard/panel'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { downloadCsv } from '@/lib/export-csv'
import {
  COMPOSITE_HOW,
  NOT_RANKED_NOTE,
  compareState,
  completeText,
  compositeText,
  formulaLine,
  postingLabels,
  rankText,
  rankingCsvColumns,
  rankingFileName,
  roundFor,
  verdictText,
} from '@/lib/talent/assessment-ranking'
import { isAccessDenied, recruitmentService } from '@/services/talent/recruitment'
import type { AssessmentRankingApi, JobPostingApi, RankingRowApi } from '@/types/recruitment'
import { AssessmentCompareDialog, TestCell } from './assessment-compare-dialog'

/** The header cells in sentence case, not the capitals the shared table head carries. */
const TH = 'normal-case tracking-normal font-medium'

/**
 * RANKING (Recruitment > Candidate assessments > Ranking): the candidates of ONE job posting who sat its tests, in order of ONE composite percent that puts their tests together.
 *
 * HR picks a posting; the table lists every candidate who sat a test with their rank, the composite, each test (the percent and a small band mark), whether they are complete and the decision.
 * HR can tick two to five candidates and press Compare, and can download the table as a CSV file. Nothing here is ever shown to an interviewer: the server does not send it to one.
 *
 * EVERY FIGURE IS THE SERVER'S. The composite, the rank, "complete" and the reason a test is missing are worked out by the server (CandidateComposite, CandidateRanking), once, so this table and
 * the candidate's report cannot disagree. This side chooses words and draws rows. A candidate with a test still to do is listed with a partial composite marked "so far" and no rank; a figure the
 * server did not send is "No result yet", never 0.
 *
 * It fails on its own, in its own card: the list of postings, the ranking and the comparison each have a loading state, the server's own sentence, and Try again (a refusal is said once and has no
 * Try again, since pressing it would only repeat the refusal).
 */

type Phase = 'idle' | 'loading' | 'unavailable' | 'error' | 'ready'

interface Answer {
  key: string
  data: AssessmentRankingApi | null
  error: string | null
  denied: boolean
}

export function AssessmentRanking() {
  const selectId = useId()
  const reasonId = useId()
  const returnFocus = useReturnFocus()

  /* -- the postings to choose from -- */
  const [jobs, setJobs] = useState<JobPostingApi[] | null>(null)
  const [jobsError, setJobsError] = useState<string | null>(null)
  const [jobsDenied, setJobsDenied] = useState(false)
  const [jobsAttempt, setJobsAttempt] = useState(0)

  useEffect(() => {
    let active = true

    recruitmentService
      .getJobs()
      .then((list) => {
        if (active) {
          setJobs(list)
          setJobsError(null)
          setJobsDenied(false)
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setJobs([])
          setJobsError(cause instanceof Error ? cause.message : 'The job postings could not be loaded.')
          setJobsDenied(isAccessDenied(cause))
        }
      })

    return () => {
      active = false
    }
  }, [jobsAttempt])

  /* -- the ranking of the chosen posting -- */
  const [jobId, setJobId] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState<Answer>({ key: '', data: null, error: null, denied: false })
  const key = jobId === '' ? '' : `${jobId}#${attempt}`

  useEffect(() => {
    if (jobId === '') return
    let active = true

    recruitmentService
      .getAssessmentRanking(jobId)
      .then((data) => {
        if (active) setAnswer({ key, data, error: null, denied: false })
      })
      .catch((cause: unknown) => {
        if (active) setAnswer({ key, data: null, error: cause instanceof Error ? cause.message : 'The ranking could not be loaded.', denied: isAccessDenied(cause) })
      })

    return () => {
      active = false
    }
    // a new posting or a new attempt is a new key
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  /* An answer for another request is not this one's answer: so there is no "loading" flag to set, and a posting chosen later never shows the earlier one's rows. */
  const current = jobId !== '' && answer.key === key ? answer : null
  const phase: Phase = jobId === '' ? 'idle' : current === null ? 'loading' : current.error !== null ? 'error' : current.data === null ? 'unavailable' : 'ready'
  const data = current?.data ?? null
  const rows = useMemo(() => data?.rows ?? [], [data])

  /* -- what is ticked and what is explained, each kept with the answer it was chosen on (a new posting starts again with nothing) -- */
  const [tickState, setTickState] = useState<{ key: string; ids: number[] }>({ key: '', ids: [] })
  const [chosenState, setChosenState] = useState<{ key: string; id: number | null }>({ key: '', id: null })
  const [compareIds, setCompareIds] = useState<number[] | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  const ticked = useMemo(() => (tickState.key === key ? tickState.ids : []), [tickState, key])
  const chosen: RankingRowApi | null = chosenState.key === key ? (rows.find((row) => row.application_id === chosenState.id) ?? null) : null
  const compare = compareState(ticked.length)

  const toggle = useCallback(
    (id: number, on: boolean) => {
      setSaved(null)
      setTickState({ key, ids: on ? [...ticked.filter((other) => other !== id), id] : ticked.filter((other) => other !== id) })
    },
    [key, ticked],
  )

  const exportCsv = useCallback(() => {
    if (!data) return
    const name = rankingFileName(data.job.title, new Date())
    downloadCsv(name, data.rows, rankingCsvColumns(data.tests, data.job.title))
    setSaved(`The ranking was saved as ${name}.`)
  }, [data])

  const options = useMemo(() => {
    const labels = postingLabels(jobs ?? [])

    return [...(jobs ?? [])]
      .map((job) => ({ value: String(job.id), label: labels.get(String(job.id)) ?? job.title, title: job.title }))
      .sort((a, b) => a.title.localeCompare(b.title) || a.label.localeCompare(b.label))
      .map(({ value, label }) => ({ value, label }))
  }, [jobs])

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-2xl text-sm text-muted-foreground">
        Choose a job posting to see the candidates who sat its tests, in order of one composite percent. Interviewers never see the composite or the rank.
      </p>

      {jobsError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-card px-3 py-2 text-sm text-foreground">
          <span>{jobsError}</span>
          {/* a refusal is said once: pressing Try again would only repeat it */}
          {!jobsDenied && <Button variant="outline" size="sm" onClick={() => setJobsAttempt((count) => count + 1)}>Try again</Button>}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex w-full max-w-sm flex-col gap-1">
          <label htmlFor={selectId} className="text-xs text-muted-foreground">Job posting</label>
          <Select
            id={selectId}
            aria-label="Job posting"
            value={jobId}
            onChange={(value) => {
              setJobId(value)
              // a posting chosen again later starts again with nothing ticked and nothing explained: the key of an answer is the same one it had the first time
              setTickState({ key: '', ids: [] })
              setChosenState({ key: '', id: null })
              setSaved(null)
            }}
            options={options}
            placeholder={jobs === null ? 'Loading postings…' : options.length === 0 ? 'No job postings yet' : 'Choose a job posting'}
            disabled={jobs === null || options.length === 0}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!compare.enabled}
            aria-describedby={compare.reason !== null && rows.length > 0 ? reasonId : undefined}
            onClick={(event) => {
              returnFocus.remember(event.currentTarget)
              setCompareIds(rows.filter((row) => ticked.includes(row.application_id)).map((row) => row.application_id))
            }}
          >
            Compare
          </Button>
          <Button variant="outline" size="sm" disabled={rows.length === 0} onClick={exportCsv}>
            <Download className="mr-1.5 size-3.5" aria-hidden="true" />
            Export CSV
          </Button>
        </div>
      </div>

      {phase === 'ready' && rows.length > 0 && compare.reason !== null && (
        <p id={reasonId} className="text-xs text-muted-foreground">{compare.reason}</p>
      )}
      {saved && (
        <p role="status" className="text-xs text-muted-foreground">{saved}</p>
      )}

      <Panel
        title="Ranking"
        description={data ? `${data.job.title}: ${data.summary.ranked} ranked of ${data.summary.candidates} ${data.summary.candidates === 1 ? 'candidate' : 'candidates'}` : undefined}
        state={phase === 'ready' ? (rows.length === 0 ? 'empty' : 'ready') : phase === 'loading' ? 'loading' : phase === 'error' ? 'error' : 'empty'}
        emptyText={
          phase === 'idle'
            ? 'Choose a job posting to see its ranking.'
            : phase === 'unavailable'
              ? 'The ranking is not available for this posting.'
              : data && data.tests.length === 0
                ? 'This posting\'s job role has no tests set up yet. Set them up under Exam templates, then send them to candidates.'
                : 'No candidate has sat a test for this posting yet.'
        }
        errorText={current?.error ?? undefined}
        onRetry={current?.denied ? undefined : () => setAttempt((count) => count + 1)}
      >
        {data && rows.length > 0 && (
          <div className="flex flex-col gap-3">
            <div className="overflow-x-auto">
              <Table>
                <caption className="sr-only">{`Candidates of ${data.job.title} ranked by the composite of their tests`}</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col" className={TH}><span className="sr-only">Compare</span></TableHead>
                    <TableHead scope="col" className={TH}>Rank</TableHead>
                    <TableHead scope="col" className={TH}>Candidate</TableHead>
                    <TableHead scope="col" className={TH}>Composite</TableHead>
                    {data.tests.map((test) => (
                      <TableHead key={test.round_no} scope="col" className={TH}>
                        <span className="block">{test.name}</span>
                        <span className="block text-xs font-normal text-muted-foreground">{`Test ${test.round_no}`}</span>
                      </TableHead>
                    ))}
                    <TableHead scope="col" className={TH}>Complete</TableHead>
                    <TableHead scope="col" className={TH}>Decision</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => {
                    const isTicked = ticked.includes(row.application_id)

                    return (
                      <TableRow key={row.application_id} data-state={isTicked ? 'selected' : undefined}>
                        <TableCell className="w-10 align-top">
                          {/* the label is the 24px target: pressing anywhere in it ticks the box */}
                          <label className="inline-flex size-6 cursor-pointer items-center justify-center">
                            <Checkbox
                              size="sm"
                              checked={isTicked}
                              aria-label={`Select ${row.candidate} to compare`}
                              onCheckedChange={(on) => toggle(row.application_id, on)}
                            />
                          </label>
                        </TableCell>
                        <TableCell className="align-top text-sm tabular-nums">
                          {row.rank === null ? (
                            <>
                              <span aria-hidden="true" className="text-muted-foreground">—</span>
                              <span className="sr-only">{rankText(row)}</span>
                            </>
                          ) : (
                            <>
                              <span className="font-medium text-foreground">{row.rank}</span>
                              {row.tied && <span className="ml-1 text-xs text-muted-foreground">tied</span>}
                            </>
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          <span className="block text-sm font-medium text-foreground">{row.candidate}</span>
                          <span className="block text-xs text-muted-foreground">{row.stage}</span>
                        </TableCell>
                        <TableCell className="align-top">
                          <button
                            type="button"
                            aria-pressed={chosen?.application_id === row.application_id}
                            aria-label={`Show how the composite of ${row.candidate} is made: ${compositeText(row.composite)}`}
                            onClick={() => setChosenState({ key, id: chosen?.application_id === row.application_id ? null : row.application_id })}
                            className={
                              'inline-flex min-h-6 items-center rounded-sm px-1 text-sm tabular-nums underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ' +
                              (row.composite.percent === null ? 'text-muted-foreground' : row.composite.complete ? 'font-medium text-foreground' : 'text-muted-foreground')
                            }
                          >
                            {compositeText(row.composite)}
                          </button>
                        </TableCell>
                        {data.tests.map((test) => (
                          <TableCell key={test.round_no} className="align-top">
                            <TestCell round={roundFor(row, test)} />
                          </TableCell>
                        ))}
                        <TableCell className="align-top text-sm">
                          {row.composite.complete ? (
                            <span className="inline-flex items-center gap-1 text-foreground">
                              <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-hidden="true" />
                              {completeText(row.composite)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">{completeText(row.composite)}</span>
                          )}
                        </TableCell>
                        <TableCell className="align-top text-sm text-foreground">{verdictText(row)}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-col gap-1 text-xs text-muted-foreground" aria-live="polite">
              <p>{chosen ? formulaLine(chosen) : COMPOSITE_HOW}</p>
              <p>{NOT_RANKED_NOTE}</p>
              {data.truncated && <p>{`Showing the first ${data.limit} of ${data.total} candidates. The ranks are over all ${data.total}.`}</p>}
            </div>
          </div>
        )}
      </Panel>

      <AssessmentCompareDialog ids={compareIds} onClose={() => setCompareIds(null)} onCloseAutoFocus={returnFocus.onCloseAutoFocus} />
    </div>
  )
}
