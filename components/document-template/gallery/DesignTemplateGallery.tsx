'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Award,
  Building2,
  ChevronLeft,
  CreditCard,
  FileText,
  GraduationCap,
  Loader2,
  Megaphone,
  Plus,
  Search,
  Sparkles,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';

import { TemplateThumbnail } from '@/components/document-template/gallery/TemplateThumbnail';
import { SAMPLE_TEMPLATES, type SampleTemplate } from '@/components/document-template/gallery/sampleTemplates';
import {
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  fetchTemplates,
  type TemplateSummary,
} from '@/app/document-templates/api';

/**
 * Template gallery, laid out like Canva's template browser:
 *   home      → search + one tile per category
 *   category  → "create blank" + every template in that category
 *   preview   → modal with "Customize this template" and "More like this"
 * Customizing opens the existing Craft.js designer on a private copy, so the
 * shared original is never edited by accident.
 */

interface CategoryMeta {
  label: string;
  singular: string;
  icon: LucideIcon;
  tint: string;
}

const CATEGORIES: Record<string, CategoryMeta> = {
  certificate: { label: 'Certificates', singular: 'Certificate', icon: Award, tint: 'from-violet-100 to-fuchsia-100' },
  id_card: { label: 'ID cards', singular: 'ID card', icon: CreditCard, tint: 'from-sky-100 to-indigo-100' },
  fees: { label: 'Fee documents', singular: 'Fee document', icon: Wallet, tint: 'from-emerald-100 to-teal-100' },
  admission: { label: 'Admission documents', singular: 'Admission document', icon: GraduationCap, tint: 'from-amber-100 to-orange-100' },
  exam: { label: 'Exam documents', singular: 'Exam document', icon: FileText, tint: 'from-rose-100 to-pink-100' },
  circular: { label: 'Circulars', singular: 'Circular', icon: Megaphone, tint: 'from-cyan-100 to-blue-100' },
  ai: { label: 'AI templates', singular: 'AI template', icon: Sparkles, tint: 'from-purple-100 to-indigo-100' },
  general: { label: 'General', singular: 'Document', icon: Building2, tint: 'from-slate-100 to-slate-200' },
};

function categoryMeta(key: string): CategoryMeta {
  return CATEGORIES[key] ?? CATEGORIES.general;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Couldn't complete that action. Try again.";
}

/** A saved template, or a built-in sample (negative id) that is saved only when customized. */
type GalleryItem = TemplateSummary & { sample?: SampleTemplate };

export interface DesignTemplateGalleryProps {
  /** Categories this product offers; omitted = all of them. */
  categoryKeys?: string[];
  /** Where the designer lives; the template id (or `new`) is appended. */
  editorBase?: string;
  /** Optional PDF export — only products that can render a template server-side pass it. */
  onDownloadPdf?: (template: TemplateSummary) => Promise<void>;
}

function Note({ tone, children }: { tone: 'error' | 'muted'; children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p
      className={`rounded-xl border px-4 py-3 text-sm ${
        tone === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-200 bg-slate-50 text-slate-600'
      }`}
    >
      {children}
    </p>
  );
}

