import { NextRequest, NextResponse } from 'next/server'

import { resolveAuthenticatedTenantAdmin } from '@/lib/brain/admin-auth'
import { mintCrossProductJwt } from '@/lib/brain/cross-product-jwt'
import { getQuarantineItem } from '@/lib/brain/graphEnrichmentClient'

export const runtime = 'nodejs'

/**
 * GET /api/graph-quarantine/[tenantId]/[id]
 *
 * The single-item sibling of `app/api/graph-quarantine/[tenantId]/route.ts` — same admin
 * check, same short-lived service JWT, one entry instead of the whole queue. Backs the
 * review page's detail panel.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  const { tenantId, id } = await context.params

  const admin = await resolveAuthenticatedTenantAdmin(request, tenantId)
  if (!admin) {
    return NextResponse.json(
      { success: false, message: 'Sign in as an administrator of this organisation to review quarantined entries.' },
      { status: 403 },
    )
  }

  try {
    const token = await mintCrossProductJwt({ tenantId, onBehalfOf: admin.name })
    const item = await getQuarantineItem(tenantId, id, token)
    return NextResponse.json({ success: true, data: item })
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
