'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, XCircle, type LucideIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { compositeText, interviewCountText, levelText, rankText, recommendationsText, roundFor, testCellText, verdictText } from '@/lib/talent/assessment-ranking'
import { isAccessDenied, recruitmentService } from '@/services/talent/recruitment'
import type { AssessmentComparisonApi, RankingRoundApi } from '@/types/recruitment'
import { bandLabel, bandOf, bandTone, percentText, type BandTone } from './candidate-report-format'

/**
 * COMPARE CANDIDATES (Recruitment > Candidate assessments > Ranking > Compare): two to five candidates of ONE posting side by side, candidates across and the things to compare down: the
 * composite and the rank, each test, each competency (the level reached against the level the role needs), the decision, and the interviews as COUNTS.
 *
 * It asks the server itself when it opens and fails on its own: loading, the server's own sentence with Try again, and the table. Every figure is the server's (nothing is worked out here),
 * a figure the server did not send is a word ("Not measured", "Not sent yet", "No result yet") and never 0, and a band is always WORDS with an icon beside them, never a colour alone.
 * Nothing in it is ever shown to an interviewer: the server does not send it to one.
 */

const TH = 'normal-case tracking-normal font-medium'

const TONES: Record<BandTone, { Icon: LucideIcon; border: string; icon: string }> = {
  good: { Icon: CheckCircle2, border: 'border-success/40', icon: 'text-success' },
  caution: { Icon: AlertTriangle, border: 'border-warning/40', icon: 'text-warning' },
  low: { Icon: XCircle, border: 'border-destructive/40', icon: 'text-destructive' },
  none: { Icon: Clock, border: 'border-border', icon: 'text-muted-foreground' },
}

/** The band as a small mark: the WORD, with an icon of the status beside it (never the colour alone). */
export function BandMark({ band }: { band: string }) {
  const tone = TONES[bandTone(band)]

  return (
    <span data-band={bandOf(band)} className={cn('inline-flex min-h-6 items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-xs font-medium text-foreground', tone.border)}>
      <tone.Icon className={cn('size-3.5 shrink-0', tone.icon)} aria-hidden="true" />
      {bandLabel(band)}
    </span>
  )
}

/** One test of one candidate: the percent, with the band mark of a decided test, or where the test stands. */
export function TestCell({ round }: { round: RankingRoundApi | undefined }) {
  const decided = round !== undefined && round.band !== 'pending' && round.percent !== null

  return (
    <div className="flex flex-col items-start gap-1">
      <span className={cn('text-sm tabular-nums', decided ? 'font-medium text-foreground' : 'text-muted-foreground')}>{testCellText(round)}</span>
      {decided && <BandMark band={round.band} />}
    </div>
  )
}

export interface AssessmentCompareDialogProps {
  /** The applications to compare, in the order the screen holds them; `null` keeps the dialog closed. */
  ids: number[] | null
  onClose: () => void
  /** Hands focus back to the button that opened it (`hooks/use-return-focus`). */
  onCloseAutoFocus?: (event: Event) => void
}

interface Answer {
  key: string
  data: AssessmentComparisonApi | null
  error: string | null
  /** The server refused (403): said once, with no Try again, which would only repeat it. */
  denied: boolean
}

