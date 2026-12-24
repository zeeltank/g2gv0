'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Editor, Frame } from '@craftjs/core';
import { ArrowLeft, FileDown, Loader2, Pencil, Search, User } from 'lucide-react';

import { TextBlock } from '@/components/document-template/blocks/TextBlock';
import { ImageBlock } from '@/components/document-template/blocks/ImageBlock';
import { ContainerBlock } from '@/components/document-template/blocks/ContainerBlock';
import { A4PageBlock } from '@/components/document-template/blocks/A4PageBlock';
import { DocumentContainer } from '@/components/document-template/blocks/DocumentContainer';
import { ButtonBlock } from '@/components/document-template/blocks/ButtonBlock';
import { DividerBlock } from '@/components/document-template/blocks/DividerBlock';
import { GridBlock } from '@/components/document-template/blocks/GridBlock';
import { ShapeBlock } from '@/components/document-template/blocks/ShapeBlock';
import { TableBlock } from '@/components/document-template/blocks/TableBlock';
import { DrawingBlock } from '@/components/document-template/blocks/DrawingBlock';
import { LineBlock } from '@/components/document-template/blocks/LineBlock';
import { normalizeTemplateDocument } from '@/components/document-template/editor/utils/documentModel';
import { applyMergeValues, findUnknownTokens } from '@/components/document-template/merge';
import {
  RECORD_LABEL,
  fetchMergeData,
  fetchTemplate,
  searchPreviewStudents,
  type PreviewStudent,
  type TemplateDetail,
} from '@/app/document-templates/api';

const RESOLVER = {
  TextBlock, ImageBlock, ContainerBlock, A4PageBlock, DocumentContainer,
  ButtonBlock, DividerBlock, GridBlock, ShapeBlock, TableBlock, DrawingBlock, LineBlock,
};

/**
 * "Use this template": pick who the document is for, see it filled in with that
 * record's data, and download it. This is a view — the saved template itself is
 * never changed here; "Edit design" opens the designer for that.
 */
export function TemplateUse({ templateId }: { templateId: string }) {
  const [template, setTemplate] = useState<TemplateDetail | null>(null);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [people, setPeople] = useState<PreviewStudent[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(true);
  const [person, setPerson] = useState<PreviewStudent | null>(null);
  const [values, setValues] = useState<Record<string, string> | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetchTemplate(templateId, controller.signal)
      .then(setTemplate)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "Couldn't open this template.");
      });
    return () => controller.abort();
  }, [templateId]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setPeopleLoading(true);
      searchPreviewStudents(search, controller.signal)
        .then((result) => {
          setPeople(result);
          setPeopleLoading(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setPeople([]);
            setPeopleLoading(false);
          }
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search]);

  // Organisation-level tokens (name, address, date…) fill even before anyone is picked.
  useEffect(() => {
    let cancelled = false;
    setValues(null);
    fetchMergeData({ studentId: person ? String(person.id) : '' })
      .then((result) => !cancelled && setValues(result))
      .catch(() => !cancelled && setValues({}));
    return () => {
      cancelled = true;
    };
  }, [person]);

  const base = useMemo(() => (template ? normalizeTemplateDocument(template.content) : null), [template]);
  const merged = useMemo(() => (base && values ? applyMergeValues(base, values) : null), [base, values]);
  const unfilled = useMemo(() => (base && values ? findUnknownTokens(base, values) : []), [base, values]);

  const download = async () => {
    const element = document.getElementById('use-canvas');
    if (!element || !template) return;
    setExporting(true);
    setExportError('');
    try {
      const [{ default: html2canvas }, { default: JsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')]);
      const pages = Array.from(element.querySelectorAll('[data-craft-node="A4PageBlock"]'));
      const pdf = new JsPDF('p', 'mm', 'a4');
      for (let i = 0; i < pages.length; i += 1) {
        const canvas = await html2canvas(pages[i] as HTMLElement, {
          scale: 3, useCORS: true, allowTaint: true, logging: false, backgroundColor: '#ffffff',
        });
        if (i > 0) pdf.addPage();
        pdf.addImage(canvas.toDataURL('image/jpeg', 1), 'JPEG', 0, 0, 210, 297);
      }
      const who = person ? `_${person.name}` : '';
      pdf.save(`${template.name}${who}`.replace(/[^a-z0-9]+/gi, '_').toLowerCase() + '.pdf');
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Export failed. Try again.');
    } finally {
      setExporting(false);
    }
  };

  if (loadError) {
    return <p className="m-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{loadError}</p>;
  }

  return (
    <div className="flex h-screen flex-col bg-muted">
      <header className="flex items-center justify-between gap-4 border-b border-border bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/document-templates" className="rounded-lg p-2 text-muted-foreground hover:bg-muted" aria-label="Back to templates">
            <ArrowLeft className="size-4" />
          </Link>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">{template?.name ?? 'Loading…'}</p>
            <p className="text-xs text-muted-foreground">Use this template</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/document-templates/editor/${templateId}`}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm text-foreground/80 hover:bg-muted"
          >
            <Pencil className="size-4" />
            Edit design
          </Link>
          <button
            type="button"
            onClick={() => void download()}
            disabled={exporting || !merged}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
          >
            {exporting ? <Loader2 className="size-4 animate-spin" /> : <FileDown className="size-4" />}
            Download PDF
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <aside className="flex w-80 shrink-0 flex-col border-r border-border bg-white">
          <div className="border-b border-border p-4">
            <p className="text-sm font-semibold text-foreground">Fill this document for</p>
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground/70" />
              <input
                data-no-ai-assist
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={`Search ${RECORD_LABEL}s`}
                className="h-10 w-full rounded-lg border border-border bg-muted pr-3 pl-9 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2">
            <button
              type="button"
              onClick={() => setPerson(null)}
              className={`mb-1 w-full rounded-lg px-3 py-2 text-left text-sm ${!person ? 'bg-blue-50 text-primary' : 'text-muted-foreground hover:bg-muted'}`}
            >
              No {RECORD_LABEL} — show placeholders
            </button>
            {peopleLoading ? (
              <p className="p-3 text-sm text-muted-foreground">Loading…</p>
            ) : people.length === 0 ? (
              <p className="p-3 text-sm text-muted-foreground">No {RECORD_LABEL}s found.</p>
            ) : (
              people.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setPerson(entry)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${
                    person?.id === entry.id ? 'bg-blue-50' : 'hover:bg-muted'
                  }`}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <User className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">{entry.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[entry.admissionId, entry.standard, entry.division].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>

          {unfilled.length > 0 ? (
            <p className="border-t border-border p-3 text-xs text-amber-700">
              Not filled by any {RECORD_LABEL} data: {unfilled.map((t) => `{{${t}}}`).join(', ')}
            </p>
          ) : null}
          {exportError ? <p className="border-t border-border p-3 text-xs text-red-700">{exportError}</p> : null}
        </aside>

        <main className="flex-1 overflow-auto p-6">
          {merged ? (
            <div id="use-canvas" className="mx-auto w-[794px] [&_[data-html2canvas-ignore]]:hidden">
              <Editor resolver={RESOLVER} enabled={false}>
                <Frame key={person?.id ?? 'none'} data={merged} />
              </Editor>
            </div>
          ) : (
            <p className="text-center text-sm text-muted-foreground">Preparing your document…</p>
          )}
        </main>
      </div>
    </div>
  );
}
