'use client';

import { useParams } from 'next/navigation';

import { TemplateUse } from '@/components/document-template/use/TemplateUse';

export default function UseTemplatePage() {
  const params = useParams<{ templateId: string }>();
  return <TemplateUse templateId={params?.templateId ?? ''} />;
}
