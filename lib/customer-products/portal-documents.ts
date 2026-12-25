/**
 * Whether a customer can see a quote or an invoice in their portal. The server's own rule (hp_erp `PortalDocuments`): the document belongs to their organisation
 * and has one of these stages; in the portal only contacts allowed to see billing see documents.
 */

export type PortalDocumentKind = 'quote' | 'invoice'

export const PORTAL_STAGES: Record<PortalDocumentKind, readonly string[]> = {
  quote: ['Sent', 'Accepted', 'Rejected', 'Revised', 'Expired'],
  invoice: ['Sent', 'Paid', 'Credit Invoice'],
}

export function portalDocumentAnswer(kind: PortalDocumentKind, stage: string | null | undefined, organizationId: string | null | undefined): { visible: boolean; text: string } {
  const word = kind === 'quote' ? 'quote' : 'invoice'
  if (!organizationId) return { visible: false, text: `The customer cannot see this ${word} in their portal: it has no organisation.` }
  if (stage && PORTAL_STAGES[kind].includes(stage)) return { visible: true, text: `The customer can see this ${word} in their portal (contacts with billing access).` }
  const stages = PORTAL_STAGES[kind]
  const shownAt = `${stages.slice(0, -1).join(', ')} or ${stages[stages.length - 1]}`
  const why = stage ? `its stage is ${stage}` : 'it has no stage'
  return { visible: false, text: `The customer cannot see this ${word} in their portal: ${why}. They see it once it is ${shownAt}.` }
}
