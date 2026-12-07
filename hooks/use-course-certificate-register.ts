'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { certificationService } from '@/services/competency/certifications'
import type { CertificationPagination, RegisterCourseCertificate } from '@/services/competency/certifications'

/**
 * THE REGISTER'S "COURSE CERTIFICATES" TAB (PL4d, 7 Dec 2026): the Learning area's certificates for the organisation's people, one page at a time.
 *
 * The server scopes the list to the caller's organisation and answers only the people who read other people's records (`subject:record_readers`); this hook has no person to name. It
 * loads only while `enabled` (the tab is open), so the credential register does not fetch a list nobody is looking at. An older server that has no such endpoint ends in an error
 * the tab shows, not in a blank page.
 */
export interface CourseCertificateRegisterState {
  loading: boolean
  error: string | null
  items: RegisterCourseCertificate[]
  pagination: CertificationPagination | null
  /** False on an installation without the Learning tables; true when the server did not say. */
  available: boolean
  search: string
  setSearch: (search: string) => void
  setPage: (page: number) => void
  reload: () => void
}

const PER_PAGE = 15

export function useCourseCertificateRegister(enabled: boolean): CourseCertificateRegisterState {
  const { user } = useAuth()
  const resolveContext = useCallback(() => getLaravelContext(user), [user])

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<RegisterCourseCertificate[]>([])
  const [pagination, setPagination] = useState<CertificationPagination | null>(null)
  const [available, setAvailable] = useState(true)
  const [search, setSearchState] = useState('')
  const [page, setPageState] = useState(1)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await certificationService.courseCertificates(resolveContext(), { search: search || undefined, page, per_page: PER_PAGE })
      setItems(response.data ?? [])
      setPagination(response.pagination ?? null)
      setAvailable(response.meta?.available ?? true)
    } catch (loadError) {
      setError(loadError instanceof Error && loadError.message ? loadError.message : 'Could not load the course certificates.')
      setItems([])
      setPagination(null)
    } finally {
      setLoading(false)
    }
  }, [resolveContext, search, page])

  useEffect(() => {
    if (!enabled) return
    // Deferred out of the effect body: setLoading(true) runs synchronously inside load(). Same pattern as use-my-certifications.ts.
    queueMicrotask(() => {
      void load()
    })
  }, [enabled, load])

  const setSearch = useCallback((next: string) => {
    setSearchState(next)
    setPageState(1)
  }, [])

  return { loading, error, items, pagination, available, search, setSearch, setPage: setPageState, reload: () => void load() }
}
