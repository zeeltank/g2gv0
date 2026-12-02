'use client'

import { useCallback, useMemo } from 'react'
import type { ListQuery, ListQueryPatch } from '@/components/shared/scaffolds/list-query'
import { emptyGeoFilter, geoActive, geoFilterFromRecord, geoFilterToRecord, geoKey, geoRequest, type GeoFilter } from '@/lib/geo/geo-model'

/**
 * The place filter of a screen that keeps its filters in the address through `useListQuery` (Leads, Opportunities, Organizations, People, the Signals feed): `zone`, `state` and `city` are
 * three filters of that list query (spread `GEO_FILTER_SPECS` into its config), so the address, Back, a refresh and a pasted link all carry them, and a change goes back to page one like
 * any other filter does.
 *
 * `filter` is stable by CONTENT: opening a record or changing the search rewrites the address but leaves the place alone, and a list that asks the server again whenever its filter changes
 * must not. `request` is the part of the list request the filter makes (`zone`, `state`, `city` and `geo_facets=1`).
 */
export function useGeoListFilter(list: { query: ListQuery; setQuery: (patch: ListQueryPatch) => void }) {
  const { query, setQuery } = list
  const { zone, state, city } = geoFilterToRecord(geoFilterFromRecord(query.filters))
  const filter = useMemo(() => geoFilterFromRecord({ zone, state, city }), [zone, state, city])
  const key = geoKey(filter)
  const request = useMemo(() => geoRequest(filter), [filter])

  const set = useCallback((next: GeoFilter) => setQuery({ filters: geoFilterToRecord(next) }), [setQuery])
  const clear = useCallback(() => setQuery({ filters: geoFilterToRecord(emptyGeoFilter()) }), [setQuery])

  return { filter, key, active: geoActive(filter), request, set, clear }
}
