'use client'

import { Download, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { StatusBadge } from '@/components/ui/status-badge'
import { courseCertificateRow } from '@/lib/competency/course-certificates'
import type { LearningCertificate } from '@/services/lms/learning'

/**
 * THE COURSE CERTIFICATES SECTION OF "MY CERTIFICATIONS" (QF15, owner point 22), as a props-only view so it is tested without a server.
 *
 * These are the certificates the LMS issues when someone completes a course - a number, a public verification code and a PDF - listed beside the credentials HR records.
 * Wording comes from lib/competency/course-certificates.ts. The download is handed to the container, which opens the LMS's own endpoint (an attachment) in a new tab.
 */
// The badge takes the tone as its `variant`: `status="success"` is not in StatusBadge's lookup table and silently falls back to the plain style (seen in the QF15 picture).
export interface CourseCertificatesViewProps {
  loading: boolean
  error: string | null
  items: LearningCertificate[]
  onRetry: () => void
  onDownload: (certificateId: number) => void
}

export function CourseCertificatesView({ loading, error, items, onRetry, onDownload }: CourseCertificatesViewProps) {
  const rows = items.map(courseCertificateRow)

  return (
    <section className="space-y-4" data-testid="course-certificates">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Course certificates</h2>
        <p className="text-sm text-muted-foreground mt-1">Earned by completing a course. Download the PDF to keep or share it.</p>
      </div>

      {error ? (
        <ErrorState title="Could not load your course certificates" description={error} retry={onRetry} />
      ) : loading ? (
        <div className="space-y-4">
          {[0, 1].map((key) => <Skeleton key={key} className="h-28 w-full" />)}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="w-10 h-10" />}
          title="No course certificates yet"
          description="When you finish every lesson of a course, its certificate appears here with a PDF to download."
        />
      ) : (
        <div className="space-y-4">
          {rows.map((row) => (
            <Card key={row.id} className="shadow-sm" data-testid="course-certificate">
              <CardContent className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-foreground break-words">{row.title}</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">{row.issuedText}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge variant={row.tone} label={row.statusLabel} />
                    <Button variant="outline" size="sm" aria-label={`Download PDF of ${row.title}`} onClick={() => onDownload(row.id)}>
                      <Download className="w-4 h-4 mr-1.5" />
                      Download PDF
                    </Button>
                  </div>
                </div>
                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-3 mt-4 text-sm">
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-muted-foreground">Certificate number</dt>
                    <dd className="text-foreground break-words mt-0.5 tabular-nums">{row.number}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-muted-foreground">Validity</dt>
                    <dd className="text-foreground mt-0.5">{row.expiryText}</dd>
                  </div>
                  {row.verificationCode && (
                    <div className="min-w-0">
                      <dt className="text-xs font-medium text-muted-foreground">Verification code</dt>
                      <dd className="text-foreground break-words mt-0.5 tabular-nums">{row.verificationCode}</dd>
                    </div>
                  )}
                </dl>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </section>
  )
}
