/**
 * The portal's server proxy (CONTRACT.md section 7). The browser talks only to /api/portal; this passes each
 * call on to the backend with the session token from an httpOnly cookie, and keeps that token out of every
 * answer. Server only: it is imported by app/api/portal/[...path]/route.ts.
 */
import { NextResponse, type NextRequest } from 'next/server'
import { resolveApiBaseUrl } from '@/lib/api-config'
import { loginHref, PORTAL_SESSION_COOKIE } from '../paths'
import { findPortalRoute, type PortalRoute } from './routes'

/** The longest a portal session can live (hp_erp config/portal.php, absolute_hours). The server ends it sooner when idle. */
const SESSION_MAX_AGE = 14 * 24 * 60 * 60

const MAX_DATA_BYTES = 64 * 1024
/** Five files of 10 MB, plus the text and the multipart headers. */
const MAX_UPLOAD_BYTES = 52 * 1024 * 1024

const NO_STORE = { 'Cache-Control': 'no-store' }

/** PORTAL_API_URL (server only) wins; otherwise the backend the rest of this app uses. Null when neither is an address. */
export function portalApiUrl(): string | null {
  const own = (process.env.PORTAL_API_URL ?? '').trim().replace(/\/+$/, '')
  const base = own ? (own.endsWith('/api') ? own : `${own}/api`) : resolveApiBaseUrl()
  return /^https?:\/\/[^/]/i.test(base) ? `${base}/portal` : null
}

/** A write must come from a page of this site: the browser sets Origin and a page cannot forge it. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  const host = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '').split(',')[0].trim()
  if (!origin || !host) return false
  try {
    const from = new URL(origin)
    // Parsed with the same scheme, so ":443" and no port compare as equal.
    return from.host === new URL(`${from.protocol}//${host}`).host
  } catch {
    return false
  }
}

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
})

function clearSession(response: NextResponse): void {
  response.cookies.set(PORTAL_SESSION_COOKIE, '', { ...cookieOptions(), maxAge: 0 })
}

function failure(status: number, message: string): NextResponse {
  return NextResponse.json({ status: 0, message }, { status, headers: NO_STORE })
}

/** A download is opened by the browser itself, so a failure must land on a page, not on a screen of JSON. */
function isNavigation(request: Request): boolean {
  return (
    request.headers.get('sec-fetch-dest') === 'document' ||
    (request.headers.get('accept') ?? '').includes('text/html')
  )
}

function seeOther(location: string): NextResponse {
  return new NextResponse(null, { status: 303, headers: { Location: location, ...NO_STORE } })
}

/** Signing out always works in this browser, whether or not the backend could be told. */
function signedOutByChoice(): NextResponse {
  const response = NextResponse.json({ status: 1 }, { headers: NO_STORE })
  clearSession(response)
  return response
}

/** The session is missing or the backend no longer accepts it: forget the cookie and say so. */
function signedOut(request: Request, route: PortalRoute, match: RegExpExecArray): NextResponse {
  const response =
    route.kind === 'download' && isNavigation(request)
      ? seeOther(loginHref(route.back?.(match), 'ended'))
      : failure(401, 'Please sign in again.')
  clearSession(response)
  return response
}

function downloadFailed(request: Request, route: PortalRoute, match: RegExpExecArray, status: number): NextResponse {
  if (route.back && isNavigation(request)) return seeOther(`${route.back(match)}?download=failed`)
  return failure(status === 404 ? 404 : 502, 'That file could not be downloaded.')
}

async function readBody(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get('content-length') ?? 0) > limit) return null
  if (!request.body) return new Uint8Array(0)

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }

  const body = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body
}

type Json = Record<string, unknown>
const isRecord = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value)

/** Removes every session token, however deep it sits. `chooseToken` is not one and stays. */
function withoutTokens(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutTokens)
  if (!isRecord(value)) return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !/^(session_?|access_?|api_?)?token$/i.test(key))
      .map(([key, entry]) => [key, withoutTokens(entry)]),
  )
}

function sessionToken(payload: unknown): string | null {
  if (!isRecord(payload)) return null
  const holder = isRecord(payload.data) ? payload.data : payload
  return typeof holder.token === 'string' && holder.token ? holder.token : null
}

