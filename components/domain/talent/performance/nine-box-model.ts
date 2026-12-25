/**
 * The 9-Box, as pure functions (UI rework of 25 Dec 2026, track T3a).
 *
 * No React and no fetching here: the answer of `GET /competency/nine-box` goes in, the words and the groups the screen prints come out, so every sentence on the screen is
 * worked out by a function a test can call. The server still decides both axes and the box of every person; this file only groups, counts and words what it sent.
 */
import type { CsvColumn } from '@/lib/export-csv'
import type { NineBox, NineBoxEmployee } from '@/services/competency/nine-box'

export type Band = 'low' | 'medium' | 'high'
export type NineBoxBands = NineBox['bands']

/** Rows run from high capability (top) to low (bottom), columns from low performance (left) to high, like the conventional 9-box. */
export const CAPABILITY_ROWS: readonly Band[] = ['high', 'medium', 'low']
export const PERFORMANCE_COLS: readonly Band[] = ['low', 'medium', 'high']

/** The key of a box: `"<performance>:<capability>"`. */
export const boxKey = (performance: Band, capability: Band) => `${performance}:${capability}`

/** The conventional names, so a box is more than a coordinate. */
export const BOX_NAMES: Record<string, string> = {
  'high:high': 'Star',
  'high:medium': 'High performer',
  'high:low': 'High impact, low capability',
  'medium:high': 'High potential',
  'medium:medium': 'Core',
  'medium:low': 'Inconsistent',
  'low:high': 'Under-used capability',
  'low:medium': 'Developing',
  'low:low': 'Needs attention',
}

export const STAR_BOX = 'high:high'
export const ATTENTION_BOX = 'low:low'

export const boxName = (key: string) => BOX_NAMES[key] ?? key

const BAND_WORD: Record<Band, string> = { low: 'low', medium: 'medium', high: 'high' }

/** 3.5 -> "3.5", 4 -> "4", 3.29 -> "3.29": no trailing zeros, at most two decimals. */
export function formatScore(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '-'
  return String(Number(Number(value).toFixed(2)))
}

/** What one band means in numbers, from the thresholds the server used: "under 2.5", "2.5 to under 3.5", "3.5 or more". */
export function bandRange(thresholds: { low: number; medium: number }, band: Band): string {
  if (band === 'low') return `under ${formatScore(thresholds.low)}`
  if (band === 'medium') return `${formatScore(thresholds.low)} to under ${formatScore(thresholds.medium)}`
  return `${formatScore(thresholds.medium)} or more`
}

/** The same ranges as short axis labels: "under 2.5", "2.5 to under 3.5", "3.5 and above". */
export function axisLabel(thresholds: { low: number; medium: number }, band: Band): string {
  return band === 'high' ? `${formatScore(thresholds.medium)} and above` : bandRange(thresholds, band)
}

/** The band a number falls in, by the server's own rule (below `low` is low, below `medium` is medium, then high). */
export function bandOf(value: number, thresholds: { low: number; medium: number }): Band {
  if (value < thresholds.low) return 'low'
  if (value < thresholds.medium) return 'medium'
  return 'high'
}

/* ------------------------------------------------------------------ *
 * Names
 * ------------------------------------------------------------------ */

/** Two letters for the circle beside a name: the first letters of the first two words that start with a letter ("Employee 41" gives "E"). */
export function initialsOf(label: string): string {
  const words = label.split(/\s+/).filter((word) => /^\p{L}/u.test(word))
  return words.slice(0, 2).map((word) => word.charAt(0).toUpperCase()).join('') || '?'
}

/** The label a person is printed by, from a map made once for the whole grid (two people who share a name are already told apart in it). */
export type Labels = Record<number, string>
export const labelFor = (labels: Labels, employee: Pick<NineBoxEmployee, 'user_id'>) => labels[employee.user_id] ?? `Employee ${employee.user_id}`

/* ------------------------------------------------------------------ *
 * Placement
 * ------------------------------------------------------------------ */

export interface Placement {
  /** The people the grid was asked about, after the filters. */
  people: NineBoxEmployee[]
  /** Placed people by box key, best first (performance, then capability, then name). */
  cells: Record<string, NineBoxEmployee[]>
  /** People with a rating and no capability measurement because their role has no competencies set. */
  noRole: NineBoxEmployee[]
  /** People whose role has competencies, none of which was assessed. */
  notAssessed: NineBoxEmployee[]
  rated: number
  placed: number
  unplaced: number
  /** The most people any one box holds (the fill of the matrix is worked out against it). */
  max: number
}

