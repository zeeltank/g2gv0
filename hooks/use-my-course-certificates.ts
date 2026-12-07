'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { lmsCertificateService, type LearningCertificate } from '@/services/lms/learning'

/**
 * THE EMPLOYEE'S OWN COURSE CERTIFICATES (QF15) - the LMS's `GET /lms/learning/certificates` with its default `scope: 'mine'`.
 *
 * Takes no arguments, like `useMyCertifications`: the list is the caller's own because the server filters on the token's user, and this hook has no parameter that could be
 * pointed at a colleague. Read-only: reissuing is HR's action in the LMS, not here.
 */
interface UseMyCourseCertificatesState {
  loading: boolean
  error: string | null
  items: LearningCertificate[]
  reload: () => void
}

export function useMyCourseCertificates(): UseMyCourseCertificatesState {
  const { user } = useAuth()
  const resolveContext = useCallback(() => getLaravelContext(user), [user])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<LearningCertificate[]>([])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await lmsCertificateService.list(resolveContext(), { scope: 'mine' })
      setItems(response.data ?? [])
    } catch (loadError) {
      setError(loadError instanceof Error && loadError.message ? loadError.message : 'Could not load your course certificates.')
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [resolveContext])

  useEffect(() => {
    // Deferred out of the effect body (setLoading(true) runs synchronously inside load()); same pattern as use-my-certifications.ts.
    queueMicrotask(() => {
      void load()
    })
  }, [load])

  return { loading, error, items, reload: () => void load() }
}
