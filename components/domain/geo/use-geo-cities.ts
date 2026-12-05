'use client'

import { useEffect, useRef, useState } from 'react'
import { CITY_LIMIT, type GeoApi, type GeoCity } from '@/services/geo/geo'

const SEARCH_WAIT_MS = 250

interface CitiesAnswer {
  stateId: number
  query: string
  cities: GeoCity[]
  total: number
  truncated: boolean
  available: boolean
  failed: boolean
}

/**
 * The cities of one state, searched on the server as the person types (a state has hundreds, so the browser never holds a whole one). `stateId` null means no state: nothing is asked.
 * An answer is kept with the state and the search it belongs to, so a slow answer for an earlier state or search is never shown for a newer one; a search waits a moment for typing to stop;
 * a failure is reported as `failed` (and is not remembered by the shared loader, so opening the list again asks again).
 *
 * `noList` is true when the state's own, unsearched list is empty (a country whose cities are not in the data): the screen then lets the person type the city.
 */
export function useGeoCities(api: GeoApi, stateId: number | null) {
  const [query, setQuery] = useState('')
  const [answer, setAnswer] = useState<CitiesAnswer | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (stateId === null) return
    let live = true
    const ask = () => {
      api.cities(stateId, query, CITY_LIMIT).then(
        (a) => { if (live) setAnswer({ stateId, query, cities: a.data, total: a.total, truncated: a.truncated, available: a.available, failed: false }) },
        () => { if (live) setAnswer({ stateId, query, cities: [], total: 0, truncated: false, available: true, failed: true }) },
      )
    }
    if (query === '') ask()
    else timer.current = setTimeout(ask, SEARCH_WAIT_MS)
    return () => { live = false; if (timer.current) clearTimeout(timer.current) }
  }, [api, stateId, query])

  const fresh = answer && stateId !== null && answer.stateId === stateId && answer.query === query ? answer : null
  const noList = stateId !== null && answer !== null && answer.stateId === stateId && answer.query === '' && answer.available && answer.total === 0 && !answer.failed

  return {
    cities: fresh?.cities ?? [],
    loading: stateId !== null && fresh === null,
    failed: fresh?.failed ?? false,
    truncated: fresh?.truncated ?? false,
    total: fresh?.total ?? 0,
    noList,
    setQuery,
  }
}
