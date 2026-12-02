'use client'

import { useState } from 'react'
import { MapPin, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { LaravelContext } from '@/lib/laravel-context'
import { addSelection, draftIsEmpty, draftSelection, emptyDraft, placeDisplay, type RegionDraft, type RegionSelection } from '@/lib/region-scope'
import type { GeoApi } from '@/services/geo/geo'
import { LocationPicker } from './location-picker'

/** The places of a connector as the list a person edits: the older `{country, state, city}` (null for nothing) and, when set, the zone and the dataset's codes. */
export interface ConnectorRegion {
  country: string
  state: string | null
  city: string | null
  zone?: string | null
  country_code?: string | null
  state_code?: string | null
  city_id?: number | null
}

/** A saved connector's places as selections (a null level is no level; an unusable saved place is skipped, never changed to another). */
export function selectionsOf(regions: ConnectorRegion[] | null | undefined): RegionSelection[] {
  const out: RegionSelection[] = []
  for (const r of regions ?? []) {
    if (!r || typeof r.country !== 'string' || r.country.trim() === '') continue
    out.push({
      country: r.country,
      ...(r.zone ? { zone: r.zone } : {}),
      ...(r.state ? { state: r.state } : {}),
      ...(r.city ? { city: r.city } : {}),
      ...(r.country_code ? { country_code: r.country_code } : {}),
      ...(r.state && r.state_code ? { state_code: r.state_code } : {}),
      ...(r.city && typeof r.city_id === 'number' ? { city_id: r.city_id } : {}),
    })
  }
  return out
}

/** What the server is sent for the places: the older shape (null for nothing), and only the extra keys a place really has. No place at all is India as a whole, as it always was. */
export function connectorRegions(list: RegionSelection[]): ConnectorRegion[] {
  if (list.length === 0) return [{ country: 'India', state: null, city: null }]
  return list.map((s) => ({
    country: s.country,
    state: s.state ?? null,
    city: s.city ?? null,
    ...(s.zone && !s.state && !s.city ? { zone: s.zone } : {}),
    ...(s.country_code ? { country_code: s.country_code } : {}),
    ...(s.state && s.state_code ? { state_code: s.state_code } : {}),
    ...(s.city && s.city_id !== undefined ? { city_id: s.city_id } : {}),
  }))
}

const PRESETS: ReadonlyArray<{ label: string; place: RegionSelection }> = [
  { label: 'Pan-India', place: { country: 'India' } },
  { label: 'All Global', place: { country: 'Global' } },
]

/**
 * "Target Region Scope" of the connector form: the places a connector looks in, chosen from the same Region > State > City lists as Generate Signals (a whole zone of India, a state, a city), as up to
 * five chips. Pan-India and All Global stay as one-click choices. What is picked but not added yet is added when the form is saved (`draft` is the screen's, so it can do that). The data credit is
 * shown by the lists, once. `geo` is for tests.
 */
export function ConnectorRegionScope({ context, places, onPlaces, draft, onDraft, problems, geo }: {
  context: LaravelContext
  places: RegionSelection[]
  onPlaces: (next: RegionSelection[]) => void
  draft: RegionDraft
  onDraft: (next: RegionDraft) => void
  problems: string[]
  geo?: GeoApi
}) {
  const [added, setAdded] = useState<string | null>(null)
  const [addProblems, setAddProblems] = useState<string[]>([])

  const add = (): string[] => {
    setAdded(null)
    if (draftIsEmpty(draft)) return []
    const place = draftSelection(draft)
    const result = addSelection(places, place)
    if (result.problems.length === 0) {
      onPlaces(result.list)
      onDraft(emptyDraft())
      setAdded(`Added ${placeDisplay(place)}`)
    }
    return result.problems
  }

  return (
    <div className="space-y-2" data-connector-regions>
      <span className="flex items-center gap-1 text-xs font-medium text-foreground">
        <MapPin className="size-3 text-muted-foreground" aria-hidden="true" />
        Target Region Scope
      </span>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick choices">
        {PRESETS.map((preset) => {
          const on = places.length === 1 && places[0].country === preset.place.country && !places[0].state && !places[0].city && !places[0].zone
          return (
            <button
              key={preset.label}
              type="button"
              aria-pressed={on}
              onClick={() => { onPlaces([preset.place]); onDraft(emptyDraft()); setAddProblems([]) }}
              className={`rounded-md border px-2 py-0.5 text-[11px] transition-colors ${on ? 'border-primary bg-muted font-semibold text-foreground' : 'border-border/80 text-muted-foreground hover:text-foreground'}`}
            >
              {preset.label}
            </button>
          )
        })}
      </div>

      {places.length === 0 ? (
        <p className="rounded-lg bg-muted/40 p-2 text-xs text-muted-foreground">No place chosen: the connector looks in India as a whole.</p>
      ) : (
        <ul aria-label="Chosen places" className="flex flex-wrap gap-1.5">
          {places.map((s, i) => (
            <li key={`${s.country}|${s.state}|${s.city}|${s.zone}`} className="flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-medium text-foreground">
              <span>{placeDisplay(s)}</span>
              <button
                type="button"
                aria-label={`Remove ${placeDisplay(s)}`}
                className="ml-0.5 rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                onClick={() => onPlaces(places.filter((_, j) => j !== i))}
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-3 rounded-xl border border-border/60 bg-muted/20 p-3">
        <LocationPicker context={context} draft={draft} onDraft={(next) => { setAddProblems([]); setAdded(null); onDraft(next) }} effectiveCountry="India" geo={geo} />
        <Button type="button" size="sm" variant="outline" className="w-full text-xs" onClick={() => setAddProblems(add())}>
          <Plus className="mr-1.5 size-3.5" aria-hidden="true" />
          Add place
        </Button>
        {added && <p role="status" className="text-xs text-foreground">{added}</p>}
      </div>

      {[...problems, ...addProblems].length > 0 && (
        <ul role="alert" className="list-disc space-y-0.5 pl-4 text-xs text-foreground">
          {[...problems, ...addProblems].map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
    </div>
  )
}
