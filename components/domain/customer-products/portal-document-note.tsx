/** Says on a quote or an invoice whether the customer can see it in their portal, and why not. */

import { Eye, EyeOff } from 'lucide-react'
import { portalDocumentAnswer, type PortalDocumentKind } from '@/lib/customer-products/portal-documents'

export function PortalDocumentNote({ kind, stage, organizationId }: { kind: PortalDocumentKind; stage: string | null; organizationId: string | null }) {
  const { visible, text } = portalDocumentAnswer(kind, stage, organizationId)
  const Icon = visible ? Eye : EyeOff
  return (
    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
      <Icon className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </p>
  )
}
