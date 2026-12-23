import { SignJWT } from 'jose'

/**
 * Mints the short-lived service JWT hpbrain_backend's Enrichment Engine accepts in place of
 * one of its own users' Sanctum tokens.
 *
 * SERVER-SIDE ONLY. This must never be imported from a `'use client'` module or sent to the
 * browser: `HPBRAIN_CROSS_PRODUCT_JWT_SECRET` is the one shared cross-product secret (the
 * SAME value as hpbrain_backend's own `CROSS_PRODUCT_JWT_SECRETS`), and leaking it would let
 * any signed-in G2G user mint their own admin token for EB. The Route Handlers under
 * `app/api/graph-quarantine/**` are the only callers: they verify the real caller themselves
 * (see `lib/brain/admin-auth.ts`) and mint one of these per request, good for 60 seconds,
 * purely to make the one downstream call.
 */

const ALG = 'HS256'
const EXPIRY = '60s'

function secretKey(): Uint8Array {
  const secret = process.env.HPBRAIN_CROSS_PRODUCT_JWT_SECRET
  if (!secret) {
    throw new Error(
      'HPBRAIN_CROSS_PRODUCT_JWT_SECRET is not set. Copy it character-for-character from ' +
        "hpbrain_backend's own .env CROSS_PRODUCT_JWT_SECRETS value into this repo's " +
        '.env.local — a different value signs tokens EB will reject.',
    )
  }
  return new TextEncoder().encode(secret)
}

export interface CrossProductJwtClaims {
  tenantId: string
  /** The acting administrator's own name or email — never their raw numeric id, so EB's audit trail reads "approved by Priya Shah", not "approved by 48". */
  onBehalfOf: string
}

export async function mintCrossProductJwt({ tenantId, onBehalfOf }: CrossProductJwtClaims): Promise<string> {
  return new SignJWT({
    is_service: true,
    iss: 'G2G',
    tenant_id: tenantId,
    on_behalf_of: onBehalfOf,
  })
    .setProtectedHeader({ alg: ALG })
    .setIssuedAt()
    .setExpirationTime(EXPIRY)
    .sign(secretKey())
}