export async function forwardPortalRequest(request: NextRequest, segments: string[]): Promise<Response> {
  const requested = segments.join('/')
  const found = findPortalRoute(request.method, requested)
  if (!found) return failure(404, 'Not found.')
  const { route, match } = found

  if (request.method !== 'GET' && !isSameOrigin(request)) {
    return failure(403, 'This request did not come from the portal. Reload the page and try again.')
  }

  const token = request.cookies.get(PORTAL_SESSION_COOKIE)?.value
  if (route.signedIn && !token) return route.endsSession ? signedOutByChoice() : signedOut(request, route, match)

  const base = portalApiUrl()
  if (!base) {
    console.error('Customer portal: set PORTAL_API_URL (or NEXT_PUBLIC_API_URL) to the backend address.')
    return route.endsSession ? signedOutByChoice() : failure(503, 'The portal is not set up yet. Please try again later.')
  }

  const headers = new Headers({ Accept: route.kind === 'download' ? 'application/json, */*;q=0.8' : 'application/json' })
  for (const name of ['user-agent', 'accept-language']) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }
  if (route.signedIn && token) headers.set('Authorization', `Bearer ${token}`)
  // A compressed answer would make the file's Content-Length wrong.
  if (route.kind === 'download') headers.set('Accept-Encoding', 'identity')

  let body: Uint8Array<ArrayBuffer> | undefined
  if (request.method !== 'GET') {
    const read = await readBody(request, route.kind === 'upload' ? MAX_UPLOAD_BYTES : MAX_DATA_BYTES)
    if (!read) return failure(413, 'Those files are too large to send together. Remove some and try again.')
    body = read
    const type = request.headers.get('content-type')
    if (type) headers.set('Content-Type', type)
  }

  // The limit is on waiting for the answer to start; a slow download is allowed to finish.
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), route.kind === 'data' ? 30_000 : 120_000)
  let upstream: Response
  try {
    upstream = await fetch(`${base}/${requested}${request.nextUrl.search}`, {
      method: request.method,
      headers,
      body,
      cache: 'no-store',
      redirect: 'manual',
      signal: abort.signal,
    })
  } catch (error) {
    console.error(`Customer portal: the backend did not answer ${request.method} ${requested}.`, (error as Error).message)
    if (route.endsSession) return signedOutByChoice()
    if (route.kind === 'download') return downloadFailed(request, route, match, 502)
    return failure(502, 'We could not reach the service. Please try again in a moment.')
  } finally {
    clearTimeout(timer)
  }

  if (route.endsSession) {
    await upstream.body?.cancel()
    return signedOutByChoice()
  }

  if (upstream.status === 401 && route.signedIn) {
    await upstream.body?.cancel()
    return signedOut(request, route, match)
  }

  if (route.kind === 'download') {
    const type = upstream.headers.get('content-type') ?? 'application/octet-stream'
    const disposition = upstream.headers.get('content-disposition')
    const delivered = upstream.status === 200 && upstream.body !== null && (disposition !== null || !type.includes('json'))
    if (!delivered) {
      await upstream.body?.cancel()
      return downloadFailed(request, route, match, upstream.status)
    }
    const out = new Headers({
      'Content-Type': type,
      'Content-Disposition': disposition ?? 'attachment',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    })
    const length = upstream.headers.get('content-length')
    if (length && !upstream.headers.get('content-encoding')) out.set('Content-Length', length)
    return new Response(upstream.body, { status: 200, headers: out })
  }

  const text = await upstream.text()
  let payload: unknown = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = null
  }

  let status = upstream.status
  if (!isRecord(payload)) {
    // An HTML error page, a redirect or nothing at all: none of it is passed to the browser.
    const empty = !text && status >= 200 && status < 300
    // No message of its own, so the screen words it from the status.
    payload = empty ? { status: 1 } : { status: 0 }
    if (empty) status = 200
    else if (status < 400) status = 502
  }

  const ok = status >= 200 && status < 300
  const issued = route.startsSession && ok ? sessionToken(payload) : null
  const response = NextResponse.json(withoutTokens(payload), { status, headers: NO_STORE })
  if (issued) response.cookies.set(PORTAL_SESSION_COOKIE, issued, { ...cookieOptions(), maxAge: SESSION_MAX_AGE })
  if (route.endsSessionOnSuccess && ok) clearSession(response)
  return response
}
