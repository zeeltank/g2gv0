/**
 * Leave configuration: the door between the old leave screens and "Leave policy". Pure helpers.
 *
 * The Leave Configuration page has a sixth tab, "Leave policy" (the Master setup screen of the same area, inside the module a person is already working in), shown only to a person
 * the Master setup list names the area for. While the leave policy is on, the old Leave Types and Entitlements tabs stop editing what the policy now decides and point at it.
 */

import { COPY } from '@/components/domain/master-setup/copy'
import type { AreasResponse } from '@/types/master-setup'

/** The Master setup area the sixth tab shows. */
export const LEAVE_POLICY_AREA = 'leave.policy'
/** The module whose areas the host asks for. */
export const LEAVE_POLICY_MODULE = 'hrms'
/** The tab's id, and the value of `?tab=` that opens it. */
export const LEAVE_POLICY_TAB = 'leave-policy'

/** Does the Master setup list name this area for this person? Rights decide: an area the person may not open is not in the list. */
export function areaListed(response: Pick<AreasResponse, 'areas'> | null | undefined, areaKey: string): boolean {
  return Array.isArray(response?.areas) && response.areas.some((area) => area.key === areaKey)
}

/**
 * An error line as the tab shows it: the bare status the client makes when the server sent no sentence for a refused save ("API Error: 409") becomes our sentence; every other
 * message, including the server's own, is shown as it is.
 */
export function plainMessage(message: string | null): string | null {
  return message !== null && /^API Error: 409(?!\d)/.test(message.trim()) ? COPY.managedWhileOn : message
}

/**
 * The sentence for a save the server refused because the leave policy is on (HTTP 409): the server's own sentence, or ours when it sent none, never the bare status. Null for any
 * other failure.
 */
export function managedRefusal(error: unknown): string | null {
  if ((error as { status?: unknown } | null)?.status !== 409) return null

  const message = error instanceof Error ? error.message.trim() : ''

  return message !== '' && !/^API Error: \d{3}/.test(message) ? message : COPY.managedWhileOn
}
