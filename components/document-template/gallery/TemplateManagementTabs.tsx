'use client';

import { useState, type ReactNode } from 'react';

import { DesignTemplateGallery } from '@/components/document-template/gallery/DesignTemplateGallery';

/**
 * Template Management has two kinds of template: the AI prompt/report templates it
 * always had, and the visual design templates (certificates, ID cards, letters…).
 * One screen, one menu entry — the tab only chooses which library is shown.
 * Identical in LMS K-12 and G2G; each reads its own backend through its own
 * `@/app/document-templates/api`.
 */
export function TemplateManagementTabs({
  aiTemplates,
  onDownloadPdf,
  categoryKeys,
  defaultTab = 'ai',
}: {
  aiTemplates: ReactNode;
  /** Design categories this product offers; omitted = all. */
  categoryKeys?: string[];
  defaultTab?: 'ai' | 'design';
  onDownloadPdf?: Parameters<typeof DesignTemplateGallery>[0]['onDownloadPdf'];
}) {
  const [tab, setTab] = useState<'ai' | 'design'>(defaultTab);

  const tabClass = (active: boolean) =>
    `rounded-full px-4 py-1.5 text-sm font-medium transition ${
      active ? 'bg-violet-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
    }`;

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Template type" className="inline-flex gap-1 rounded-full border border-slate-200 bg-white p-1">
        <button type="button" role="tab" aria-selected={tab === 'ai'} className={tabClass(tab === 'ai')} onClick={() => setTab('ai')}>
          AI templates
        </button>
        <button type="button" role="tab" aria-selected={tab === 'design'} className={tabClass(tab === 'design')} onClick={() => setTab('design')}>
          Design templates
        </button>
      </div>

      {tab === 'ai' ? aiTemplates : <DesignTemplateGallery onDownloadPdf={onDownloadPdf} categoryKeys={categoryKeys} />}
    </div>
  );
}
