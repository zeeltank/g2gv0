/**
 * The portal's own addresses. The proxy, the root layout and the sign-in screen ask the same questions, so
 * the answers live here (no imports: proxy.ts loads this file).
 */

export const PORTAL_HOME = '/portal'
export const PORTAL_LOGIN = '/portal/login'

/** The httpOnly cookie that holds a signed-in customer's session token. */
export const PORTAL_SESSION_COOKIE = 'portal_session'

/** The only portal pages a visitor may open without signing in. */
export const PORTAL_PUBLIC_PAGES: readonly string[] = ['/portal/login', '/portal/activate']

export function isPortalPath(pathname: string): boolean {
  return pathname === PORTAL_HOME || pathname.startsWith(`${PORTAL_HOME}/`)
}

/** Where to go after signing in: a page of this portal or Home, so a crafted `?next=` cannot lead elsewhere. */
export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/')) return PORTAL_HOME
  const base = 'http://portal.invalid'
  let url: URL
  try {
    url = new URL(value, base)
  } catch {
    return PORTAL_HOME
  }
  if (url.origin !== base || !isPortalPath(url.pathname) || PORTAL_PUBLIC_PAGES.includes(url.pathname)) {
    return PORTAL_HOME
  }
  return `${url.pathname}${url.search}`
}

/** A page's `?name=value`, which Next gives as a string, a list or nothing. */
export function firstValue(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

/** Why the visitor is being sent to sign in, so the page can say so. */
export type SignInReason = 'ended' | 'signed-out' | 'password-changed'

export function loginHref(next?: string, reason?: SignInReason): string {
  const query = new URLSearchParams()
  const target = safeNextPath(next)
  if (target !== PORTAL_HOME) query.set('next', target)
  if (reason) query.set('reason', reason)
  const text = query.toString()
  return text ? `${PORTAL_LOGIN}?${text}` : PORTAL_LOGIN
}