export function AssessmentCompareDialog({ ids, onClose, onCloseAutoFocus }: AssessmentCompareDialogProps) {
  const [answer, setAnswer] = useState<Answer>({ key: '', data: null, error: null, denied: false })
  const [attempt, setAttempt] = useState(0)

  /* What was asked for, with the attempt: an answer for another request is not this one's answer (so there is no loading flag to set). */
  const key = ids === null ? '' : `${ids.join(',')}#${attempt}`
  const loading = ids !== null && answer.key !== key
  const data = ids !== null && answer.key === key ? answer.data : null
  const error = ids !== null && answer.key === key ? answer.error : null
  const denied = ids !== null && answer.key === key && answer.denied

  useEffect(() => {
    if (ids === null) return
    let active = true

    recruitmentService
      .compareAssessmentCandidates(ids)
      .then((result) => {
        if (active) setAnswer({ key, data: result, error: null, denied: false })
      })
      .catch((cause: unknown) => {
        if (active) setAnswer({ key, data: null, error: cause instanceof Error ? cause.message : 'The candidates could not be compared.', denied: isAccessDenied(cause) })
      })

    return () => {
      active = false
    }
    // a new request is a new key; the ids are what the key is made of
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const candidates = data?.candidates ?? []
  const competencies = candidates[0]?.competencies ?? []

  return (
    <Dialog open={ids !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="max-h-[85vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Compare candidates</DialogTitle>
          <DialogDescription>
            {data ? `${data.job.title}: ${candidates.length} candidates side by side, best rank first. Interviewers never see these figures.` : 'Candidates of one posting side by side.'}
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <div role="status" aria-label="Loading the comparison" className="flex flex-col gap-3">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-1/2" />
          </div>
        )}

        {error && (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-md border border-destructive/40 bg-card px-3 py-2 text-sm text-foreground">
            <p>{error}</p>
            {!denied && <Button variant="outline" size="sm" onClick={() => setAttempt((count) => count + 1)}>Try again</Button>}
          </div>
        )}

        {data && (
          <div className="overflow-x-auto">
            <Table>
              <caption className="sr-only">{`Candidates of ${data.job.title} compared side by side`}</caption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className={TH}><span className="sr-only">What is compared</span></TableHead>
                  {candidates.map((candidate) => (
                    <TableHead key={candidate.application_id} scope="col" className={TH}>
                      <span className="block text-sm font-medium text-foreground">{candidate.candidate}</span>
                      <span className="block text-xs font-normal text-muted-foreground">{candidate.stage}</span>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableHead scope="row" className={TH}>Composite</TableHead>
                  {candidates.map((candidate) => (
                    <TableCell key={candidate.application_id} className="align-top">
                      <span className={cn('block text-sm tabular-nums', candidate.composite.percent === null ? 'text-muted-foreground' : 'font-medium text-foreground')}>{compositeText(candidate.composite)}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">{candidate.composite.formula}</span>
                    </TableCell>
                  ))}
                </TableRow>
                <TableRow>
                  <TableHead scope="row" className={TH}>Rank</TableHead>
                  {candidates.map((candidate) => (
                    <TableCell key={candidate.application_id} className="align-top text-sm tabular-nums">
                      {rankText(candidate)}
                      {candidate.rank !== null && data.ranked > 0 ? <span className="text-muted-foreground">{` of ${data.ranked}`}</span> : null}
                    </TableCell>
                  ))}
                </TableRow>

                {data.tests.map((test) => (
                  <TableRow key={`test-${test.round_no}`}>
                    <TableHead scope="row" className={TH}>
                      <span className="block text-sm font-medium text-foreground">{test.name}</span>
                      <span className="block text-xs font-normal text-muted-foreground">{`Test ${test.round_no}, pass mark ${percentText(test.pass_percent)}`}</span>
                    </TableHead>
                    {candidates.map((candidate) => (
                      <TableCell key={candidate.application_id} className="align-top">
                        <TestCell round={roundFor(candidate, test)} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}

                {competencies.length > 0 && (
                  <TableRow>
                    <TableHead scope="colgroup" colSpan={candidates.length + 1} className={cn(TH, 'bg-muted/40 text-xs text-muted-foreground')}>Competencies: the level reached, against the level the role needs</TableHead>
                  </TableRow>
                )}
                {competencies.map((competency, index) => (
                  <TableRow key={`competency-${competency.competency_id}`}>
                    <TableHead scope="row" className={TH}>
                      <span className="block text-sm font-medium text-foreground">{competency.name}</span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {competency.required_level === null ? 'No level required' : `Needs level ${competency.required_level}`}
                        {competency.mandatory ? ', mandatory' : ''}
                      </span>
                    </TableHead>
                    {candidates.map((candidate) => {
                      const own = candidate.competencies[index]

                      return (
                        <TableCell key={candidate.application_id} className={cn('align-top text-sm', own && own.level !== null ? 'text-foreground' : 'text-muted-foreground')}>
                          {own ? levelText(own) : 'Not measured'}
                        </TableCell>
                      )
                    })}
                  </TableRow>
                ))}

                <TableRow>
                  <TableHead scope="row" className={TH}>Decision</TableHead>
                  {candidates.map((candidate) => (
                    <TableCell key={candidate.application_id} className="align-top text-sm text-foreground">{verdictText(candidate)}</TableCell>
                  ))}
                </TableRow>

                <TableRow>
                  <TableHead scope="colgroup" colSpan={candidates.length + 1} className={cn(TH, 'bg-muted/40 text-xs text-muted-foreground')}>Interviews: counts only, no scorecard text</TableHead>
                </TableRow>
                <TableRow>
                  <TableHead scope="row" className={TH}>Interviews</TableHead>
                  {candidates.map((candidate) => (
                    <TableCell key={candidate.application_id} className="align-top text-sm tabular-nums text-foreground">{interviewCountText(candidate.interviews)}</TableCell>
                  ))}
                </TableRow>
                <TableRow>
                  <TableHead scope="row" className={TH}>Scorecards in</TableHead>
                  {candidates.map((candidate) => (
                    <TableCell key={candidate.application_id} className="align-top text-sm tabular-nums text-foreground">{candidate.interviews.scorecards_in}</TableCell>
                  ))}
                </TableRow>
                <TableRow>
                  <TableHead scope="row" className={TH}>Recommendations</TableHead>
                  {candidates.map((candidate) => (
                    <TableCell key={candidate.application_id} className="align-top text-sm text-foreground">{recommendationsText(candidate.interviews)}</TableCell>
                  ))}
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
