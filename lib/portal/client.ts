/**
 * The browser's only way to the portal API: the same-origin proxy at /api/portal. No token is ever handled here;
 * it sits in an httpOnly cookie the proxy reads.
 */
import { loginHref } from './paths'

export class PortalError extends Error {
  readonly status: number
  /** Messages for single fields, when the server says which field is wrong. */
  readonly fields: Record<string, string>
  /** The server's own words. Shown only where they are written for the customer (form validation). */
  readonly detail: string

  constructor(message: string, status: number, detail = '', fields: Record<string, string> = {}) {
    super(message)
    this.name = 'PortalError'
    this.status = status
    this.detail = detail
    this.fields = fields
  }
}

interface Envelope {
  status?: number | boolean | string
  message?: string
  data?: unknown
  errors?: unknown
}

const OFFLINE = 'We could not connect. Check your internet connection and try again.'

export function messageFor(status: number, detail: string): string {
  if (status === 0) return OFFLINE
  if (status === 401) return 'Please sign in again.'
  if (status === 404) return 'We could not find that. It may have been removed, or the link is wrong.'
  if (status === 413) return 'Those files are too large to send together. Remove some and try again.'
  // For a lock or a limit the API says how long to wait, in words written for the customer.
  if (status === 423) return detail || 'Too many wrong passwords. Wait 15 minutes, then try again.'
  if (status === 429) return detail || 'Too many tries. Wait a minute, then try again.'
  if (status >= 500) return 'Something went wrong on our side. Please try again in a few minutes.'
  return detail || 'That did not work. Please check the details and try again.'
}

function fieldErrors(payload: Envelope | null): Record<string, string> {
  const data = payload?.data as { errors?: unknown } | null | undefined
  const source = (payload?.errors ?? data?.errors) as Record<string, unknown> | undefined
  if (!source || typeof source !== 'object') return {}
  const fields: Record<string, string> = {}
  for (const [name, value] of Object.entries(source)) {
    const first = Array.isArray(value) ? value[0] : value
    if (typeof first === 'string') fields[name.split('.')[0]] = first
  }
  return fields
}

export interface PortalRequest {
  method?: 'GET' | 'POST'
  body?: FormData | Record<string, unknown>
  signal?: AbortSignal
  /** Sign-in screens: a 401 there means "wrong password", not "your session ended". */
  anonymous?: boolean
}

export async function portalRequest<T>(path: string, request: PortalRequest = {}): Promise<T> {
  const { method = 'GET', body, signal, anonymous } = request
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData

  let response: Response
  try {
    response = await fetch(`/api/portal/${path}`, {
      method,
      signal,
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? (isForm ? (body as FormData) : JSON.stringify(body)) : undefined,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new PortalError(OFFLINE, 0)
  }

  const payload = (await response.json().catch(() => null)) as Envelope | null
  const refused = payload?.status === 0 || payload?.status === false || payload?.status === '0'
  if (response.ok && !refused) return payload?.data as T

  const status = response.ok ? 422 : response.status
  const detail = typeof payload?.message === 'string' ? payload.message : ''
  if (status === 401 && !anonymous) goToSignIn()
  throw new PortalError(messageFor(status, detail), status, detail, fieldErrors(payload))
}

/** A full page load, so nothing the last person saw stays in memory. */
export function goToSignIn(): void {
  if (typeof window === 'undefined') return
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load is the point, see above
  window.location.assign(loginHref(`${window.location.pathname}${window.location.search}`, 'ended'))
}
