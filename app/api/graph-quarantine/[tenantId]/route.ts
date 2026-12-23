import { NextRequest, NextResponse } from 'next/server'

import { resolveAuthenticatedTenantAdmin } from '@/lib/brain/admin-auth'
import { mintCrossProductJwt } from '@/lib/brain/cross-product-jwt'
import { listQuarantine } from '@/lib/brain/graphEnrichmentClient'

export const runtime = 'nodejs'

/**
 * GET /api/graph-quarantine/[tenantId]
 *
 * Server-side proxy onto hpbrain_backend's Enrichment Engine quarantine queue
 * (`GET /api/v1/graph/{tenantId}/quarantine`). This route — and its siblings under
 * `app/api/graph-quarantine/**` — exists so the browser never sees EB's shared
 * cross-product secret: the caller's OWN session is verified here first, and a
 * short-lived (60s) service JWT is minted on THEIR behalf for the one downstream call.
 * See `lib/brain/admin-auth.ts` and `lib/brain/cross-product-jwt.ts`.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await context.params

  const admin = await resolveAuthenticatedTenantAdmin(request, tenantId)
  if (!admin) {
    return NextResponse.json(
      { success: false, message: 'Sign in as an administrator of this organisation to review quarantined entries.' },
      { status: 403 },
    )
  }

  try {
    const token = await mintCrossProductJwt({ tenantId, onBehalfOf: admin.name })
    const items = await listQuarantine(tenantId, token)
    return NextResponse.json({ success: true, data: items })
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'The Enrichment Engine could not be reached.',
      },
      { status: 502 },
    )
  }
}
