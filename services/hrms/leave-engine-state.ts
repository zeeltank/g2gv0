/**
 * Leave configuration: is the organisation's leave policy turned on?
 *
 * `GET /api/leave/leave-types` answers `{ status, message, year, engine: { on, from }, data }`. `engine` is additive: an older server does not send it, and then the answer is "not
 * on". While it IS on, the server refuses (HTTP 409, "Leave days are set in Master Setup > Leave policy while it is on.") a save of the annual quota, the carry-forward flag or the
 * allocation grid, so the screens that edit those say so and stop offering them.
 *
 * ── WHY THIS HAS ITS OWN SMALL READ ─────────────────────────────────────────
 *
 * `services/hrms/leave.ts` is the leave screens' shared service and its `getLeaveTypes` returns the list, not the `engine` beside it. This is the same call made the way
 * `services/platform/master-setup.ts` makes its calls (the bearer token from the session, the API base from `lib/api-config`), taking only the `engine` part. A read that fails or
 * is not understood is "not on": the server refuses the wrong save by itself, so a failed read can never let a wrong save through.
 */

import { resolveApiBaseUrl } from '@/lib/api-config'
import { readLaravelSession } from '@/lib/laravel-session'

export interface LeaveEngineState {
  on: boolean
  /** The day it was turned on from (`Y-m-d`), or null when it is not on. */
  from: string | null
}

export const ENGINE_NOT_ON: LeaveEngineState = { on: false, from: null }

/** The `engine` part of an answer of the leave API. Anything that is not exactly `{ on: true }` is "not on". */
export function engineStateOf(body: unknown): LeaveEngineState {
  const engine = (body as { engine?: unknown } | null | undefined)?.engine
  if (engine === null || typeof engine !== 'object') return ENGINE_NOT_ON

  const { on, from } = engine as { on?: unknown; from?: unknown }
  if (on !== true) return ENGINE_NOT_ON

  return { on: true, from: typeof from === 'string' && from.trim() !== '' ? from : null }
}

/** Reads whether the leave policy is on. Rejects when the answer cannot be read; the hook turns that into "not on". */
export async function getLeaveEngineState(signal?: AbortSignal): Promise<LeaveEngineState> {
  const session = readLaravelSession()
  if (!session?.token) throw new Error('Sign in to use leave configuration.')

  const response = await fetch(`${resolveApiBaseUrl()}/leave/leave-types`, {
    method: 'GET',
    // Whether the policy is on decides which controls a person may use: never an old answer.
    cache: 'no-store',
    signal,
    headers: { Accept: 'application/json', Authorization: `Bearer ${String(session.token)}` },
  })

  if (!response.ok) throw new Error(`The leave settings could not be read (${response.status}).`)

  return engineStateOf(await response.json())
}
