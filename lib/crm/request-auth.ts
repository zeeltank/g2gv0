import { resolveApiBaseUrl } from '@/lib/api-config'
import { dbQuery } from '@/lib/mcp/server/datasource/mariadb'

export interface AuthenticatedTenant {
  userId: number
  tenantId: number
  /** The caller's role key as the Laravel API reports it (`administrator`, `employee` ...), or null when it did not say. Never read from the request. */
  role: string | null
}

/**
 * Resolves who is calling, for Next routes that read the CRM tables directly and for the AI routes that must not believe the request about who is asking.
 *
 * The token is checked by the Laravel API itself (`/account/me`), the same authority every other
 * endpoint uses, rather than by reading its token table from here: the API that issued the token
 * is not necessarily backed by the database this process queries. The tenant is then the verified
 * user's own organisation: the `sub_institute_id` of the profile `/account/me` returns, or, from a
 * back end that does not send it yet, the verified user's own `tbluser.sub_institute_id`, the rule
 * `ResolvesApiIdentity` applies on the Laravel side.
 *
 * Anything the browser puts in the request body (`sub_institute_id`, `user_id`, `role`) is ignored, so a
 * caller cannot send, read or log against another organisation.
 *
 * Returns null when the token is missing, rejected, or its owner has no tenant.
 *
 * Takes anything with `headers` (a Request, a NextRequest) so the AI routes, which receive a plain Request, can use it.
 */
export async function resolveAuthenticatedTenant(request: { headers: Headers }): Promise<AuthenticatedTenant | null> {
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

  let tenantId = Number(body?.data?.profile?.sub_institute_id)
  if (!Number.isInteger(tenantId) || tenantId <= 0) {
    const rows = await dbQuery<Array<{ sub_institute_id: number | null }>>(
      'SELECT sub_institute_id FROM tbluser WHERE id = ? LIMIT 1',
      [userId],
    )
    tenantId = Number(rows?.[0]?.sub_institute_id ?? 0)
  }
  if (!(tenantId > 0)) return null

  const role = typeof body?.data?.role === 'string' && body.data.role !== '' ? body.data.role : null

  return { userId, tenantId, role }
}
