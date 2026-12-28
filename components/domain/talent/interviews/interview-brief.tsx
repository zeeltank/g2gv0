'use client'

/**
 * An interview's brief: what a person on the panel reads about the candidate before they meet them (Talent interviewer programme, wave 1, 26 Dec 2026).
 *
 * The candidate is shown the way an INTERVIEWER may see them: the interview's facts, a summary of the candidate, the resume (a short-lived link, opened on request), the CV screening summary,
 * every test as a BAND with the competency gaps and some questions to ask, the shortlist decision and the panel. There is no mark, no salary, no e-mail, no mobile and no note anywhere on
 * it, because the server does not send them and this screen draws only the fields it names.
 *
 * WAVE 2 (the scorecard): the person's OWN scorecard for this interview is at the foot (a draft that saves itself, Submit, a short amend window, "I did not attend"), and under it the OTHER
 * interviewers: a COUNT ("2 of 3 interviewers have submitted") until the person's own scorecard is in, and only then their scorecards, because the server decides that and sends nothing
 * before. The shortlist decision's reason and who decided it appear the same way: after the person's own scorecard.
 *
 * Order, top to bottom: the interview, the candidate, the resume, the screening summary, the tests, the shortlist decision, the panel, your scorecard, the other interviewers.
 * Every part is its own answer: a part the server sent nothing for says so in a sentence, and a brief that cannot be loaded says that and offers a way back.
 */

import * as React from 'react'
import { ArrowLeft } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { describeMyTalentFailure, myInterviewsService } from '@/services/talent/me'
import type { BriefRound, InterviewFacts, InterviewResumeLink, InterviewTransport, InterviewerPack, MyInterviewBrief, OthersBlock } from '@/types/my-interviews'
import type { CandidateAssessmentCompetencyApi } from '@/types/recruitment'
import { MyEmpty, MyError, MyFacts, MyLoading, MySection, formatDay } from '../my-talent-shared'
import { AssessmentCompetencyBars } from '../recruitment/assessment-competency-bars'
import {
  BAND_WORDS,
  STATUS_VARIANT,
  bandVariant,
  decisionWords,
  durationWords,
  interviewWords,
  isWebAddress,
  modeWords,
  roundStateSentence,
  testWords,
  whenWords,
} from './interview-format'
import { InterviewScorecardForm } from './interview-scorecard-form'
import { openBlankTab, sendTabTo } from './open-resume'
import { levelWords, othersCountWords, recommendationWords } from './scorecard-format'
import { useMyInterviewBrief } from './use-my-interviews'

/** The sentence where the scorecard would be on a server that cannot keep scorecards yet (an older one): the brief is still read-only and complete. */
export const SCORECARD_UNAVAILABLE_LINE = 'Your scorecard is not available on this server yet.'

/* ------------------------------------------------------------------ *
 * Parts
 * ------------------------------------------------------------------ */

function Chips({ items, label }: { items: string[]; label: string }) {
  if (items.length === 0) return null
  return (
    <ul aria-label={label} className="flex flex-wrap gap-1.5">
      {items.map((item, index) => (
        <li key={`${item}-${index}`} className="rounded-full border border-border px-2.5 py-0.5 text-xs text-foreground">
          {item}
        </li>
      ))}
    </ul>
  )
}

