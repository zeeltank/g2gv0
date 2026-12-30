'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { courselessLoadError, courselessRefreshError } from '@/lib/competency/courseless-top'
import { ApiError } from '@/services/core'
import { competencyCommandCenterService, type CourselessTop } from '@/services/competency/command-center'

export type CourselessTopStatus = 'loading' | 'ready' | 'error' | 'forbidden' | 'unavailable'

export interface CourselessTopState {
  status: CourselessTopStatus
  data: CourselessTop | null
  /**
   * The sentence to show when the list could not be loaded or may not be seen. When a list is already on screen and only the refresh failed, the status stays 'ready' and this is the sentence
   * to show under it; the next answer that arrives clears it.
   */
  errorText: string | null
  /** Asks again. While a list is already on screen it stays there until the new answer arrives, so the section does not flicker. */
  reload: () => void
}

/**
 * The Dashboard's "Competencies without a course": the competencies people are below target on that no working course covers, ranked.
 *
 * Its own request, for the same reason as the calendar and the charts: a slow or missing list must never blank the figures above it. A 403 is "you may not see this" and a 404 is "this
 * server does not have the route yet" - both are statements of fact, not failures to retry. A response that arrives after a newer request was made is ignored.
 *
 * A list that is on screen is never thrown away because the NEXT request failed. The list is asked for again after a course is added, and by then the link is saved and "Course added" is on
 * screen: a refresh that fails (a dropped connection, a 500) keeps the list and the confirmation and says under them that the list may be out of date. Only a refusal (403) or a missing route
 * (404) replaces the list, because those say the list is not for this person or not on this server.
 */
export function useCourselessTop(): CourselessTopState {
  const { user } = useAuth()
  const [status, setStatus] = useState<CourselessTopStatus>('loading')
  const [data, setData] = useState<CourselessTop | null>(null)
  const [errorText, setErrorText] = useState<string | null>(null)
  const latest = useRef(0)
  /** A list has been answered and is on screen. */
  const shown = useRef(false)

  const load = useCallback(async () => {
    const mine = ++latest.current
    setStatus((prev) => (prev === 'ready' ? prev : 'loading'))

    try {
      const response = await competencyCommandCenterService.getCourselessTop(getLaravelContext(user))
      if (mine !== latest.current) return
      shown.current = response.data != null
      setData(response.data ?? null)
      setErrorText(null)
      setStatus('ready')
    } catch (loadError) {
      if (mine !== latest.current) return
      const code = loadError instanceof ApiError ? loadError.status : null

      if (shown.current && code !== 403 && code !== 404) {
        setErrorText(courselessRefreshError())
        return
      }

      shown.current = false
      setData(null)
      setErrorText(courselessLoadError(code))
      setStatus(code === 403 ? 'forbidden' : code === 404 ? 'unavailable' : 'error')
    }
  }, [user])

  useEffect(() => {
    queueMicrotask(() => {
      load()
    })
  }, [load])

  return { status, data, errorText, reload: load }
}
