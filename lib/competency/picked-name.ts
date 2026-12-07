/**
 * The NAME to print for a competency that was already picked (QF2b).
 *
 * A picker offers only competencies that are not archived, so a competency that was picked and archived afterwards is no longer in the list the screen holds. Printing a
 * name by looking it up in that list alone would turn it into "#123" - a silent blank, the failure this module keeps having. The name is therefore taken from, in order:
 *   1. the list the picker offers (what was picked a moment ago, in this session);
 *   2. the mapping the server already sent for what is on screen: each mapped row carries the name of its competency, archived or not;
 *   3. only when the server itself cannot name it (the competency was deleted): the same words the back end uses elsewhere - never "#123", never empty, never "undefined".
 */

export interface OfferedCompetency {
  id: number
  name: string
}

export interface MappedCompetency {
  competency_id: number
  competency_name: string | null
}

/** The words for a competency nobody can name. Matches `CompetencyNames::unknownLabel` on the back end. */
export function unknownCompetencyLabel(id: number): string {
  return `Unknown competency (id ${id})`
}

/** `mapped` is every competency link the screen holds, each with the name the server gave it (it may be null for a deleted competency). */
export function pickedCompetencyName(id: number, offered: readonly OfferedCompetency[], mapped: readonly MappedCompetency[]): string {
  const fromList = offered.find((c) => c.id === id)?.name?.trim()
  if (fromList) return fromList

  const fromMapping = mapped.find((m) => m.competency_id === id)?.competency_name?.trim()
  if (fromMapping) return fromMapping

  return unknownCompetencyLabel(id)
}
