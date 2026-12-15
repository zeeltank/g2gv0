'use client'

import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { CompetencyGap } from '@/services/competency/gap'
import type { MyNextStep } from '@/services/competency/my-rating'
import type { MyTestResult } from '@/services/competency/ai-assessment'
import type { MyCertificationItem } from '@/services/competency/my-certifications'
import type { EmployeeDevelopmentPlan } from '@/services/competency/employee-profiles'
import {
  assessmentIsEmpty,
  assessmentUp,
  certificatesAreEmpty,
  certificatesUp,
  heroFor,
  levelLegend,
  nextStepView,
  planUp,
  plansAreEmpty,
  requirementRow,
  type Load,
  type RowStatus,
} from '@/lib/competency/my-capability-view'

/**
 * MY CAPABILITY, AS THE OWNER CHOSE IT (DA3, 5 Dec 2026; decision DA1 = mock-up 1, "where I stand").
 *
 * Top to bottom: how many of the role's requirements are met, the ONE next step, every requirement with a level bar, and - beside them - what is coming up and what the five levels mean.
 * Props-only, like cm-role-needs-view and cm-reconciliation-view, so it is rendered in a test with employee 63's real shape and with the cases the data does not have today. The screen
 * (cm-my-capability-screen.tsx) fetches and passes everything in; the panels that stay on the page (required learning, self-rating, assessment, history) are mounted by the screen below this.
 *
 * What it promises, and the tests pin:
 *   - "N of M requirements met" counts only requirements whose state is `met`; a requirement nobody has rated is never a gap and never met, and has no bar and no number;
 *   - the next step is the server's choice (MyCapabilityController, `next_step`) and a course BUTTON exists only for a course already assigned to the person - never a dead button;
 *   - the three "coming up" parts are separate loads: one failing says so for itself and leaves the other two, and the whole page, alone;
 *   - every level is shown with how much of the competency it speaks for ("100% assessed"), as this page has always done;
 *   - it does not say a level rests on the person's own ratings: the payload cannot say that until the engine step (FO1b) lands, and a sentence the data cannot back is not written.
 */
export interface MyCapabilityViewProps {
  /** The gap as the server sent it. null or no rows = the role has no requirements. */
  gap: CompetencyGap | null
  roleName: string | null
  /** The server's choice of next step. ready + null = nothing to point at (the card is not drawn). */
  nextStep: Load<MyNextStep | null>
  comingUp: {
    assessment: Load<MyTestResult>
    certificates: Load<{ items: MyCertificationItem[]; windowDays: number }>
    plan: Load<EmployeeDevelopmentPlan[]>
  }
  /** The organisation's five level words (QF18), or the defaults. */
  levelNames: Record<number, string>
  /** Takes the person to this competency in the self-rating panel. */
  onUpdateSelfRating: (competencyId: number, competencyName: string) => void
  onOpenCourse: (courseId: number) => void
  onGoToAssessment: () => void
  /** For the plan's "past its due date"; defaults to now. A test passes a fixed day. */
  now?: Date
}

const SEGMENT: Record<RowStatus, string> = {
  met: 'bg-success',
  below: 'bg-warning',
  'not-rated': 'bg-muted ring-1 ring-inset ring-border',
  other: 'bg-muted-foreground/40',
}

/**
 * The chip is a solid fill with the DARK foreground token, as the design system documents for success and warning (white on them is 2.3 : 1). Badge's default variant turns blue on hover, so the
 * hover state is pinned to the same fill: a status chip is not a button.
 */
const CHIP: Record<RowStatus, { variant: 'default' | 'muted' | 'outline'; className: string }> = {
  met: { variant: 'default', className: 'border-transparent bg-success text-success-foreground hover:bg-success' },
  below: { variant: 'default', className: 'border-transparent bg-warning text-warning-foreground hover:bg-warning' },
  'not-rated': { variant: 'muted', className: 'hover:bg-muted' },
  other: { variant: 'outline', className: 'text-muted-foreground hover:bg-transparent' },
}

function UpSection<T>({ testId, title, noun, load, children }: { testId: string; title: string; noun: string; load: Load<T>; children: (data: T) => ReactNode }) {
  return (
    <div className="flex flex-col gap-1" data-testid={testId}>
      <h3 className="text-sm font-medium text-foreground">{title}</h3>
      {load.status === 'loading' ? (
        <Skeleton className="h-4 w-4/5" data-testid={`${testId}-loading`} />
      ) : load.status === 'error' ? (
        <p className="text-sm text-muted-foreground" data-testid={`${testId}-error`}>
          {`Your ${noun} could not be loaded just now. This is a loading problem, not a statement that there is none.`}
        </p>
      ) : (
        children(load.data)
      )}
    </div>
  )
}

const Lines = ({ lines }: { lines: string[] }) => (
  <>
    {lines.map((line, i) => (
      <p key={`${i}-${line}`} className="text-sm text-muted-foreground">
        {line}
      </p>
    ))}
  </>
)

