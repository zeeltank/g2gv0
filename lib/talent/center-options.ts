/**
 * The organisation's centers as the Talent screens' filters offer them (UI rework of 25 Dec 2026).
 *
 * One list for every "Center" filter of the Talent module (the dashboard, Mobility, the 9-Box), read from `GET /api/org-locations?status=1` by `useCenterOptions`.
 * The dashboard sends the center ID (`location_id`); Mobility sends the center NAME, because a mobility job stores the name it was given by the job form's center picker.
 * Free text typed on older records ("Surat Campus") is kept as an extra choice, marked as not a configured center, so no old record becomes impossible to filter.
 */
export type CenterChoice = { id: string; name: string }

export type SelectOption = { value: string; label: string }

/** Said in the filter's tooltip when the organisation has no centers (the same sentence the HR dashboard uses). */
export const NO_CENTERS_REASON = 'No centers are set up for this organisation yet. Add them under Organization Setup > Centers.'

/** Appended to a typed location that is not one of the configured centers. */
export const NOT_A_CENTER = ' (not a configured center)'

type CenterRow = { id: number | string; name?: string | null; status?: number | string | null }

/** The rows of `GET /org-locations` as choices: switched-off centers and blank names are left out (the server already hides deleted ones). */
export function centerChoices(rows: readonly CenterRow[] | null | undefined): CenterChoice[] {
  const choices: CenterChoice[] = []
  for (const row of rows ?? []) {
    const name = String(row.name ?? '').trim()
    if (!name || (row.status !== undefined && row.status !== null && String(row.status) === '0')) continue
    choices.push({ id: String(row.id), name })
  }
  return choices
}

/** The choices as `{ value, label }` for a select: the value is the center id or its name. */
export function centerSelectOptions(centers: readonly CenterChoice[], valueOf: 'id' | 'name' = 'id'): SelectOption[] {
  return centers.map((center) => ({ value: valueOf === 'id' ? center.id : center.name, label: center.name }))
}

/**
 * Mobility's options: every configured center (value = its name), then each DIFFERENT location text already typed on a record that matches none of them, marked
 * "(not a configured center)". Matching ignores case and surrounding spaces, so "surat " does not appear next to "Surat".
 */
export function withLegacyLocations(centers: readonly CenterChoice[], typedValues: readonly (string | null | undefined)[]): SelectOption[] {
  const options = centerSelectOptions(centers, 'name')
  const seen = new Set(centers.map((center) => center.name.trim().toLowerCase()))
  for (const raw of typedValues) {
    const text = String(raw ?? '').trim()
    const key = text.toLowerCase()
    if (!text || seen.has(key)) continue
    seen.add(key)
    options.push({ value: text, label: `${text}${NOT_A_CENTER}` })
  }
  return options
}
