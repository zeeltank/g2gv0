'use client'

import { useCallback, useMemo } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { emptyGeoFilter, geoActive, geoFilterFromParams, geoFilterToRecord, geoKey, geoRequest, GEO_LEVELS, type GeoFilter } from '@/lib/geo/geo-model'

/**
 * The place filter of a screen that does not keep its other filters through `useListQuery` (Organizations, Opportunities, People): `?zone=&state=&city=` in the address, written with
 * `router.replace` and every other parameter in the address left as it is (the scope, an open person, a tab). Same answer as `useGeoListFilter`: a `filter` that is stable by content, the
 * `request` it makes (`zone`, `state`, `city` and `geo_facets=1`), `set` and `clear`. Needs a Suspense boundary above it, like any component that reads the address.
 */
export function useGeoAddress() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { zone, state, city } = geoFilterToRecord(geoFilterFromParams(searchParams))
  const filter = useMemo<GeoFilter>(() => geoFilterFromParams(new URLSearchParams({ zone, state, city })), [zone, state, city])
  const key = geoKey(filter)
  const request = useMemo(() => geoRequest(filter), [filter])

  const write = useCallback((next: GeoFilter) => {
    const params = new URLSearchParams(searchParams.toString())
    const record = geoFilterToRecord(next)
    for (const level of GEO_LEVELS) {
      if (record[level]) params.set(level, record[level])
      else params.delete(level)
    }
    const text = params.toString()
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false })
  }, [router, pathname, searchParams])

  const clear = useCallback(() => write(emptyGeoFilter()), [write])

  return { filter, key, active: geoActive(filter), request, set: write, clear }
}