export function DesignTemplateGallery({ editorBase = '/document-templates', onDownloadPdf, categoryKeys }: DesignTemplateGalleryProps) {
  const router = useRouter();
  const [category, setCategory] = useState('');

  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState('');
  const [search, setSearch] = useState('');
  const [preview, setPreview] = useState<GalleryItem | null>(null);
  const [customizing, setCustomizing] = useState(false);

  // The library is per-school and small: load it once and filter locally.
  useEffect(() => {
    const controller = new AbortController();
    fetchTemplates({}, controller.signal)
      .then((result) => {
        setTemplates(result.templates.filter((t) => t.status !== 'archived'));
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setErrorText(errorMessage(error));
        setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const categoryEntries = useMemo(
    () => Object.entries(CATEGORIES).filter(([key]) => !categoryKeys || categoryKeys.includes(key)),
    [categoryKeys]
  );

  // Saved templates first, then the built-in samples for the categories on offer.
  const allItems = useMemo<GalleryItem[]>(() => {
    const keys = new Set(categoryEntries.map(([key]) => key));
    const samples: GalleryItem[] = SAMPLE_TEMPLATES.filter((s) => keys.has(s.category)).map((s, i) => ({
      id: -(i + 1),
      name: s.name,
      category: s.category,
      description: s.description,
      status: 'published',
      version: 1,
      updatedAt: '',
      sample: s,
    }));
    return [...templates.filter((t) => keys.has(t.category)), ...samples];
  }, [templates, categoryEntries]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of allItems) map[t.category] = (map[t.category] ?? 0) + 1;
    return map;
  }, [allItems]);

  const term = search.trim().toLowerCase();
  const searching = term.length > 0;

  const visible = useMemo(() => {
    return allItems.filter((t) => {
      if (category && t.category !== category) return false;
      if (!term) return true;
      return (
        t.name.toLowerCase().includes(term) ||
        t.description.toLowerCase().includes(term) ||
        categoryMeta(t.category).label.toLowerCase().includes(term)
      );
    });
  }, [allItems, category, term]);

  const goCategory = useCallback(
    (key: string) => {
      setSearch('');
      setCategory(key);
    },
    []
  );

  const customize = async (template: GalleryItem) => {
    setCustomizing(true);
    setErrorText('');
    try {
      // A sample is saved as the organisation's own draft on first customize.
      const copy = template.sample
        ? await createTemplate({
            name: template.sample.name,
            category: template.sample.category,
            description: template.sample.description,
            content: template.sample.content,
            status: 'draft',
          })
        : await duplicateTemplate(template.id);
      router.push(`${editorBase}/editor/${copy.id}`);
    } catch (error) {
      setErrorText(errorMessage(error));
      setCustomizing(false);
    }
  };

  const handleDelete = async (template: TemplateSummary) => {
    if (!window.confirm(`Delete “${template.name}”? This cannot be undone.`)) return;
    setCustomizing(true);
    try {
      await deleteTemplate(template.id);
      setTemplates((current) => current.filter((t) => t.id !== template.id));
      setPreview(null);
    } catch (error) {
      setErrorText(errorMessage(error));
    } finally {
      setCustomizing(false);
    }
  };

  const handlePdf = async (template: TemplateSummary) => {
    setCustomizing(true);
    try {
      await onDownloadPdf?.(template);
    } catch (error) {
      setErrorText(errorMessage(error));
    } finally {
      setCustomizing(false);
    }
  };

  const blankHref = `${editorBase}/editor/new${category ? `?category=${encodeURIComponent(category)}` : ''}`;
  const activeMeta = category ? categoryMeta(category) : null;
  const showHome = !category && !searching;

  const similar = preview
    ? allItems.filter((t) => t.category === preview.category && t.id !== preview.id).slice(0, 5)
    : [];

  return (
    <div className="pb-10">
      {/* Hero + search */}
      <section className="rounded-3xl bg-gradient-to-br from-teal-700 via-indigo-900 to-violet-900 px-6 py-10 text-center text-white shadow-lg">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">What will you design today?</h1>
        <p className="mt-2 text-sm text-white/70">
          One template library, shared by every product. Change a template here and it updates everywhere.
        </p>

        <div className="mx-auto mt-6 flex max-w-2xl items-center gap-3 rounded-full border border-white/20 bg-black/30 px-5 py-3 shadow-inner focus-within:border-white/50">
          <Search className="size-5 shrink-0 text-white/70" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search templates"
            aria-label="Search templates"
            className="w-full bg-transparent text-sm text-white outline-none placeholder:text-white/50"
          />
          {search ? (
            <button type="button" aria-label="Clear search" onClick={() => setSearch('')}>
              <X className="size-4 text-white/70" />
            </button>
          ) : null}
        </div>

        {/* Category chips once a category is open (Canva's filter row) */}
        {category ? (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => goCategory('')}
              aria-label="Clear category"
              className="rounded-full border border-white/30 bg-white/10 p-2 hover:bg-white/20"
            >
              <X className="size-4" />
            </button>
            <span className="rounded-full border border-white/40 bg-white/20 px-4 py-1.5 text-sm font-medium">
              {activeMeta?.label}
            </span>
          </div>
        ) : null}
      </section>

      <div className="mt-6 space-y-6">
        <Note tone="error">{errorText}</Note>

        {loading ? (
          <Note tone="muted">Loading templates…</Note>
        ) : showHome ? (
          <>
            <section>
              <h2 className="mb-3 text-xl font-semibold text-slate-900">Explore templates</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {categoryEntries.map(([key, meta]) => {
                  const Icon = meta.icon;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => goCategory(key)}
                      className={`flex h-24 items-center justify-between rounded-2xl bg-gradient-to-r ${meta.tint} px-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md`}
                    >
                      <span>
                        <span className="block font-semibold text-slate-900">{meta.label}</span>
                        <span className="text-xs text-slate-600">{counts[key] ?? 0} templates</span>
                      </span>
                      <Icon className="size-9 text-slate-700/70" />
                    </button>
                  );
                })}
              </div>
            </section>

            {allItems.length > 0 ? (
              <section>
                <h2 className="mb-3 text-xl font-semibold text-slate-900">Start from a design</h2>
                <TemplateGrid templates={allItems.slice(0, 8)} onOpen={setPreview} />
              </section>
            ) : null}
          </>
        ) : (
          <section>
            <div className="mb-3 flex items-center gap-3">
              {category ? (
                <button
                  type="button"
                  onClick={() => goCategory('')}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100"
                >
                  <ChevronLeft className="size-4" />
                  All categories
                </button>
              ) : null}
              <h2 className="text-xl font-semibold text-slate-900">
                {searching ? `Results for “${search.trim()}”` : activeMeta?.label}
              </h2>
            </div>

            {visible.length === 0 && searching ? (
              <Note tone="muted">No templates match your search. Try a different word, or clear the search.</Note>
            ) : (
              <TemplateGrid
                templates={visible}
                onOpen={setPreview}
                blank={
                  category
                    ? { label: `Create a blank ${activeMeta?.singular}`, onClick: () => router.push(blankHref) }
                    : undefined
                }
              />
            )}
          </section>
        )}
      </div>

      {/* Preview modal */}
      {preview ? (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label={preview.name}
          onClick={() => !customizing && setPreview(null)}
        >
          <div
            className="relative mx-auto max-w-5xl rounded-3xl bg-slate-900 p-6 text-white shadow-2xl sm:p-8"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close preview"
              disabled={customizing}
              onClick={() => setPreview(null)}
              className="absolute top-4 right-4 rounded-full bg-white/10 p-2 hover:bg-white/20"
            >
              <X className="size-5" />
            </button>

            <div className="grid gap-8 md:grid-cols-[minmax(0,360px)_1fr]">
              <div className="mx-auto w-full max-w-[360px] overflow-hidden rounded-xl shadow-xl">
                <TemplateThumbnail templateId={preview.id} content={preview.sample?.content} />
              </div>

              <div>
                <h3 className="pr-10 text-2xl font-semibold">{preview.name}</h3>
                <p className="mt-2 text-sm text-white/60">
                  {categoryMeta(preview.category).singular} (A4, Portrait) · 210 × 297 mm · Version {preview.version}
                </p>
                {preview.description ? (
                  <p className="mt-3 text-sm text-white/80">{preview.description}</p>
                ) : null}

                <div className="mt-6 space-y-3">
                  <button
                    type="button"
                    disabled={customizing}
                    onClick={() => void customize(preview)}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 font-semibold text-white transition hover:bg-violet-500 disabled:opacity-60"
                  >
                    {customizing ? <Loader2 className="size-4 animate-spin" /> : null}
                    Customize this template
                  </button>
                  <button
                    type="button"
                    disabled
                    title="Coming in the next step"
                    className="flex h-12 w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/20 text-white/50"
                  >
                    <Sparkles className="size-4" />
                    Edit with AI · coming soon
                  </button>
                  {preview.sample ? null : (
                  <button
                    type="button"
                    disabled={customizing}
                    onClick={() => router.push(`${editorBase}/editor/${preview.id}`)}
                    className="w-full text-center text-xs text-white/50 underline-offset-2 hover:text-white/80 hover:underline"
                  >
                    Edit the original template instead
                  </button>
                  )}
                  <div className="flex justify-center gap-4 text-xs text-white/50">
                    {onDownloadPdf && !preview.sample ? (
                      <button type="button" disabled={customizing} onClick={() => void handlePdf(preview)} className="hover:text-white/80">
                        Download PDF
                      </button>
                    ) : null}
                    {preview.sample ? null : (
                      <button type="button" disabled={customizing} onClick={() => void handleDelete(preview)} className="hover:text-red-300">
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {similar.length > 0 ? (
              <div className="mt-10">
                <h4 className="mb-3 text-lg font-semibold">More like this</h4>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
                  {similar.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      disabled={customizing}
                      onClick={() => setPreview(t)}
                      className="overflow-hidden rounded-lg border border-white/10 text-left transition hover:border-white/40"
                      title={t.name}
                    >
                      <TemplateThumbnail templateId={t.id} content={t.sample?.content} />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function TemplateGrid({
  templates,
  onOpen,
  blank,
}: {
  templates: GalleryItem[];
  onOpen: (template: GalleryItem) => void;
  blank?: { label: string; onClick: () => void };
}) {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
      {blank ? (
        <button
          type="button"
          onClick={blank.onClick}
          className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-sm font-medium text-slate-700 transition hover:border-violet-400 hover:bg-violet-50"
        >
          <Plus className="size-6" />
          {blank.label}
        </button>
      ) : null}
      {templates.map((template) => (
        <button
          key={template.id}
          type="button"
          onClick={() => onOpen(template)}
          className="group text-left"
          title={template.name}
        >
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition group-hover:-translate-y-0.5 group-hover:border-violet-300 group-hover:shadow-md">
            <div className="relative">
              <TemplateThumbnail templateId={template.id} content={template.sample?.content} />
              {template.sample ? (
                <span className="absolute top-2 left-2 rounded-full bg-violet-600/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                  Sample
                </span>
              ) : null}
            </div>
          </div>
          <p className="mt-2 truncate text-sm font-medium text-slate-800">{template.name}</p>
          <p className="text-xs text-slate-500">{categoryMeta(template.category).label}</p>
        </button>
      ))}
    </div>
  );
}