/** Puts every person in their box or in the group that says why they have none. A person is never dropped and never put at low capability for want of a measurement. */
export function placeEmployees(people: NineBoxEmployee[], labels: Labels = {}): Placement {
  const cells: Record<string, NineBoxEmployee[]> = {}
  const noRole: NineBoxEmployee[] = []
  const notAssessed: NineBoxEmployee[] = []

  for (const person of people) {
    if (person.box === null) {
      if ((person.competencies_required ?? 0) === 0) noRole.push(person)
      else notAssessed.push(person)
    } else {
      ;(cells[person.box] ??= []).push(person)
    }
  }

  // Placed people are listed best first; the people who cannot be placed keep the order the server gave them (the list has always read that way).
  const byName = (a: NineBoxEmployee, b: NineBoxEmployee) => labelFor(labels, a).localeCompare(labelFor(labels, b))
  const best = (a: NineBoxEmployee, b: NineBoxEmployee) => b.performance - a.performance || (b.capability ?? 0) - (a.capability ?? 0) || byName(a, b)
  for (const list of Object.values(cells)) list.sort(best)

  const placed = people.length - noRole.length - notAssessed.length

  return {
    people, cells, noRole, notAssessed,
    rated: people.length, placed, unplaced: noRole.length + notAssessed.length,
    max: Math.max(0, ...Object.values(cells).map((list) => list.length)),
  }
}

/** How strongly a box is filled: 0 for an empty one, otherwise 4 percent of the accent plus up to 12 more for the fullest box. One hue, so density is the only thing it says. */
export function fillPercent(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0
  return Math.round(4 + (12 * count) / max)
}

/** The CSS of that fill, from the product accent (a token that already holds a full colour, mixed with nothing). */
export const fillColor = (percent: number) => `color-mix(in srgb, var(--primary) ${percent}%, transparent)`

/* ------------------------------------------------------------------ *
 * Words
 * ------------------------------------------------------------------ */

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/**
 * The sentence above the matrix: how many rated people are placed, how many are Stars and how many need attention, and how many cannot be placed and why. Worked out from the
 * counts only. `filtered` says the numbers are those of a narrowed view.
 */
export function nineBoxSummary(placement: Pick<Placement, 'rated' | 'placed' | 'unplaced' | 'cells' | 'noRole' | 'notAssessed'>, filtered = false): string {
  const { rated, placed, unplaced } = placement
  if (rated === 0) return filtered ? 'Nobody in this view has a rating to place.' : 'Nobody has a rating to place yet.'

  const stars = placement.cells[STAR_BOX]?.length ?? 0
  const attention = placement.cells[ATTENTION_BOX]?.length ?? 0
  const lead = `${filtered ? 'In this view, ' : ''}${placed} of ${rated} rated ${plural(rated, 'person is', 'people are')} placed`
  const middle: string[] = []
  if (stars > 0) middle.push(`${stars} ${plural(stars, 'is a Star', 'are Stars')}`)
  if (attention > 0) middle.push(`${attention} ${plural(attention, 'needs attention', 'need attention')}`)

  let tail = ''
  if (unplaced > 0) {
    const a = placement.noRole.length
    const b = placement.notAssessed.length
    const because = a > 0 && b > 0
      ? `${a} ${plural(a, 'has', 'have')} no competencies set for their role and ${b} ${plural(b, 'has', 'have')} none assessed`
      : a > 0 ? 'no competencies are set for their role' : 'no capability was assessed'
    tail = `${unplaced} cannot be placed yet because ${because}`
  }

  return `${[lead, ...middle, ...(tail ? [tail] : [])].join('; ')}.`
}

/** "Placed in Star: performance 4.2 is high (3.5 or more), capability 3.8 is high (3.5 or more)." The rule behind a position, in the numbers the server used. */
export function whySentence(person: NineBoxEmployee, bands: NineBoxBands): string {
  if (person.box === null || person.capability === null) {
    const performance = `Performance is ${formatScore(person.performance)} (${BAND_WORD[bandOf(person.performance, bands.performance)]}).`
    return (person.competencies_required ?? 0) === 0
      ? `Not placed: no competencies are set for this person's role, so capability cannot be measured. ${performance}`
      : `Not placed: none of the ${person.competencies_required} ${plural(person.competencies_required, 'competency', 'competencies')} of this person's role has been assessed, so capability is not measured. ${performance}`
  }

  const [performanceBand, capabilityBand] = person.box.split(':') as [Band, Band]
  return `Placed in ${boxName(person.box)}: performance ${formatScore(person.performance)} is ${BAND_WORD[performanceBand]} (${bandRange(bands.performance, performanceBand)}), `
    + `capability ${formatScore(person.capability)} is ${BAND_WORD[capabilityBand]} (${bandRange(bands.capability, capabilityBand)}).`
}

