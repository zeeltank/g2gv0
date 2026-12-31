'use client'

import { useParams } from 'next/navigation'

import { EmailTemplateEditor } from '@/components/document-template/email/EmailTemplateEditor'

/** One e-mail template of Template Management (`/document-templates/email/{id}`, or `new`). */
export default function EmailTemplatePage() {
  const params = useParams<{ templateId: string }>()
  return <EmailTemplateEditor templateId={params?.templateId ?? ''} />
}