function InterviewSection({ facts }: { facts: InterviewFacts }) {
  const mode = modeWords(facts.mode)
  const link = facts.meeting_link && isWebAddress(facts.meeting_link) ? facts.meeting_link : null
  const duration = durationWords(facts.duration_minutes)

  const items: Array<{ term: string; value: React.ReactNode }> = [
    { term: 'When', value: whenWords(facts.date, facts.time) },
    { term: 'How long', value: duration ?? 'Not set' },
  ]
  if (facts.location) items.push({ term: 'Where', value: facts.location })
  if (mode) items.push({ term: 'How', value: mode })
  if (link) {
    items.push({
      term: 'Meeting link',
      value: (
        <a href={link} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {link}
        </a>
      ),
    })
  }
  if (!facts.location && !mode && !link) items.push({ term: 'Where', value: 'Not set' })
  items.push({ term: 'Which interview', value: interviewWords(facts.interview_no) })

  return (
    <MySection title="The interview">
      {facts.status_key === 'cancelled' ? (
        <p role="status" className="mb-3 rounded-lg border border-border bg-card px-4 py-2 text-sm text-foreground">
          This interview was cancelled. It is kept here so you can still read about the candidate.
        </p>
      ) : null}
      <MyFacts facts={items} />
      {facts.instructions ? (
        <div className="mt-4">
          <p className="text-xs text-muted-foreground">Instructions for the panel</p>
          <p className="mt-0.5 whitespace-pre-line text-sm text-foreground">{facts.instructions}</p>
        </div>
      ) : null}
    </MySection>
  )
}

function CandidateSection({ pack }: { pack: InterviewerPack }) {
  const { application } = pack
  const { profile } = application
  const applied = formatDay(application.applied_on)

  const facts: Array<{ term: string; value: React.ReactNode }> = [{ term: 'Role', value: application.job_title ?? 'Not named' }]
  if (application.department) facts.push({ term: 'Department', value: application.department })
  if (applied) facts.push({ term: 'Applied on', value: applied })
  if (application.stage) facts.push({ term: 'Stage', value: application.stage })
  if (profile.experience) facts.push({ term: 'Experience', value: profile.experience })
  if (profile.education) facts.push({ term: 'Education', value: profile.education })
  if (profile.current_location) facts.push({ term: 'Location', value: profile.current_location })
  if (profile.employment_type) facts.push({ term: 'Employment type', value: profile.employment_type })

  return (
    <MySection title="The candidate">
      <MyFacts facts={facts} />
      {profile.skills.length > 0 ? (
        <div className="mt-4 space-y-1.5">
          <p className="text-xs text-muted-foreground">Skills</p>
          <Chips items={profile.skills} label="Skills" />
        </div>
      ) : null}
      {profile.certifications.length > 0 ? (
        <div className="mt-4 space-y-1.5">
          <p className="text-xs text-muted-foreground">Certifications</p>
          <Chips items={profile.certifications} label="Certifications" />
        </div>
      ) : null}
    </MySection>
  )
}

/**
 * The resume. The button asks the server for a short-lived address when it is pressed, and sends a tab opened by the press to it. The address is not kept anywhere but, when the browser
 * refused the new tab, in a link the person can press. A resume that cannot be opened says so in a sentence, with no address in it.
 */
function ResumeSection({ loadLink }: { loadLink: () => Promise<InterviewResumeLink> }) {
  const [phase, setPhase] = React.useState<'idle' | 'opening' | 'failed' | 'blocked'>('idle')
  const [message, setMessage] = React.useState('')
  const [address, setAddress] = React.useState('')

  const open = async () => {
    const tab = openBlankTab()
    setPhase('opening')
    setMessage('')
    setAddress('')

    try {
      const link = await loadLink()

      if (sendTabTo(tab, link.url)) {
        setPhase('idle')
        return
      }

      setAddress(link.url)
      setPhase('blocked')
    } catch (error) {
      tab?.close()
      setMessage(describeMyTalentFailure(error, 'The resume could not be opened. Ask HR for it.').message)
      setPhase('failed')
    }
  }

  return (
    <MySection title="Resume" description="Opens in a new tab. The link works for a few minutes, so open it again if you need it later.">
      <Button variant="outline" size="sm" onClick={open} disabled={phase === 'opening'}>
        {phase === 'opening' ? 'Opening the resume' : 'Open resume'}
      </Button>
      <div aria-live="polite" className="empty:hidden">
        {phase === 'failed' ? (
          <p role="alert" className="mt-3 rounded-lg border border-border bg-card px-4 py-2 text-sm text-foreground">
            {message}
          </p>
        ) : null}
        {phase === 'blocked' ? (
          <p className="mt-3 text-sm text-foreground">
            Your browser did not open a new tab.{' '}
            <a href={address} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Open the resume
            </a>
          </p>
        ) : null}
      </div>
    </MySection>
  )
}

