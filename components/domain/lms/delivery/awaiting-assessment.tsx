'use client'

/**
 * What a learner sees after finishing the lessons of a course that has no valid assessment yet (Track EV-B, 7 Dec 2026): a badge in the course header, a banner
 * where "Course complete" used to be, and no Claim button (the server would refuse it). Their progress is kept; they are told once, in their notices, when
 * the assessment is ready. The words and the "should the button show?" rule live in lib/lms/awaiting-assessment.ts.
 */

import { Award, Clock, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { AWAITING_BADGE_TEXT, awaitingSentence, canOfferCertificate, type AwaitingFields } from '@/lib/lms/awaiting-assessment'

export function AwaitingAssessmentBadge() {
  return (
    <StatusBadge variant="pending" icon={<Clock className="size-3" aria-hidden="true" />} className="whitespace-nowrap">
      {AWAITING_BADGE_TEXT}
    </StatusBadge>
  )
}

export function AwaitingAssessmentBanner({ detail }: { detail: AwaitingFields | null | undefined }) {
  return (
    <div role="status" className="flex w-full min-w-0 items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4">
      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning/20">
        <Clock className="size-4 text-warning" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-bold text-foreground">{AWAITING_BADGE_TEXT}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{awaitingSentence(detail)}</p>
      </div>
    </div>
  )
}

/**
 * The header's certificate button: "Download certificate" when one is held, "Claim certificate" when it can be claimed, and NOTHING while the learner is awaiting an
 * assessment. One component so the rule is tested where the button is drawn.
 */
export function CertificateAction({
  hasCertificate,
  courseComplete,
  certificateAvailable,
  awaiting,
  busy,
  onClick,
}: {
  hasCertificate: boolean
  courseComplete: boolean
  certificateAvailable: boolean
  awaiting: boolean
  busy: boolean
  onClick: () => void
}) {
  if (!canOfferCertificate({ hasCertificate, courseComplete, certificateAvailable, awaiting })) return null

  return (
    <Button
      size="sm"
      variant="outline"
      className="gap-2 border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
      disabled={busy}
      onClick={onClick}
    >
      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Award className="size-3.5 text-emerald-600" />}
      {hasCertificate ? 'Download certificate' : 'Claim certificate'}
    </Button>
  )
}
