import type { NextRequest } from 'next/server'
import { forwardPortalRequest } from '@/lib/portal/server/forward'

/*
 * The only address the Customer Portal's pages call. The rules (which calls are allowed, the session cookie,
 * the Origin check, files) are in lib/portal/server.
 */
export const runtime = 'nodejs'

type Context = { params: Promise<{ path: string[] }> }

export async function GET(request: NextRequest, context: Context) {
  const { path } = await context.params
  return forwardPortalRequest(request, path)
}

export async function POST(request: NextRequest, context: Context) {
  const { path } = await context.params
  return forwardPortalRequest(request, path)
}
