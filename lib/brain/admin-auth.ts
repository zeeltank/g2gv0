import type { NextRequest } from 'next/server'
import { resolveApiBaseUrl } from '@/lib/api-config'
import { dbQuery } from '@/lib/mcp/server/datasource/mariadb'

export interface AuthenticatedTenantAdmin {
  userId: number
  tenantId: number
  /** First + last name, for the cross-product JWT's `on_behalf_of` claim — falls back to the account email, then a stable id, so EB's own audit log never reads "approved by (nothing)". */
  name: string
  email: string | null
}

/**
 * Resolves whether the caller is an authenticated ADMINISTRATOR of `tenantId` specifically.
 *
 * Mirrors `lib/crm/request-auth.ts`'s `resolveAuthenticatedTenant` — the only other place in
 * this app that checks a bearer token from inside a Route Handler before calling out to
 * something else. The token is verified by Laravel's own `/account/me` (the authority every
 * other endpoint trusts), not by reading a token table from here, because the API that issued
 * the token is not necessarily backed by the database this process queries directly. The
 * tenant and admin flag are then read from the verified user's own `tbluser` row — the same
 * table `resolveAuthenticatedTenant` reads `sub_institute_id` from, and the same `is_admin`
 * column `services/auth/index.ts`'s `LaravelLoginUser` already models from a login response.
 *
 * Unlike that helper, this ALSO requires the resolved tenant to equal the tenant the caller is
 * asking to act on (`tenantId`, taken from the route's own `[tenantId]` segment): an
 * administrator of tenant 7 must not be able to approve or reject tenant 9's quarantine queue,
 * or read tenant 9's graph health proposals, just by changing the URL.
 *
 * Returns null when the token is missing/rejected, the owner has no tenant, the owner is not
 * an administrator, or the owner's own tenant does not match `tenantId` — callers answer every
 * one of those the same way (403), so none of this is distinguished in the return value.
 */
export async function resolveAuthenticatedTenantAdmin(
  request: NextRequest,
  tenantId: string,
): Promise<AuthenticatedTenantAdmin | null> {
  const authorization = request.headers.get('authorization') || ''
  if (!/^Bearer\s+\S+/i.test(authorization)) return null

  let response: Response
  try {
    response = await fetch(`${resolveApiBaseUrl()}/account/me`, {
      cache: 'no-store',
      headers: { Accept: 'application/json', Authorization: authorization },
    })
  } catch {
    return null
  }
  if (!response.ok) return null

  const body = await response.json().catch(() => null)
  const userId = Number(body?.data?.profile?.id)
  if (!Number.isInteger(userId) || userId <= 0) return null

  const rows = await dbQuery<
    Array<{
      sub_institute_id: number | null
      is_admin: number | null
      first_name: string | null
      last_name: string | null
      email: string | null
    }>
  >('SELECT sub_institute_id, is_admin, first_name, last_name, email FROM tbluser WHERE id = ? LIMIT 1', [userId])

  const row = rows?.[0]
  const resolvedTenantId = Number(row?.sub_institute_id ?? 0)
  const isAdmin = Number(row?.is_admin ?? 0) === 1

  if (resolvedTenantId <= 0 || !isAdmin) return null
  if (String(resolvedTenantId) !== String(tenantId).trim()) return null

  const profileEmail = typeof body?.data?.profile?.email === 'string' ? body.data.profile.email : null
  const name =
    `${row?.first_name ?? ''} ${row?.last_name ?? ''}`.trim() || row?.email || profileEmail || `user:${userId}`

  return { userId, tenantId: resolvedTenantId, name, email: row?.email ?? profileEmail }
}
