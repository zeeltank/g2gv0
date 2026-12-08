'use client'

import { useCallback, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady, type LaravelContext } from '@/lib/laravel-context'
import { certificateFailure, certificateFilename, type CertificateSubject } from '@/lib/competency/credential-certificate'
import { saveBlob } from '@/components/domain/hrms/hrit/payroll-management/shared/payroll-shell'
import { ApiError } from '@/services/core'

/**
 * DOWNLOAD THE CERTIFICATE OF A VERIFIED CREDENTIAL (PL4c, 7 Dec 2026) - one at a time, for either screen.
 *
 * The same three rules as the payslip and quote PDF downloads: Bearer-header auth through `apiClient.getBlob` (never a token in an address), a refusal shows the server's own sentence instead of
 * a blank tab, and one download in flight at a time. `fetchPdf` is the screen's own service call (HR's register or the person's page), so this hook takes no person: it can only ask for the
 * credential it is handed, and the server decides whether that is allowed.
 *
 * A 404 means the server has no such endpoint (it is older than this step): `unavailable` turns true and the screens hide the button for the rest of the visit.
 */
export interface CertificateFailure {
  /** The credential the message is about. */
  id: number
  message: string
}

export function useCredentialCertificate(fetchPdf: (context: LaravelContext, id: number) => Promise<Blob>) {
  const { user } = useAuth()
  const [busyId, setBusyId] = useState<number | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [failure, setFailure] = useState<CertificateFailure | null>(null)

  const download = useCallback(
    async (item: CertificateSubject) => {
      const context = getLaravelContext(user)
      if (!isLaravelContextReady(context)) {
        setFailure({ id: item.id, message: 'Your session is not ready yet. Reload the page and try again.' })
        return
      }

      setBusyId(item.id)
      setFailure(null)
      try {
        const blob = await fetchPdf(context, item.id)
        saveBlob(certificateFilename(item), blob)
      } catch (caught) {
        const status = caught instanceof ApiError ? caught.status : undefined
        const sentence = caught instanceof Error ? caught.message : ''
        const result = certificateFailure(status, sentence)
        if (result.unavailable) setUnavailable(true)
        setFailure({ id: item.id, message: result.message })
      } finally {
        setBusyId(null)
      }
    },
    [fetchPdf, user],
  )

  const clearFailure = useCallback(() => setFailure(null), [])

  return { download, busyId, unavailable, failure, clearFailure }
}
