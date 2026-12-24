/**
 * Who may be named the successor of a critical role.
 *
 * A person who already holds a role cannot be named its successor: the server refuses it (HTTP 422, "A person who already holds this role cannot be named as its successor.", contract
 * C3 of 24 Dec 2026), and the picker leaves them out where the screen knows who holds what. The people list of `/mobility/filters` is id, name and employee number today; a person
 * who has no job role on it (the key is missing, or null) is kept, so the server's sentence decides, and a list with no job roles at all is not narrowed.
 *
 * Plain functions, so the rule is tested without a screen.
 */

export interface SuccessorCandidate {
  value: string
  label: string
  /** The job role the person holds, when the answer carries it. */
  jobrole_id?: string | number | null
}

/** The people who may be named successor of `criticalJobroleId`: everyone except the people who hold it. No role chosen yet: everyone. Order and the people themselves are kept. */
export function successorChoices<T extends SuccessorCandidate>(people: T[], criticalJobroleId: string | number | null | undefined): T[] {
  const role = criticalJobroleId === null || criticalJobroleId === undefined ? '' : String(criticalJobroleId).trim()
  if (role === '') return people
  return people.filter((person) => String(person.jobrole_id ?? '').trim() !== role)
}

/** The sentence under the picker for the people left out, or null when nobody is. */
export function heldBackSentence(heldBack: number): string | null {
  if (heldBack <= 0) return null
  return heldBack === 1 ? '1 person who already holds this role is not listed.' : `${heldBack} people who already hold this role are not listed.`
}
