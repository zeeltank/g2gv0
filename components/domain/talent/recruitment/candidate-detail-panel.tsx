'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  X,
  Mail,
  Phone,
  CalendarDays,
  Star,
  Download,
  FileText,
  ArrowRight,
  Clock,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  Maximize2,
  Eye,
  MapPin,
  Briefcase,
  GraduationCap,
  User,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { Candidate, CandidateStage } from './recruitment-data'
import { canProgressCandidate, PIPELINE_STAGES } from './recruitment-data'
import { recruitmentService } from '@/services/talent'
import type { FeedbackApi, InterviewApi, TalentOfferApi } from '@/types/recruitment'
import { formatAmount, formatDay, interviewBadgeVariant, interviewWhen, isCancellableInterview, isCancelledInterview } from './recruitment-format'
import { useCandidateScreeningResult } from '@/hooks/use-recruitment'
import { ResumeReviewBlock } from './resume-review-block'
import { CandidateAssessmentBlock } from './candidate-assessment-block'
import { CandidateTags } from './bulk-tag-chips'
import { useApplicationResume } from './open-application-resume'

interface CandidateDetailPanelProps {
  candidate: Candidate | null
  onClose: () => void
  onViewProfile?: () => void
  onSaved?: () => void
  onSchedule?: (candidate: Candidate) => void
  /** Opens the offer drawer for THIS candidate, so the form pre-fills. */
  onCreateOffer?: (candidate: Candidate) => void
  /** Every interview of the organisation; this panel lists the ones for its own candidate. */
  interviewRecords?: InterviewApi[]
  /**
   * Given only to the people who may cancel an interview (the same ones who may schedule one). With it, a scheduled interview gets a "Cancel interview" button and a cancelled one shows
   * the reason it was cancelled; without it the panel offers neither. The screen owns the dialog and what happens after it, so the panel hands the choice up with the button that was
   * pressed (the dialog gives focus back to it).
   */
  onCancelInterview?: (record: InterviewApi, opener?: Element | null) => void
  /**
   * The stage was changed in the panel. The screen owns what that means (Offer and
   * Hired are not places a card can be put, and a refused move has to be shown), so
   * the panel hands the choice up instead of writing the status itself.
   */
  onMoveStage?: (candidate: Candidate, stage: CandidateStage) => Promise<void> | void
  /** Opens the drawer on this tab. The Candidates row action "Report" opens it on 'assessments' (the Screening tab), where the hiring rounds and the shortlist decision are. */
  initialTab?: 'timeline' | 'interviews' | 'assessments' | 'offer' | 'notes'
}

const stageOptions = PIPELINE_STAGES.map((s) => ({ label: s.label, value: s.id }))

const stageVariantMap: Record<CandidateStage, string> = {
  Applied: 'default',
  Screened: 'processing',
  Assessment: 'pending',
  Interview: 'processing',
  Offer: 'active',
  Hired: 'active',
  Rejected: 'error',
}

const timelineIconMap: Record<string, React.ElementType> = {
  stage_change: ArrowRight,
  interview: CalendarDays,
  assessment: CheckCircle2,
  note: MessageSquare,
  email: Mail,
}

