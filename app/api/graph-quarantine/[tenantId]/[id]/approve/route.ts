import { NextRequest, NextResponse } from 'next/server'

import { resolveAuthenticatedTenantAdmin } from '@/lib/brain/admin-auth'
import { mintCrossProductJwt } from '@/lib/brain/cross-product-jwt'
import { approveQuarantine } from '@/lib/brain/graphEnrichmentClient'

export const runtime = 'nodejs'

interface ApproveBody {
  targetEntityId?: string
  notes?: string
}

/**
 * POST /api/graph-quarantine/[tenantId]/[id]/approve
 *
 * Merges a quarantined entry onto a real graph entity (`target_entity_id`). Same admin
 * check and short-lived service JWT as the rest of `app/api/graph-quarantine/**`.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tenantId: string; id: string }> },
) {
  const { tenantId, id } = await context.params

  const admin = await resolveAuthenticatedTenantAdmin(request, tenantId)
  if (!admin) {
    return NextResponse.json(
      { success: false, message: 'Sign in as an administrator of this organisation to approve quarantined entries.' },
      { status: 403 },
    )
  }

  const body = (await request.json().catch(() => null)) as ApproveBody | null
  const targetEntityId = body?.targetEntityId?.toString().trim()
  if (!targetEntityId) {
    return NextResponse.json(
      { success: false, message: 'targetEntityId is required to approve a quarantined entry.' },
      { status: 422 },
    )
  }

  try {
    const token = await mintCrossProductJwt({ tenantId, onBehalfOf: admin.name })
    const result = await approveQuarantine(tenantId, id, targetEntityId, body?.notes, token)
    return NextResponse.json({ success: true, data: result })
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