/** What the sheet of one box says under its name: how many people, and the two ranges that put them there. */
export function boxDescription(key: string, count: number, bands: NineBoxBands): string {
  const [performanceBand, capabilityBand] = key.split(':') as [Band, Band]
  return `${count} ${plural(count, 'person', 'people')}: performance ${bandRange(bands.performance, performanceBand)}, capability ${bandRange(bands.capability, capabilityBand)}.`
}

/** The accessible name of one person's button: "Asha Rao, performance 4.2, capability 3.8, Star". */
export function personAriaLabel(label: string, person: NineBoxEmployee): string {
  const capability = person.capability === null ? 'capability not assessed' : `capability ${formatScore(person.capability)}`
  return `${label}, performance ${formatScore(person.performance)}, ${capability}, ${person.box === null ? 'not placed' : boxName(person.box)}`
}

/** The reason printed after a name in the list of people who cannot be placed (the words the list has always used). */
export const unplacedReason = (person: NineBoxEmployee) =>
  (person.competencies_required ?? 0) === 0 ? 'no competencies set for their role' : 'no competency assessed'

/* ------------------------------------------------------------------ *
 * Filters
 * ------------------------------------------------------------------ */

export const ALL = 'all'

export interface NineBoxFilterState {
  department: string
  center: string
  role: string
}

export const NO_FILTERS: NineBoxFilterState = { department: ALL, center: ALL, role: ALL }

export const isFiltered = (filters: NineBoxFilterState) => filters.department !== ALL || filters.center !== ALL || filters.role !== ALL

/** The people a set of filters leaves: a department by its id, a center by its id, a role by its name. A person with none of the thing never matches a choice of it. */
export function filterPeople(people: NineBoxEmployee[], filters: NineBoxFilterState): NineBoxEmployee[] {
  return people.filter((person) =>
    (filters.department === ALL || String(person.department_id ?? '') === filters.department)
    && (filters.center === ALL || String(person.center_id ?? '') === filters.center)
    && (filters.role === ALL || (person.jobrole ?? '') === filters.role))
}

export type Option = { value: string; label: string }

/** The departments the people are in, by name (a department the server could not name is called "Department {id}"), each once. */
export function departmentOptions(people: NineBoxEmployee[]): Option[] {
  const seen = new Map<string, string>()
  for (const person of people) {
    if (person.department_id === null || person.department_id === undefined) continue
    seen.set(String(person.department_id), person.department?.trim() || `Department ${person.department_id}`)
  }
  return [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))
}

/** The job roles the people hold, each once. */
export function roleOptions(people: NineBoxEmployee[]): Option[] {
  const roles = new Set<string>()
  for (const person of people) if (person.jobrole?.trim()) roles.add(person.jobrole.trim())
  return [...roles].sort((a, b) => a.localeCompare(b)).map((value) => ({ value, label: value }))
}

/* ------------------------------------------------------------------ *
 * CSV
 * ------------------------------------------------------------------ */

/** What the file of one box holds: who, where, and the two numbers that put them there. Every cell goes through the shared formula guard of `downloadCsv`. */
export function nineBoxCsvColumns(labels: Labels): CsvColumn<NineBoxEmployee>[] {
  return [
    { label: 'Name', value: (person) => labelFor(labels, person) },
    { label: 'Role', value: (person) => person.jobrole ?? '' },
    { label: 'Department', value: (person) => person.department ?? '' },
    { label: 'Center', value: (person) => person.center ?? '' },
    { label: 'Performance', value: (person) => (person.performance === null || person.performance === undefined ? '' : formatScore(person.performance)) },
    { label: 'Capability', value: (person) => (person.capability === null ? 'Not assessed' : formatScore(person.capability)) },
    { label: 'Box', value: (person) => (person.box === null ? 'Not placed' : boxName(person.box)) },
  ]
}

/** The file name of a box's list: "9-box-star", "9-box-high-impact-low-capability". */
export function csvFileName(key: string | null): string {
  const slug = (key === null ? 'not-placed' : boxName(key)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `9-box-${slug}`
}