export function CmMyCapabilityView({ gap, roleName, nextStep, comingUp, levelNames, onUpdateSelfRating, onOpenCourse, onGoToAssessment, now }: MyCapabilityViewProps) {
  const rows = gap?.competencies ?? []
  const hero = heroFor(rows)
  const items = gap?.mandatory_below_required ?? []
  const today = now ?? new Date()

  // P2: with no requirements, a Coming up part that LOADED and has nothing to say is not drawn; with requirements the page is exactly as it was
  const noRequirements = rows.length === 0
  const hideAssessment = noRequirements && comingUp.assessment.status === 'ready' && assessmentIsEmpty(comingUp.assessment.data)
  const hideCertificates = noRequirements && comingUp.certificates.status === 'ready' && certificatesAreEmpty(comingUp.certificates.data.items, comingUp.certificates.data.windowDays)
  const hidePlan = noRequirements && comingUp.plan.status === 'ready' && plansAreEmpty(comingUp.plan.data)
  const showComingUp = !(hideAssessment && hideCertificates && hidePlan)

  return (
    <div className="flex flex-col gap-6" data-testid="my-capability-view">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">My Capability</h1>
        {roleName && (
          <span className="rounded-full bg-muted px-3 py-1.5 text-sm text-foreground" data-testid="mc-role">
            Your role: <span className="font-semibold">{roleName}</span>
          </span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {rows.length === 0 ? (
            <Card className="p-6 text-center" data-testid="mc-no-requirements">
              <p className="text-sm font-semibold text-foreground">No requirements defined yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Your job role does not have competency requirements set up. This is not a gap in your record — there is nothing to compare against yet.
              </p>
            </Card>
          ) : (
            <>
              <Card className="flex flex-col gap-3 p-6" data-testid="mc-hero">
                <span className="text-xs font-medium text-muted-foreground">Where I stand against my role</span>
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <span className="text-5xl font-semibold leading-none tabular-nums text-foreground" data-testid="mc-hero-headline">
                    {hero.headline}
                  </span>
                  <span className="text-base text-muted-foreground" data-testid="mc-hero-caption">
                    {hero.caption}
                  </span>
                </div>
                <div role="img" aria-label={hero.summary} className="flex gap-1.5" data-testid="mc-hero-segments">
                  {hero.segments.map((segment) => (
                    <div
                      key={segment.competencyId}
                      title={`${segment.name}: ${segment.chip}`}
                      data-testid="mc-segment"
                      data-status={segment.status}
                      className={cn('h-2.5 min-w-1 flex-1 rounded-full', SEGMENT[segment.status])}
                    />
                  ))}
                </div>
                {hero.note && (
                  <p className="text-sm text-muted-foreground" data-testid="mc-hero-note">
                    {hero.note}
                  </p>
                )}
              </Card>

              {nextStep.status === 'loading' && (
                <Card className="flex flex-col gap-2 p-5" data-testid="mc-next-step-loading">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-5 w-64 max-w-full" />
                  <Skeleton className="h-4 w-full" />
                </Card>
              )}
              {nextStep.status === 'error' && (
                <Card className="p-4" data-testid="mc-next-step-error">
                  <p className="text-sm text-muted-foreground">Your next step could not be loaded just now. The requirements below are not affected.</p>
                </Card>
              )}
              {nextStep.status === 'ready' && nextStep.data && (
                <NextStepCard step={nextStep.data} onUpdateSelfRating={onUpdateSelfRating} onOpenCourse={onOpenCourse} />
              )}

              <Card className="flex flex-col gap-3 p-6" data-testid="mc-requirements">
                <h2 className="text-base font-semibold text-foreground">My requirements</h2>
                <ul className="flex flex-col divide-y divide-border">
                  {rows.map((row) => {
                    const r = requirementRow(row)
                    return (
                      <li
                        key={r.competencyId}
                        data-testid="mc-row"
                        data-status={r.status}
                        data-competency-id={r.competencyId}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_6.5rem]"
                      >
                        <span className="order-1 min-w-0 text-sm font-medium text-foreground">
                          {r.name}
                          {r.isMandatory && (
                            <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">Required</span>
                          )}
                        </span>
                        <Badge
                          variant={CHIP[r.status].variant}
                          className={cn('order-2 justify-self-end font-semibold sm:order-3 sm:justify-self-start', CHIP[r.status].className)}
                          data-testid="mc-chip"
                        >
                          {r.chip}
                        </Badge>
                        <div className="order-3 col-span-2 flex min-w-0 flex-col gap-1 sm:order-2 sm:col-span-1">
                          {r.barPercent !== null && (
                            <div className="relative">
                              <Progress
                                value={r.barPercent}
                                variant={r.status === 'below' ? 'warning' : r.status === 'met' ? 'success' : 'default'}
                                className={cn('h-2', r.status === 'other' && '[&>div]:bg-muted-foreground/60')}
                                role="progressbar"
                                aria-valuemin={0}
                                aria-valuemax={5}
                                aria-valuenow={r.level ?? undefined}
                                aria-label={`${r.name}: level ${r.levelLabel} of 5`}
                                data-testid="mc-bar"
                              />
                              {r.needPercent !== null && (
                                <span
                                  aria-hidden="true"
                                  data-testid="mc-need-mark"
                                  className="absolute -top-0.5 h-3 w-0.5 -translate-x-1/2 rounded-full bg-foreground/60"
                                  style={{ left: `${r.needPercent}%` }}
                                />
                              )}
                            </div>
                          )}
                          <span className="text-xs text-muted-foreground" data-testid="mc-detail">
                            {r.coverageText ? `${r.detail} · ${r.coverageText}` : r.detail}
                          </span>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </Card>

              {/* THE SECOND NUMBER. An average can sit above the bar while an item inside it does not, so these are listed rather than folded in. */}
              {items.length > 0 && (
                <Card className="border-warning/40 bg-warning/5 p-4" data-testid="mc-items-below">
                  <p className="text-sm font-semibold text-foreground">Specific items below the required level</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">These sit inside a required competency, so they matter even where the overall level looks met.</p>
                  <ul className="mt-2 space-y-1">
                    {items.map((m) => (
                      <li key={m.kasba_item_id} className="text-xs text-foreground">
                        <span className="font-semibold">{m.competency_name}</span>
                        {' — '}
                        <span className="capitalize">{m.kasba_type}</span>
                        {m.item_label ? ` “${m.item_label}”` : ''}
                        {': '}
                        <span className="tabular-nums">{m.rating}</span> of {m.required}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {showComingUp && (
            <Card className="flex flex-col gap-4 p-5" data-testid="mc-coming-up">
              <h2 className="text-base font-semibold text-foreground">Coming up</h2>

              {!hideAssessment && (
                <UpSection testId="mc-up-assessment" title="Assessment" noun="assessment" load={comingUp.assessment}>
                  {(result) => {
                    const up = assessmentUp(result)
                    return (
                      <>
                        <Lines lines={up.lines} />
                        {up.action === 'go-to-assessment' && (
                          <Button variant="link" size="sm" className="h-auto w-fit p-0 text-xs" onClick={onGoToAssessment} data-testid="mc-go-to-assessment">
                            Go to the assessment
                          </Button>
                        )}
                      </>
                    )
                  }}
                </UpSection>
              )}

              {!hideCertificates && (
                <UpSection testId="mc-up-certificates" title="Certificates" noun="certificates" load={comingUp.certificates}>
                  {({ items: certificates, windowDays }) => {
                    const up = certificatesUp(certificates, windowDays)
                    return (
                      <>
                        <Lines lines={up.lines} />
                        {up.more > 0 && <p className="text-sm text-muted-foreground">{`and ${up.more} more.`}</p>}
                      </>
                    )
                  }}
                </UpSection>
              )}

              {!hidePlan && (
                <UpSection testId="mc-up-plan" title="My development plan" noun="development plan" load={comingUp.plan}>
                  {(plans) => <Lines lines={planUp(plans, today).lines} />}
                </UpSection>
              )}
            </Card>
          )}

          <Card className="flex flex-col gap-2 p-5" data-testid="mc-levels">
            <h2 className="text-base font-semibold text-foreground">What the levels mean</h2>
            <ol className="flex flex-col gap-1.5">
              {levelLegend(levelNames).map((l) => (
                <li key={l.level} className="text-sm text-foreground" data-testid="mc-level">
                  <span className="tabular-nums">{l.level}</span>
                  {' · '}
                  {l.name}
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  )
}

function NextStepCard({
  step,
  onUpdateSelfRating,
  onOpenCourse,
}: {
  step: MyNextStep
  onUpdateSelfRating: (competencyId: number, competencyName: string) => void
  onOpenCourse: (courseId: number) => void
}) {
  const view = nextStepView(step)
  return (
    <Card className="flex flex-wrap items-center gap-4 border-primary/30 bg-primary/10 p-5" data-testid="mc-next-step">
      <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
        <span className="text-xs font-semibold text-foreground">Your next step</span>
        <h2 className="text-base font-semibold text-foreground" data-testid="mc-next-step-title">
          {view.title}
        </h2>
        <p className="text-sm text-foreground/80" data-testid="mc-next-step-text">
          {view.lines.join(' ')}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="lg" onClick={() => onUpdateSelfRating(view.competencyId, view.competencyName)} data-testid="mc-update-self-rating">
          Update my self-rating
        </Button>
        {view.course && (
          <Button size="lg" variant="outline" onClick={() => onOpenCourse(view.course!.courseId)} data-testid="mc-open-course">
            Open course
          </Button>
        )}
      </div>
    </Card>
  )
}