export function CandidateDetailPanel({ candidate, onClose, onViewProfile, onSaved, onSchedule, onCreateOffer, interviewRecords = [], onCancelInterview, onMoveStage, initialTab }: CandidateDetailPanelProps) {
  const [activeTab, setActiveTab] = useState<'timeline' | 'interviews' | 'assessments' | 'offer' | 'notes'>(() =>
    initialTab ?? (candidate?.stage === 'Screened' ? 'assessments' : 'timeline'),
  )
  const [feedback, setFeedback] = useState<FeedbackApi | null>(null)
  const [offer, setOffer] = useState<TalentOfferApi | null>(null)
  const [loadingDetails, setLoadingDetails] = useState(false)
  const [moveError, setMoveError] = useState<string | null>(null)
  /** Widens the drawer. Drives the dead Maximize button in the header. */
  const [expanded, setExpanded] = useState(false)
  const profileQuery = useCandidateScreeningResult(candidate?.id ?? null)
  const application = profileQuery.data?.application ?? null
  const screening = profileQuery.data?.screening ?? null
  /** The resume buttons (slice S8B): they ask the server for a signed address first and fall back to the stored one. */
  const resume = useApplicationResume()

  useEffect(() => {
    if (!candidate) return
    queueMicrotask(() => {
      setLoadingDetails(true)
      void Promise.allSettled([
        recruitmentService.getCandidateFeedback(candidate.id),
        recruitmentService.getOffers(),
      ]).then(([feedbackResult, offersResult]) => {
        if (feedbackResult.status === 'fulfilled') setFeedback(feedbackResult.value.data ?? null)
        if (offersResult.status === 'fulfilled') setOffer(offersResult.value.find((item) => String(item.application_id) === candidate.id) ?? null)
      }).finally(() => setLoadingDetails(false))
    })
  }, [candidate])

  const timeline = useMemo(() => {
    if (!candidate) return []
    const events = [
      { id: 'applied', type: 'stage_change', title: 'Application received', description: candidate.jobOpening, timestamp: candidate.appliedOn },
    ]
    if (screening) events.push({ id: 'screening', type: 'assessment', title: 'Screening completed', description: `Competency match: ${screening.competency_match ?? '—'}`, timestamp: candidate.lastUpdated })
    if (feedback) events.push({ id: 'feedback', type: 'note', title: 'Interview feedback submitted', description: feedback.recommendation ?? 'Feedback recorded', timestamp: feedback.updated_at ?? feedback.created_at ?? candidate.lastUpdated })
    if (offer) events.push({ id: 'offer', type: 'email', title: 'Offer created', description: offer.status, timestamp: offer.created_at ?? candidate.lastUpdated })
    return events
  }, [candidate, feedback, offer, screening])

  if (!candidate) return null

  const tabs = [
    { id: 'timeline' as const, label: 'Timeline' },
    { id: 'interviews' as const, label: 'Interviews' },
    { id: 'assessments' as const, label: 'Screening' },
    { id: 'offer' as const, label: 'Offer' },
    { id: 'notes' as const, label: 'Notes' },
  ]

  const myInterviews = interviewRecords.filter((record) => String(record.applicant_id) === candidate.id)
  // Notice period is not held anywhere in the data (it was an em dash on every candidate), so it is not drawn.
  const detailRows = [
    { label: 'Current Stage', value: candidate.stage, isStage: true },
    { label: 'Recruiter', value: candidate.recruiter },
    { label: 'Tags', value: '', isTags: true },
    { label: 'Source', value: candidate.source },
    { label: 'Location', value: application?.current_location ?? candidate.location },
    { label: 'Experience', value: application?.experience ?? candidate.experience },
    { label: 'Qualification', value: application?.qualification ?? application?.education ?? '—' },
    { label: 'Expected CTC', value: candidate.expectedCtc === '—' ? '—' : formatAmount(candidate.expectedCtc) },
    { label: 'Resume', value: application?.resume_path ?? candidate.resume, isResume: true },
  ]
  const screeningMetrics = [
    { label: 'Skills Match', value: screening?.scoringPipeline?.detailed_matches?.skills_match, color: 'bg-primary' },
    { label: 'Experience', value: screening?.scoringPipeline?.detailed_matches?.experience_match, color: 'bg-success' },
    { label: 'Education', value: screening?.scoringPipeline?.detailed_matches?.education_match, color: 'bg-warning' },
  ]
  const candidateSkills = (application?.skills ?? '').split(/[,;|\n]/).map((skill) => skill.trim()).filter(Boolean)
  const resumeUrl = application?.resume_path ?? candidate.resume

  // slice S8B: the three resume buttons ask the server for a signed address first (open-application-resume.ts); `resumeUrl` is the stored one they fall back to
  const resumeTarget = { applicationId: candidate.id, storedAddress: resumeUrl }
  const downloadResume = () => {
    if (!resumeUrl) return
    void resume.download(resumeTarget, `${candidate.name.replace(/\s+/g, '-')}-resume`, 'buttons')
  }

  return (
    <Sheet open={true} onOpenChange={(open) => !open && onClose()}>
        <SheetContent side="right" className="w-full sm:max-w-md p-0 flex flex-col gap-0 border-l border-border/80 h-full overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between p-5 pb-4 border-b border-border/40">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-foreground">{candidate.name}</h3>
            </div>
            <p className="text-sm text-muted-foreground font-medium">{candidate.role}</p>
            <p className="text-xs text-muted-foreground">Applied on {candidate.appliedOn}</p>
          </div>
          {/* SheetContent has its own close button, but we can keep Maximize if we want. For now just removing the custom close button */}
          <div className="flex items-center gap-1 mr-6">
            {/* WAS A DEAD MAXIMIZE BUTTON. It now does what its icon promises -
                widens the drawer, which is genuinely useful on the Screening tab
                where the résumé review and assessment answers are cramped. */}
            <Button
              size="icon"
              variant="ghost"
              className="p-1.5 text-muted-foreground"
              title={expanded ? 'Shrink panel' : 'Expand panel'}
              aria-pressed={expanded}
              onClick={() => setExpanded((prev) => !prev)}
            >
              <Maximize2 className="size-4" />
            </Button>
            {/* `loadingDetails` was set true and false around the feedback and
                offer fetches and then read nowhere, so the tabs below showed
                empty sections while data was still in flight - indistinguishable
                from a candidate with no history. */}
            {loadingDetails && (
              <span className="text-[10px] text-muted-foreground">Loading…</span>
            )}
          </div>
        </div>

      {/* Quick Actions */}
      <div className="flex items-center justify-around px-5 py-3 border-b border-border/40">
        {[
          { icon: Mail, label: 'Email', href: `mailto:${candidate.email}` },
          { icon: Phone, label: 'Call', href: `tel:${candidate.phone}` },
          { icon: CalendarDays, label: 'Schedule' },
        ].filter((action) => action.label !== 'Schedule' || canProgressCandidate(candidate)).map((action) => (
          <a
            key={action.label}
            href={action.href}
            onClick={(event) => {
              if (action.label !== 'Schedule') return
              event.preventDefault()
              onSchedule?.(candidate)
            }}
            className="flex flex-col items-center gap-1 text-muted-foreground hover:text-primary transition-colors cursor-pointer group"
          >
            <div className="p-2 rounded-lg group-hover:bg-primary/5 transition-colors">
              <action.icon className="size-4" />
            </div>
            <span className="text-[10px] font-semibold">{action.label}</span>
          </a>
        ))}
      </div>

      {/* Details */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-5 space-y-3">
          {detailRows.map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-4">
              <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">{row.label}</span>
              {'isStage' in row && row.isStage ? (
                <div className="flex flex-col items-end gap-1">
                  <Select
                    value={candidate.stage}
                    aria-label="Current stage"
                    onChange={(stage) => {
                      setMoveError(null)
                      if (onMoveStage) {
                        void onMoveStage(candidate, stage as CandidateStage)
                        return
                      }
                      // Standalone use: the move is saved here, and a refusal is shown rather than swallowed.
                      void recruitmentService.moveCandidate(candidate.id, stage)
                        .then(() => onSaved?.())
                        .catch((cause: unknown) => setMoveError(cause instanceof Error ? cause.message : 'The stage could not be changed.'))
                    }}
                    options={candidate.stage === 'Rejected' ? [...stageOptions, { label: 'Rejected', value: 'Rejected' }] : stageOptions}
                    size="sm"
                    className="w-32"
                  />
                  {moveError && <span role="alert" className="max-w-[180px] text-right text-[11px] text-destructive">{moveError}</span>}
                </div>
              ) : 'isTags' in row && row.isTags ? (
                <CandidateTags tags={candidate.tags} max={6} className="max-w-[220px] justify-end" />
              ) : 'isResume' in row && row.isResume ? (
                <div className="flex items-center gap-2">
                  {/* The file name, not the storage path it lives under. */}
                  <span className="text-sm text-primary font-medium truncate max-w-[160px]">{row.value ? String(row.value).split('?')[0].split('/').pop() : '—'}</span>
                  {row.value ? (
                    <button type="button" aria-label="Open resume" disabled={resume.busy} onClick={() => void resume.open(resumeTarget, 'details')} className="text-muted-foreground hover:text-primary transition-colors disabled:opacity-50">
                      <Download className="size-3.5" />
                    </button>
                  ) : null}
                </div>
              ) : (
                <span className="text-sm text-foreground font-medium text-right truncate max-w-[180px]">{row.value as string}</span>
              )}
            </div>
          ))}
          {resume.messageAt('details') && <p role="alert" className="text-right text-xs text-foreground">{resume.messageAt('details')}</p>}
        </div>

        {/* Tabs */}
        <div className="border-t border-border/40">
          <div className="flex gap-0 px-5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'px-3 py-2.5 text-xs font-semibold transition-colors border-b-2 whitespace-nowrap',
                  activeTab === tab.id
                    ? 'text-primary border-primary'
                    : 'text-muted-foreground border-transparent hover:text-foreground'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab Content */}
        <div className="p-5">
          {activeTab === 'timeline' && (
            <div className="relative">
              <div className="absolute left-[11px] top-2 bottom-2 w-px bg-border/60" />
              <div className="flex flex-col gap-5">
                {timeline.map((event) => {
                  const EventIcon = timelineIconMap[event.type] || Clock
                  return (
                    <div key={event.id} className="flex gap-3 relative">
                      <div className={cn(
                        'size-6 rounded-full flex items-center justify-center shrink-0 z-10 border',
                        event.type === 'stage_change' ? 'bg-primary/10 border-primary/30 text-primary' :
                        event.type === 'assessment' ? 'bg-success/10 border-success/30 text-success' :
                        'bg-muted border-border/60 text-muted-foreground'
                      )}>
                        <EventIcon className="size-3" />
                      </div>
                      <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                        <span className="text-sm font-medium text-foreground">{event.title}</span>
                        <span className="text-xs text-muted-foreground">{event.description}</span>
                      </div>
                      <span className="text-[10px] font-medium text-muted-foreground whitespace-nowrap shrink-0 pt-0.5">{event.timestamp}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          {activeTab === 'interviews' && (
            myInterviews.length ? (
              <ul className="flex flex-col gap-3">
                {myInterviews.map((record) => (
                  <li key={String(record.id)} className="flex items-start justify-between gap-3 rounded-lg border border-border/60 p-3">
                    <div className="min-w-0">
                      <p className={cn('text-sm font-medium text-foreground', isCancelledInterview(record.status) && 'text-muted-foreground')}>{record.round_no ? `Round ${record.round_no}` : 'Interview'} · {formatDay(record.interview_date)}{record.time ? `, ${record.time}` : ''}</p>
                      <p className="truncate text-xs text-muted-foreground">{record.location?.trim() || 'No location entered'}</p>
                      {/* Why it was called off, for the people who may call one off. */}
                      {onCancelInterview && isCancelledInterview(record.status) && record.cancel_reason?.trim() && (
                        <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted-foreground">Reason: {record.cancel_reason.trim()}</p>
                      )}
                      {onCancelInterview && isCancellableInterview(record.status) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="mt-2"
                          aria-label={`Cancel interview: ${interviewWhen(record)}`}
                          onClick={(event) => onCancelInterview(record, event.currentTarget)}
                        >
                          Cancel interview
                        </Button>
                      )}
                    </div>
                    {/* Cancelled is neutral grey, not red: nothing went wrong, the interview was called off. It keeps its row. */}
                    <StatusBadge variant={interviewBadgeVariant(record.status)} size="sm">{isCancelledInterview(record.status) ? 'Cancelled' : record.status || 'Scheduled'}</StatusBadge>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
                <CalendarDays className="size-8 text-muted-foreground/40" />
                <p className="text-sm font-medium text-muted-foreground">No interviews scheduled yet</p>
                {onSchedule && canProgressCandidate(candidate) && (
                  <Button size="sm" onClick={() => onSchedule(candidate)}>Schedule interview</Button>
                )}
              </div>
            )
          )}
          {activeTab === 'assessments' && (
            <div className="py-2">
              {profileQuery.isPending ? (
                <div className="w-full space-y-3">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-24 w-full" />
                </div>
              ) : screening ? (
                <div className="space-y-4 text-left text-sm">
                  <div className="flex items-start gap-3">
                    <div className="size-10 shrink-0 overflow-hidden rounded-full bg-primary/10 text-primary flex items-center justify-center">
                      {(application?.candidate_photo ?? application?.photo) ? (
                         
                        <img src={application?.candidate_photo ?? application?.photo ?? ''} alt={candidate.name} className="size-full object-cover" />
                      ) : <User className="size-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-foreground">{candidate.name}</span>
                        <span className="font-black text-primary">{screening.competency_match ?? 0}%</span>
                      </div>
                      <p className="text-xs text-muted-foreground">Applied for {candidate.jobOpening}</p>
                      <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
                        <span className="flex items-center gap-1"><MapPin className="size-3" />{application?.current_location ?? candidate.location}</span>
                        <span className="flex items-center gap-1"><Briefcase className="size-3" />{application?.experience ?? candidate.experience}</span>
                        <span className="flex items-center gap-1"><GraduationCap className="size-3" />{application?.qualification ?? application?.education ?? '—'}</span>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {screeningMetrics.map((metric) => {
                      const numericValue = typeof metric.value === 'number' ? metric.value : Number(metric.value)
                      const percentage = Number.isFinite(numericValue) ? Math.min(100, Math.max(0, numericValue)) : 0
                      return <div key={metric.label} className="text-center">
                        <div className="font-bold">{metric.value ?? '—'}{typeof metric.value === 'number' ? '%' : ''}</div>
                        <div className="my-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', metric.color)} style={{ width: `${percentage}%` }} /></div>
                        <div className="text-[10px] text-muted-foreground">{metric.label}</div>
                      </div>
                    })}
                  </div>
                  <div className="flex flex-wrap gap-x-6 gap-y-2">
                    <div><strong>{screening.predicted_success ?? '—'}</strong><p className="text-xs text-muted-foreground">Model estimate · review required</p></div>
                    <div><strong>{screening.cultural_fit ?? '—'}</strong><p className="text-xs text-muted-foreground">Cultural-fit model output</p></div>
                    <div><strong>{screening.ranking_score ?? screening.scoringPipeline?.competency_scoring?.rankingScore ?? '—'}/100</strong><p className="text-xs text-muted-foreground">Ranking Score</p></div>
                  </div>
                  <p className="text-xs text-muted-foreground">Screening uses the recorded application fields and configured provider. It supports review; it does not decide whether to hire.</p>
                  {!!screening.skill_gaps?.length && <div><p className="mb-2 font-semibold">Skill Gaps</p><div className="flex flex-wrap gap-1.5">{screening.skill_gaps.map((gap, index) => <span key={`${gap}-${index}`} className="rounded-full border border-destructive/40 bg-card px-2 py-1 text-[10px] font-semibold text-foreground">{gap}</span>)}</div></div>}
                  {!!screening.strengths?.length && <div><p className="mb-2 font-semibold">Key Strengths</p><div className="flex flex-wrap gap-1.5">{screening.strengths.map((strength, index) => <span key={`${strength}-${index}`} className="rounded-full bg-primary px-2 py-1 text-[10px] font-semibold text-primary-foreground">{strength}</span>)}</div></div>}
                  {!!candidateSkills.length && <div><p className="mb-2 font-semibold">Candidate Key Skills</p><div className="flex flex-wrap gap-1.5">{candidateSkills.map((skill, index) => <span key={`${skill}-${index}`} className="rounded-full bg-muted px-2 py-1 text-[10px] font-semibold">{skill}</span>)}</div></div>}
                  {/* The assessment is the third input to the same decision as
                      the CV match above and the resume review below it, so it
                      lives here rather than in a tab of its own. */}
                  <CandidateAssessmentBlock applicationId={candidate.id} candidateStage={candidate.stage} onStageChanged={onSaved} />
                  <div className="flex flex-wrap justify-end gap-2 border-t border-border/40 pt-3">
                    {application?.profile_url && <Button size="sm" variant="outline" onClick={() => window.open(application.profile_url!, '_blank', 'noopener,noreferrer')}><Eye className="mr-1.5 size-3.5" />View Profile</Button>}
                    <Button size="sm" variant="outline" disabled={!resumeUrl || resume.busy} onClick={() => resumeUrl && void resume.open(resumeTarget, 'buttons')}><Eye className="mr-1.5 size-3.5" />View Resume</Button>
                    <Button size="sm" variant="outline" disabled={!resumeUrl || resume.busy} onClick={downloadResume}><Download className="mr-1.5 size-3.5" />Download Resume</Button>
                  </div>
                  {resume.messageAt('buttons') && <p role="alert" className="text-right text-xs text-foreground">{resume.messageAt('buttons')}</p>}
                </div>
              ) : (
                /* The hiring rounds and the shortlist decision do not wait for the AI's reading of the CV: a candidate with no screening result still has tests and a decision. */
                <div className="space-y-4">
                  <p className="py-8 text-center text-sm text-muted-foreground font-medium">{profileQuery.error instanceof Error ? profileQuery.error.message : 'No screening result found'}</p>
                  <CandidateAssessmentBlock applicationId={candidate.id} candidateStage={candidate.stage} onStageChanged={onSaved} />
                </div>
              )}

              {/* The recruiter's own review, below the AI analysis. Rendered
                  outside the `screening` branch on purpose: a person can review
                  a CV whether or not the model ever produced a verdict. */}
              {!profileQuery.isPending && <ResumeReviewBlock applicationId={application?.id ? Number(application.id) : null} />}
            </div>
          )}
          {activeTab === 'offer' && (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <FileText className="size-8 text-muted-foreground/40 mb-2" />
              {offer ? (
                <div className="space-y-1 text-sm">
                  <p className="font-semibold">{offer.position}</p>
                  <p>{formatAmount(offer.salary)}</p>
                  <StatusBadge variant="processing">{offer.status}</StatusBadge>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <p className="text-sm font-medium text-muted-foreground">No offer found</p>
                  {/* This tab used to be a dead end - it reported the absence of an
                      offer and gave no way to make one, so HR left the drawer,
                      opened a global menu and re-selected the same candidate. */}
                  {onCreateOffer && (
                    <Button size="sm" onClick={() => onCreateOffer(candidate)}>
                      Create offer for {candidate.name.split(' ')[0]}
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
          {activeTab === 'notes' && (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <MessageSquare className="size-8 text-muted-foreground/40 mb-2" />
              <p className="text-sm text-muted-foreground font-medium">{feedback?.additional_comments ?? feedback?.notes ?? 'No feedback notes found'}</p>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-border/40">
        <Button className="w-full bg-background text-foreground border border-input shadow-sm hover:bg-muted font-bold py-5" onClick={onViewProfile}>
          View Full Profile
        </Button>
      </div>
      </SheetContent>
    </Sheet>
  )
}
