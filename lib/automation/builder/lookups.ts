/**
 * The lists the pickers choose from: people, departments, roles and courses.
 *
 * They come from services that already exist (the Employee Directory's reference data for people, departments and roles; the Learning catalogue for courses), so this file only
 * reads their answers into one shape and filters them as a person types. The shapes here are structural, so the file does not depend on those services and is tested without
 * them.
 *
 * A list of a whole organisation's people can be long, so a picker never draws all of it: `filterPeople` returns the first few matches and the total, and the picker says
 * "keep typing to narrow it" when there are more.
 *
 * Pure, no React. Tested in lookups.test.ts.
 */

export interface Person {
  id: number
  name: string
  /** The employee number, which tells two people with one name apart. */
  no: string | null
}

export interface Choice {
  id: number
  name: string
}

export interface ReferenceLike {
  departments?: Array<{ id: number; name: string | null }> | null
  user_profiles?: Array<{ id: number; name: string | null }> | null
  managers?: Array<{ id: number; first_name: string | null; last_name: string | null; employee_no: string | null }> | null
}

export interface Lookups {
  people: Person[]
  departments: Choice[]
  profiles: Choice[]
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)

/** The Employee Directory's reference data as the three lists the builder needs. Anything without a name is left out: a row nobody can recognise is not a choice. */
export function lookupsFromReference(data: ReferenceLike | null | undefined): Lookups {
  const named = (rows: ReadonlyArray<{ id: number; name: string | null }> | null | undefined): Choice[] =>
    (rows ?? []).filter((r) => typeof r.name === 'string' && r.name.trim() !== '').map((r) => ({ id: r.id, name: (r.name as string).trim() })).sort(byName)

  const people = (data?.managers ?? [])
    .map((m) => ({ id: m.id, name: `${m.first_name ?? ''} ${m.last_name ?? ''}`.replace(/\s+/g, ' ').trim(), no: m.employee_no?.trim() || null }))
    .filter((p) => p.name !== '')
    .sort(byName)

  return { people, departments: named(data?.departments), profiles: named(data?.user_profiles) }
}

/** How a person reads in a list: "Asha Rao", and "Asha Rao (E-102)" when there is a number to tell two of the same name apart. */
export function personLabel(person: Person): string {
  return person.no ? `${person.name} (${person.no})` : person.name
}

/** The name for a number, or null when the list does not have it. */
export function nameOf(list: ReadonlyArray<{ id: number; name: string }>, id: number | null): string | null {
  return id === null ? null : (list.find((item) => item.id === id)?.name ?? null)
}

/** What the picker draws: at most `limit` matches, and how many there were. A word in the name or the employee number matches, whatever its case. */
export function filterPeople(people: readonly Person[], query: string, limit = 50): { items: Person[]; total: number } {
  const q = query.trim().toLowerCase()
  const matches = q === '' ? [...people] : people.filter((p) => p.name.toLowerCase().includes(q) || (p.no?.toLowerCase().includes(q) ?? false))

  return { items: matches.slice(0, limit), total: matches.length }
}

export function filterChoices(list: readonly Choice[], query: string, limit = 50): { items: Choice[]; total: number } {
  const q = query.trim().toLowerCase()
  const matches = q === '' ? [...list] : list.filter((c) => c.name.toLowerCase().includes(q))

  return { items: matches.slice(0, limit), total: matches.length }
}

export interface CourseLike {
  id: number
  display_name: string | null
}

/** A page of the Learning catalogue as choices. A course with no name is shown by its number, so it can still be told from another. */
export function coursesAsChoices(rows: readonly CourseLike[] | null | undefined): Choice[] {
  return (rows ?? []).map((c) => ({ id: c.id, name: c.display_name?.trim() || `Course ${c.id}` }))
}
