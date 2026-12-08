'use client'

import { useAuth } from '@/hooks/use-auth'
import { useMyCourseCertificates } from '@/hooks/use-my-course-certificates'
import { getLaravelContext } from '@/lib/laravel-context'
import { lmsCertificateService } from '@/services/lms/learning'
import { CourseCertificatesView } from './course-certificates-view'

/**
 * The container for the course-certificates section (QF15): loads the caller's own certificates and opens the LMS's PDF endpoint in a new tab.
 *
 * The context is built at the moment of the click, so the token in the download URL is the current one. The URL carries that token in its query string (a download
 * navigation sends no Authorization header; the existing LMS screens do the same), so it is never rendered or logged.
 */
export function MyCourseCertificates() {
  const { user } = useAuth()
  const { loading, error, items, reload } = useMyCourseCertificates()

  return (
    <CourseCertificatesView
      loading={loading}
      error={error}
      items={items}
      onRetry={reload}
      onDownload={(id) => {
        window.open(lmsCertificateService.downloadUrl(getLaravelContext(user), id), '_blank', 'noopener')
      }}
    />
  )
}
