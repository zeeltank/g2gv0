'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import {
  chooseGeo, CITY_DISABLED_WORDS, cityEnabled, geoActive, geoChoices, geoSelectValue, GEO_LABEL, rememberGeoNames,
  type GeoFacets, type GeoFilter, type GeoLevel, type GeoNames,
} from '@/lib/geo/geo-model'

/**
 * The place filter every list shares: three selects, Region (the zone of India), State and City, fed by the `geo_facets` the list itself answered (so each option says how many rows it
 * picks, counted with the choices ABOVE it applied, and choosing it never promises rows it does not have). Choosing a level clears the levels under it. City is off until a state is chosen,
 * and says so. Each select is the shared Select: it adds a search box once a list has eight options or more, so a long State or City list can be typed into.
 *
 * Nothing is drawn until the server has said it can filter by place (`facets.available`): a host that has not run its database step, an older server and a list that has not answered yet all
 * show the screen as it always was. A Region select is drawn only when the data has regions, so a list of foreign places does not show an empty one.
 *
 * `value` is what the screen holds (in its address); `onChange` gets the whole filter after the cascade, ready to write back. On a phone the three stack in one column; they sit in one row
 * as the bar's own box allows (a container query, not a screen size).
 */
export function GeoFilterBar({ value, facets, onChange, onClear, loading = false, label = 'Filter by region, state and city' }: {
  value: GeoFilter
  facets: GeoFacets | null | undefined
  onChange: (next: GeoFilter) => void
  /** When given, a "Clear place" button shows while any level is chosen. Screens that have their own Clear filters leave it out. */
  onClear?: () => void
  /** The list is asking again: the options stay as they were and the group says it is busy. */
  loading?: boolean
  label?: string
}) {
  // Names the server has told us, so a chosen option that has dropped out of the counts is still called by its name (derived during render, not in an effect).
  const [names, setNames] = useState<GeoNames>(new Map())
  const remembered = rememberGeoNames(names, facets)
  if (remembered !== names) setNames(remembered)

  if (!facets?.available) return null

  const showZone = facets.zones.length > 0 || value.zone.length > 0
  const levels: GeoLevel[] = showZone ? ['zone', 'state', 'city'] : ['state', 'city']
  const cityOn = cityEnabled(value)

  return (
    <div className="@container/geo space-y-1.5" data-geo-filters>
      <div
        role="group"
        aria-label={label}
        aria-busy={loading || undefined}
        className={`grid grid-cols-1 gap-3 ${showZone ? '@lg/geo:grid-cols-3' : '@lg/geo:grid-cols-2'}`}
      >
        {levels.map((level) => {
          const off = level === 'city' && !cityOn
          return (
            <div key={level} className="min-w-0 space-y-1">
              {/* The select's own name is the same word; this copy is for the eye, so a screen reader does not hear it twice. */}
              <span aria-hidden="true" className="block text-xs font-medium text-muted-foreground">
                {GEO_LABEL[level]}
                {off ? `: ${CITY_DISABLED_WORDS}` : ''}
              </span>
              <Select
                aria-label={off ? `${GEO_LABEL[level]}, ${CITY_DISABLED_WORDS}` : GEO_LABEL[level]}
                value={geoSelectValue(value, level)}
                options={geoChoices(level, facets, value, remembered)}
                disabled={off}
                onChange={(next) => onChange(chooseGeo(value, level, next))}
              />
            </div>
          )
        })}
      </div>
      {cityOn && facets.citiesTruncated && (
        <p className="text-[11px] text-muted-foreground">Only the cities with the most records are listed.</p>
      )}
      {onClear && geoActive(value) && (
        <Button type="button" variant="ghost" size="sm" onClick={onClear}>
          <X className="mr-1.5 size-3.5" aria-hidden="true" />
          Clear place
        </Button>
      )}
    </div>
  )
}
