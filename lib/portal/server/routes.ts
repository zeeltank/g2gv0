/**
 * Every portal API call the browser may make (CONTRACT.md section 5). Anything else is refused here, so the
 * proxy can never be steered at another part of the backend.
 */
export interface PortalRoute {
  method: 'GET' | 'POST'
  pattern: RegExp
  /** false only for the sign-in screens: no session is sent, and a 401 is an answer rather than an ended session. */
  signedIn: boolean
  kind: 'data' | 'upload' | 'download'
  /** The answer may carry a new session token, which belongs in the cookie. */
  startsSession?: boolean
  /** Sign out: the cookie goes whatever the backend answers. */
  endsSession?: boolean
  /** A changed password ends every session, this one included; a refused change ends none. */
  endsSessionOnSuccess?: boolean
  /** The portal page a failed download returns to. */
  back?: (match: RegExpExecArray) => string
}

const ID = '([A-Za-z0-9_-]{1,64})'
const path = (pattern: string) => new RegExp(`^${pattern.replace(/:id/g, ID)}$`)

const open = (method: PortalRoute['method'], pattern: string, extra: Partial<PortalRoute> = {}): PortalRoute => ({
  method, pattern: path(pattern), signedIn: false, kind: 'data', ...extra,
})
const signed = (method: PortalRoute['method'], pattern: string, extra: Partial<PortalRoute> = {}): PortalRoute => ({
  method, pattern: path(pattern), signedIn: true, kind: 'data', ...extra,
})

export const PORTAL_ROUTES: PortalRoute[] = [
  open('POST', 'auth/login', { startsSession: true }),
  open('POST', 'auth/choose', { startsSession: true }),
  open('GET', 'auth/activation'),
  open('POST', 'auth/activate', { startsSession: true }),
  open('POST', 'auth/forgot'),
  signed('POST', 'auth/logout', { endsSession: true }),
  signed('POST', 'auth/password', { endsSessionOnSuccess: true }),
  signed('GET', 'me'),
  signed('GET', 'dashboard'),
  signed('GET', 'products'),
  signed('GET', 'products/:id'),
  signed('GET', 'updates'),
  signed('GET', 'tickets'),
  signed('POST', 'tickets', { kind: 'upload' }),
  signed('GET', 'tickets/:id'),
  signed('POST', 'tickets/:id/replies', { kind: 'upload' }),
  signed('GET', 'tickets/:id/files/:id', { kind: 'download', back: (m) => `/portal/support/${m[1]}` }),
  signed('GET', 'quotes'),
  signed('GET', 'quotes/:id'),
  signed('GET', 'quotes/:id/pdf', { kind: 'download', back: (m) => `/portal/billing/quotes/${m[1]}` }),
  signed('GET', 'invoices'),
  signed('GET', 'invoices/:id'),
  signed('GET', 'invoices/:id/pdf', { kind: 'download', back: (m) => `/portal/billing/invoices/${m[1]}` }),
  signed('GET', 'faqs'),
]

export function findPortalRoute(method: string, requested: string): { route: PortalRoute; match: RegExpExecArray } | null {
  for (const route of PORTAL_ROUTES) {
    if (route.method !== method) continue
    const match = route.pattern.exec(requested)
    if (match) return { route, match }
  }
  return null
}
