import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { isPortalPath, loginHref, PORTAL_PUBLIC_PAGES, PORTAL_SESSION_COOKIE } from '@/lib/portal/paths'

// Routes that require authentication
const protectedRoutes = ['/dashboard', '/organization', '/profile', '/settings', '/module']

// Routes that should redirect to dashboard if authenticated
const authRoutes = ['/login']

/*
 * The Customer Portal (/portal) has its own visitors and its own session: nothing about an employee's sign-in
 * applies there. Without a portal session only sign-in and activation open. This is a first door only; the
 * backend checks the session on every call. The headers keep these pages out of search engines and frames.
 */
function portalProxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const open = PORTAL_PUBLIC_PAGES.includes(pathname) || request.cookies.has(PORTAL_SESSION_COOKIE)
  const response = open
    ? NextResponse.next()
    : NextResponse.redirect(new URL(loginHref(`${pathname}${search}`), request.url))
  response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  response.headers.set('X-Frame-Options', 'SAMEORIGIN')
  response.headers.set('Referrer-Policy', 'same-origin')
  return response
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (isPortalPath(pathname)) return portalProxy(request)

  // Check if user is authenticated (mock auth using localStorage cookie check)
  // Note: Since auth is client-side, we use a cookie set by the auth provider
  const isAuthenticated = request.cookies.has('gtg-session')
  const isAuthRoute = authRoutes.some((route) => pathname.startsWith(route))
  const isProtectedRoute = protectedRoutes.some((route) => pathname.startsWith(route))



  // Redirect unauthenticated users to login for protected routes
  if (!isAuthenticated && isProtectedRoute) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('redirect', pathname)
    return NextResponse.redirect(loginUrl)
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     * - api routes
     */
    '/((?!_next/static|_next/image|favicon.ico|public|api).*)',
  ],
}
