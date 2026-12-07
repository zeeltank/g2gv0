'use client'

import { Search, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { StatusBadge } from '@/components/ui/status-badge'
import { emptyCourseRegisterText, registerCourseRow } from '@/lib/competency/course-certificate-register'
import type { CertificationPagination, RegisterCourseCertificate } from '@/services/competency/certifications'

/**
 * THE REGISTER'S SECOND TAB - "Course certificates" (PL4d, 7 Dec 2026; owner decision DEC7 = A), as a props-only view so it is tested without a server.
 *
 * The certificates the Learning area issued when people finished a course, for the organisation's people, READ-ONLY: a person, a course, the certificate number, when it was issued,
 * "Does not expire" (or its end date), its status and its public verification code. They are not credentials HR verifies, so they carry no Verify / Reject and are not in the
 * credential figures. There is no download button: the Learning area's download answers only an administrator or HR for another person's certificate, which is narrower than the people
 * who may open this register, so the verification code is shown instead.
 *
 * Wording of one certificate comes from lib/competency/course-certificates.ts (QF15) through lib/competency/course-certificate-register.ts.
 */
export interface CourseCertificateRegisterViewProps {
  loading: boolean
  error: string | null
  items: RegisterCourseCertificate[]
  pagination: CertificationPagination | null
  /** The search the list is showing. */
  search: string
  /** False on an installation without the Learning tables. */
  available: boolean
  onSearch: (search: string) => void
  onPage: (page: number) => void
  onRetry: () => void
}

export function CourseCertificateRegisterView({ loading, error, items, pagination, search, available, onSearch, onPage, onRetry }: CourseCertificateRegisterViewProps) {
  const [draft, setDraft] = useState(search)
  const rows = items.map(registerCourseRow)
  const empty = emptyCourseRegisterText(search, available)
  const lastPage = pagination?.last_page ?? 1
  const page = pagination?.page ?? 1

  return (
    <section className="space-y-4" data-testid="course-register">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Course certificates</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Issued by Learning when someone finishes a course. They are not professional credentials, so HR does not verify them.
        </p>
      </div>

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          onSearch(draft.trim())
        }}
      >
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            aria-label="Search course certificates"
            placeholder="Search by person, course or certificate number..."
            className="h-10 pl-8 bg-background border-border"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </div>
        <Button type="submit" variant="outline">
          Search
        </Button>
        {search ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setDraft('')
              onSearch('')
            }}
          >
            Clear search
          </Button>
        ) : null}
      </form>

      {error ? (
        <ErrorState title="Could not load course certificates" description={error} retry={onRetry} />
      ) : loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((key) => <Skeleton key={key} className="h-28 w-full" />)}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<ShieldCheck className="w-10 h-10" />} title={empty.title} description={empty.description} />
      ) : (
        <div className="space-y-4">
          {rows.map((row) => (
            <Card key={row.id} className="shadow-sm" data-testid="course-register-row">
              <CardContent className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-foreground break-words">{row.title}</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {row.person}
                      {row.employeeNo ? ` · ${row.employeeNo}` : ''} · {row.issuedText}
                    </p>
                  </div>
                  <StatusBadge variant={row.tone} label={row.statusLabel} />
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
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-muted-foreground">Verification code</dt>
                    <dd className="text-foreground break-words mt-0.5 tabular-nums">{row.verificationCode ?? '--'}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {!error && !loading && pagination && pagination.total > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground" data-testid="course-register-pager">
          <span>
            Page {page} of {lastPage} · {pagination.total} {pagination.total === 1 ? 'certificate' : 'certificates'}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= lastPage} onClick={() => onPage(page + 1)} aria-label="Next page">
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  )
}