function ScreeningSection({ pack }: { pack: InterviewerPack }) {
  const { strengths, gaps } = pack.screening.summary
  const none = strengths.length === 0 && gaps.length === 0

  return (
    <MySection title="Screening summary" description="Written from the resume. Use it as a starting point, not as a verdict.">
      <p className="mb-3 text-xs text-muted-foreground">AI estimate</p>
      {none ? (
        <MyEmpty title="There is no screening summary for this candidate yet." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <h3 className="text-sm font-medium text-foreground">Strengths</h3>
            {strengths.length > 0 ? (
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-foreground">
                {strengths.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-sm text-muted-foreground">None listed.</p>
            )}
          </div>
          <div>
            <h3 className="text-sm font-medium text-foreground">Gaps</h3>
            {gaps.length > 0 ? (
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-foreground">
                {gaps.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-sm text-muted-foreground">None listed.</p>
            )}
          </div>
        </div>
      )}
    </MySection>
  )
}

/** The competencies of a test as the shared bars draw them, without a mark and without the fit figure. */
function competenciesOf(round: BriefRound): CandidateAssessmentCompetencyApi[] {
  return round.competencies.map((competency) => ({
    competency_id: competency.competency_id,
    name: competency.name,
    required_level: competency.required_level,
    level: competency.level,
    score_percent: null,
    measured_items: 0,
    is_mandatory: competency.mandatory,
  }))
}

function RoundCard({ round, position, total }: { round: BriefRound; position: number; total: number }) {
  const state = roundStateSentence(round)
  const competencies = competenciesOf(round)
  const probes = round.probes

  return (
    <li className="rounded-lg border border-border p-4" data-testid="brief-round">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{testWords(round, position, total)}</p>
          <h3 className="text-sm font-medium text-foreground">{round.name}</h3>
        </div>
        <StatusBadge variant={bandVariant(round.band)}>{BAND_WORDS[round.band]}</StatusBadge>
      </div>

      {state ? <p className="mt-2 text-sm text-muted-foreground">{state}</p> : null}

      {competencies.length > 0 ? (
        <div className="mt-4">
          <AssessmentCompetencyBars competencies={competencies} fitPercent={null} awaiting={0} detail="band" hideFit />
        </div>
      ) : round.state === 'graded' || round.state === 'submitted' ? (
        <p className="mt-3 text-sm text-muted-foreground">This test does not measure single competencies, so there is no breakdown.</p>
      ) : null}

      {probes.length > 0 ? (
        <section aria-label="Questions you could ask" className="mt-4 space-y-2">
          <h4 className="text-sm font-medium text-foreground">Questions you could ask</h4>
          <p className="text-xs text-muted-foreground">Topics to explore where the candidate is short of what the role needs.</p>
          <ul className="space-y-3">
            {probes.map((probe) => (
              <li key={probe.competency}>
                <p className="text-sm text-foreground">{probe.competency}</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  {probe.topics.map((topic, index) => (
                    <li key={`${topic}-${index}`}>{topic}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </li>
  )
}

function TestsSection({ pack }: { pack: InterviewerPack }) {
  const { rounds, rounds_total: total } = pack.assessment

  return (
    <MySection title="Tests" description="How the candidate did, in one word, and where they fall short of what the role needs.">
      {rounds.length === 0 ? (
        <MyEmpty
          title={total > 0 ? 'The candidate has not sat a test yet.' : 'There is no test for this role.'}
          hint={total > 0 ? 'When they do, how they did appears here.' : undefined}
        />
      ) : (
        <ul className="space-y-3">
          {rounds.map((round, position) => (
            <RoundCard key={`${round.round_no}-${position}`} round={round} position={position} total={total} />
          ))}
        </ul>
      )}
    </MySection>
  )
}

function DecisionSection({ pack }: { pack: InterviewerPack }) {
  // a server that has no shortlist decision yet sends none: the screen draws nothing for it
  if (!pack.verdict) return null

  const { reason, decided_by: decidedBy, decided_on: decidedOn } = pack.verdict
  const when = formatDay(decidedOn)

  return (
    <MySection title="Shortlist decision">
      <p className="text-sm text-foreground">{decisionWords(pack.verdict)}</p>
      {/* the server sends these only once the person's own scorecard is in */}
      {decidedBy || when ? <p className="mt-1 text-sm text-muted-foreground">{[decidedBy ? `Decided by ${decidedBy}` : null, when ? `on ${when}` : null].filter(Boolean).join(' ')}</p> : null}
      {reason ? <p className="mt-2 whitespace-pre-line text-sm text-foreground">Reason: {reason}</p> : null}
    </MySection>
  )
}

function PanelSection({ facts }: { facts: InterviewFacts }) {
  return (
    <MySection title="The panel">
      {facts.panel.length === 0 ? (
        <MyEmpty title="No panel members are listed for this interview." />
      ) : (
        <ul className="space-y-1 text-sm text-foreground">
          {facts.panel.map((member, index) => (
            <li key={`${member.name}-${index}`}>
              {member.name}
              {member.is_me ? <span className="text-muted-foreground"> (you)</span> : null}
            </li>
          ))}
        </ul>
      )}
    </MySection>
  )
}

/** The person's own scorecard. A server that cannot keep scorecards sends none: the sentence says so and the brief stays complete. */
function ScorecardSection({ brief, transport, onSubmitted }: { brief: MyInterviewBrief; transport: InterviewTransport; onSubmitted: () => void }) {
  const card = brief.my_scorecard

  if (card === null) {
    return (
      <MySection title="Your scorecard">
        <p className="text-sm text-muted-foreground">{SCORECARD_UNAVAILABLE_LINE}</p>
      </MySection>
    )
  }

  return (
    <MySection title="Your scorecard" description="Rate what you saw in this interview. It saves as you type; nobody else sees it until you submit it.">
      <InterviewScorecardForm scorecard={card} transport={transport} onSubmitted={onSubmitted} />
    </MySection>
  )
}

/** The other interviewers: a count, and only after the person's own scorecard is in, their scorecards (names and words, no marks and no addresses). */
function OthersSection({ others, guest = false }: { others: OthersBlock | null; guest?: boolean }) {
  if (others === null) return null

  return (
    <MySection title="The other interviewers" description={guest ? 'Guest interviewers are told how many scorecards are in, not what they say.' : 'You see what the others wrote once you have submitted your own.'}>
      <p className="text-sm text-foreground" data-testid="others-count">{othersCountWords(others.submitted, others.total)}</p>
      {others.visible ? (
        others.scorecards.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No other scorecard has been submitted yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {others.scorecards.map((card, position) => (
              <li key={`${card.name}-${position}`} className="space-y-2 rounded-lg border border-border p-4 text-sm text-foreground" data-testid="other-scorecard">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-medium">{card.name}</h3>
                  <span className="text-muted-foreground">
                    {recommendationWords(card.recommendation, card.recommendation_label)}
                    {card.edited ? ', edited' : ''}
                  </span>
                </div>
                {card.criteria.length > 0 ? (
                  <ul className="space-y-0.5 text-muted-foreground">
                    {card.criteria.map((criterion) => (
                      <li key={criterion.key}>
                        {criterion.name}: {criterion.level === null ? 'Not assessed' : `${criterion.level}. ${criterion.level_word ?? levelWords(criterion.level, [])}`}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {card.comments ? <p className="whitespace-pre-line">{card.comments}</p> : null}
                {card.strengths ? <p className="whitespace-pre-line">Strengths: {card.strengths}</p> : null}
                {card.concerns ? <p className="whitespace-pre-line">Concerns: {card.concerns}</p> : null}
              </li>
            ))}
          </ul>
        )
      ) : guest ? null : (
        <p className="mt-2 text-sm text-muted-foreground">Their names and words are not shown until you submit your scorecard.</p>
      )}
    </MySection>
  )
}

/* ------------------------------------------------------------------ *
 * The brief
 * ------------------------------------------------------------------ */

function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2 mb-3 gap-1.5">
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to my interviews
    </Button>
  )
}

/** How a brief talks to a server: the resume's signed address and the scorecard's transport. The employee door and the outside guest's door each have their own; the sections know neither. */
export interface BriefDoor {
  loadResumeLink: () => Promise<InterviewResumeLink>
  transport: InterviewTransport
  /** An outside guest: the other interviewers' scorecards are never offered and the sentence about them says so. */
  guest?: boolean
}

/** The header and every section of a brief, for either door. */
function BriefSections({ brief, door, onReload }: { brief: MyInterviewBrief; door: BriefDoor; onReload: () => void }) {
  const { interview, candidate_pack: pack } = brief
  const subtitle = [pack.application.job_title, interviewWords(interview.interview_no)].filter(Boolean).join(', ')
  const card = brief.my_scorecard

  return (
    <>
      <header className="mb-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">{pack.application.name}</h1>
          <StatusBadge variant={STATUS_VARIANT[interview.status_key]}>{interview.status}</StatusBadge>
          {card?.overdue ? <StatusBadge variant="warning">Scorecard overdue</StatusBadge> : card?.feedback_due ? <StatusBadge variant="primary">Scorecard due</StatusBadge> : null}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </header>

      <InterviewSection facts={interview} />
      <CandidateSection pack={pack} />
      {pack.resume.has_file ? <ResumeSection loadLink={door.loadResumeLink} /> : null}
      <ScreeningSection pack={pack} />
      <TestsSection pack={pack} />
      <DecisionSection pack={pack} />
      <PanelSection facts={interview} />
      <ScorecardSection brief={brief} transport={door.transport} onSubmitted={onReload} />
      <OthersSection others={brief.others} guest={door.guest} />
    </>
  )
}

function BriefBody({ brief, interviewId, onBack, onReload }: { brief: MyInterviewBrief; interviewId: number; onBack: () => void; onReload: () => void }) {
  const door = React.useMemo<BriefDoor>(() => ({ loadResumeLink: () => myInterviewsService.resumeLink(interviewId), transport: myInterviewsService.transport(interviewId) }), [interviewId])

  return (
    <div className="w-full max-w-3xl pb-12">
      <BackButton onBack={onBack} />
      <BriefSections brief={brief} door={door} onReload={onReload} />
    </div>
  )
}

/**
 * The brief of ONE interview for an OUTSIDE GUEST (the public page /interview, slice S5, wave 3): the same sections an employee reads, through the guest's own door. There is no way back to a list
 * (a guest has no list), the other interviewers' scorecards are never offered, and nothing here knows an interview number: the server decided which interview this is.
 */
export function GuestInterviewBrief({ brief, door, onReload }: { brief: MyInterviewBrief; door: BriefDoor; onReload: () => void }) {
  return (
    <div className="w-full max-w-3xl pb-12">
      <BriefSections brief={brief} door={{ ...door, guest: true }} onReload={onReload} />
    </div>
  )
}

/** The brief of one interview. Mount it with `key={interviewId}`. */
export function InterviewBrief({ interviewId, onBack }: { interviewId: number; onBack: () => void }) {
  const brief = useMyInterviewBrief(interviewId)
  const { data, loading, failure, retry } = brief

  if (loading) {
    return (
      <div className="w-full max-w-3xl pb-12">
        <BackButton onBack={onBack} />
        <MyLoading label="Loading the interview" rows={6} />
      </div>
    )
  }

  if (failure && data === undefined) {
    return (
      <div className="w-full max-w-3xl pb-12">
        <BackButton onBack={onBack} />
        {failure.kind === 'missing' ? (
          <MyEmpty title="This interview was not found." hint="It may have been removed, or it is not one of yours." />
        ) : (
          <MyError failure={failure} what="this interview" onRetry={retry} />
        )}
      </div>
    )
  }

  if (!data) return null

  return <BriefBody brief={data} interviewId={interviewId} onBack={onBack} onReload={retry} />
}
