'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Award,
  Building2,
  Check,
  ChevronLeft,
  CreditCard,
  FileOutput,
  FileText,
  GraduationCap,
  Loader2,
  Mail,
  Megaphone,
  Plus,
  Search,
  Sparkles,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';

import { TemplateThumbnail } from '@/components/document-template/gallery/TemplateThumbnail';
import { EmailThumbnail } from '@/components/document-template/email/EmailThumbnail';
import {
  AI_EDIT_AVAILABLE,
  RECORD_LABEL,
  aiEditTemplate,
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  fetchEmailPreviews,
  fetchTemplate,
  fetchTemplates,
  setEmailTemplateInUse,
  type EmailPreviews,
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
  certificate: { label: 'Certificates', singular: 'Certificate', icon: Award, tint: 'from-primary/10 to-primary/5' },
  id_card: { label: 'ID cards', singular: 'ID card', icon: CreditCard, tint: 'from-emerald-500/15 to-emerald-500/5' },
  fees: { label: 'Fee documents', singular: 'Fee document', icon: Wallet, tint: 'from-emerald-500/15 to-emerald-500/5' },
  admission: { label: 'Admission documents', singular: 'Admission document', icon: GraduationCap, tint: 'from-emerald-500/15 to-emerald-500/5' },
  exam: { label: 'Exam documents', singular: 'Exam document', icon: FileText, tint: 'from-primary/10 to-primary/5' },
  circular: { label: 'Circulars', singular: 'Circular', icon: Megaphone, tint: 'from-primary/10 to-primary/5' },
  ai: { label: 'AI templates', singular: 'AI template', icon: Sparkles, tint: 'from-primary/10 to-primary/5' },
  general: { label: 'General', singular: 'Document', icon: Building2, tint: 'from-muted to-muted/50' },
  // 31 Dec 2026: the look of the organisation's outreach e-mail. Its templates are drawn by the server as the e-mail itself, and are edited on their own page (`${editorBase}/email/[id]`), not in the A4 designer.
  email: { label: 'Email templates', singular: 'Email template', icon: Mail, tint: 'from-primary/10 to-primary/5' },
};

function categoryMeta(key: string): CategoryMeta {
  return CATEGORIES[key] ?? CATEGORIES.general;
}

const isEmail = (template: { category: string }) => template.category === 'email';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Couldn't complete that action. Try again.";
}

/** A template of the organisation's, or a ready-made sample (`isSample`) served by the backend. */
type GalleryItem = TemplateSummary;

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
        tone === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-border bg-muted text-muted-foreground'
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
  const [aiText, setAiText] = useState('');
  const [notice, setNotice] = useState('');
  // E-mail templates are shown as the e-mail itself; the server builds each picture with the organisation's own logo and name. Without them the cards show a placeholder.
  const [emailInfo, setEmailInfo] = useState<EmailPreviews | null>(null);
  const [inUseId, setInUseId] = useState<number | null>(null);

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

  const offersEmail = !categoryKeys || categoryKeys.includes('email');
  useEffect(() => {
    if (!offersEmail) return;
    let live = true;
    fetchEmailPreviews()
      .then((info) => {
        if (!live) return;
        setEmailInfo(info);
        setInUseId(info.inUseTemplateId);
      })
      .catch(() => {
        /* the cards keep their placeholder; everything else works without the pictures */
      });
    return () => {
      live = false;
    };
  }, [offersEmail]);

  const categoryEntries = useMemo(
    () => Object.entries(CATEGORIES).filter(([key]) => !categoryKeys || categoryKeys.includes(key)),
    [categoryKeys]
  );

  // The backend returns the organisation's own templates and the ready-made samples together;
  // the organisation's own come first.
  const allItems = useMemo<GalleryItem[]>(() => {
    const keys = new Set(categoryEntries.map(([key]) => key));
    const inScope = templates.filter((t) => keys.has(t.category));
    return [...inScope.filter((t) => !t.isSample), ...inScope.filter((t) => t.isSample)];
  }, [templates, categoryEntries]);

  const yours = useMemo(() => allItems.filter((t) => !t.isSample), [allItems]);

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

  const customize = async (template: GalleryItem, instruction = '') => {
    setCustomizing(true);
    setErrorText('');
    try {
      let copy: { id: number };
      if (instruction) {
        // "Make this template yours with AI": the AI edits the source first, and only a
        // successful result is saved — a refused or failed edit creates nothing.
        const source = (await fetchTemplate(template.id)).content;
        const edited = await aiEditTemplate(instruction, source);
        copy = await createTemplate({
          name: template.name,
          category: template.category,
          description: template.description,
          content: edited.content,
          status: 'draft',
        });
      } else {
        // Copying a sample (or your own template) saves a private copy for the organisation.
        copy = await duplicateTemplate(template.id);
      }
      router.push(isEmail(template) ? `${editorBase}/email/${copy.id}` : `${editorBase}/editor/${copy.id}`);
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
      if (inUseId === template.id) setInUseId(null);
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

  /** A certificate is filled for a person; an e-mail template is chosen as the look of the organisation's Outreach e-mail (null: back to the default look). */
  const chooseForOutreach = async (template: GalleryItem | null) => {
    setCustomizing(true);
    setErrorText('');
    setNotice('');
    try {
      const chosen = await setEmailTemplateInUse(template ? template.id : null);
      setInUseId(chosen);
      setNotice(template ? `“${template.name}” is now the look of your Outreach emails.` : 'Your Outreach emails are back to the default look.');
    } catch (error) {
      setErrorText(errorMessage(error));
    } finally {
      setCustomizing(false);
    }
  };

  const chooseTemplate = (template: GalleryItem) => {
    if (isEmail(template)) {
      void chooseForOutreach(template);
      return;
    }
    router.push(`${editorBase}/use/${template.id}`);
  };

  const thumbnail = (template: GalleryItem) =>
    isEmail(template) ? <EmailThumbnail html={emailInfo?.previews[template.id]} /> : <TemplateThumbnail templateId={template.id} />;

  const blankHref =
    category === 'email'
      ? `${editorBase}/email/new`
      : `${editorBase}/editor/new${category ? `?category=${encodeURIComponent(category)}` : ''}`;
  const activeMeta = category ? categoryMeta(category) : null;
  const showHome = !category && !searching;

  const similar = preview
    ? allItems.filter((t) => t.category === preview.category && t.id !== preview.id).slice(0, 5)
    : [];

  return (
    <div className="pb-10">
      {/* Hero + search */}
      <section className="rounded-3xl bg-gradient-to-br from-brand-navy to-brand-navy-light px-6 py-10 text-center text-white shadow-lg">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">What will you design today?</h1>
        <p className="mt-2 text-sm text-white/70">
          Pick a design, make it yours, and use it for every document your organisation issues.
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
        <Note tone="muted">{notice}</Note>

        {loading ? (
          <Note tone="muted">Loading templates…</Note>
        ) : showHome ? (
          <>
            <section>
              <h2 className="mb-3 text-xl font-semibold text-foreground">Explore templates</h2>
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
                        <span className="block font-semibold text-foreground">{meta.label}</span>
                        <span className="text-xs text-muted-foreground">{counts[key] ?? 0} templates</span>
                      </span>
                      <Icon className="size-9 text-foreground/80/70" />
                    </button>
                  );
                })}
              </div>
            </section>

            <section>
              <h2 className="mb-1 text-xl font-semibold text-foreground">Your templates</h2>
              <p className="mb-3 text-sm text-muted-foreground">
                Designs you have saved. Press Use to fill one with a {RECORD_LABEL}&apos;s details and download it.
              </p>
              {yours.length > 0 ? (
                <TemplateGrid templates={yours.slice(0, 8)} onOpen={setPreview} onUse={chooseTemplate} thumbnail={thumbnail} inUseId={inUseId} />
              ) : (
                <Note tone="muted">
                  Nothing saved yet. Pick a design below, customize it and save — it will appear here.
                </Note>
              )}
            </section>

            {allItems.length > 0 ? (
              <section>
                <h2 className="mb-3 text-xl font-semibold text-foreground">Start from a design</h2>
                <TemplateGrid templates={allItems.slice(0, 8)} onOpen={setPreview} onUse={chooseTemplate} thumbnail={thumbnail} inUseId={inUseId} />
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
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-muted-foreground hover:bg-muted"
                >
                  <ChevronLeft className="size-4" />
                  All categories
                </button>
              ) : null}
              <h2 className="text-xl font-semibold text-foreground">
                {searching ? `Results for “${search.trim()}”` : activeMeta?.label}
              </h2>
            </div>

            {visible.length === 0 && searching ? (
              <Note tone="muted">No templates match your search. Try a different word, or clear the search.</Note>
            ) : (
              <TemplateGrid
                templates={visible}
                onOpen={setPreview}
                onUse={chooseTemplate}
                thumbnail={thumbnail}
                inUseId={inUseId}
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
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label={preview.name}
          onClick={() => !customizing && setPreview(null)}
        >
          <div
            className="relative mx-auto max-w-5xl rounded-3xl border border-border bg-card p-6 text-foreground shadow-2xl sm:p-8"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close preview"
              disabled={customizing}
              onClick={() => setPreview(null)}
              className="absolute top-4 right-4 rounded-full bg-muted p-2 hover:bg-muted"
            >
              <X className="size-5" />
            </button>

            <div className="grid gap-8 md:grid-cols-[minmax(0,360px)_1fr]">
              <div className="mx-auto w-full max-w-[360px] overflow-hidden rounded-xl shadow-xl">
                {isEmail(preview) ? (
                  <EmailThumbnail html={emailInfo?.previews[preview.id]} scrollHeight={560} label={`Preview of ${preview.name}`} />
                ) : (
                  <TemplateThumbnail templateId={preview.id} />
                )}
              </div>

              <div>
                <h3 className="pr-10 text-2xl font-semibold">{preview.name}</h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  {isEmail(preview)
                    ? `${categoryMeta(preview.category).singular} · your logo and name go at the top, an Unsubscribe button at the end · Version ${preview.version}`
                    : `${categoryMeta(preview.category).singular} (A4, Portrait) · 210 × 297 mm · Version ${preview.version}`}
                </p>
                {preview.description ? (
                  <p className="mt-3 text-sm text-foreground/80">{preview.description}</p>
                ) : null}

                <div className="mt-6 space-y-3">
                  {preview.isSample && !isEmail(preview) ? null : (
                    <button
                      type="button"
                      disabled={customizing || (isEmail(preview) && inUseId === preview.id)}
                      onClick={() => chooseTemplate(preview)}
                      className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-white transition hover:bg-primary/90 disabled:opacity-60"
                    >
                      {isEmail(preview) && inUseId === preview.id ? <Check className="size-4" /> : <FileOutput className="size-4" />}
                      {!isEmail(preview) ? 'Use this template' : inUseId === preview.id ? 'Used for Outreach emails' : 'Use for Outreach emails'}
                    </button>
                  )}
                  {isEmail(preview) && inUseId === preview.id ? (
                    <button
                      type="button"
                      disabled={customizing}
                      onClick={() => void chooseForOutreach(null)}
                      className="w-full text-center text-xs text-muted-foreground underline-offset-2 hover:text-foreground/80 hover:underline"
                    >
                      Go back to the default look
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={customizing}
                    onClick={() => void customize(preview)}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-white transition hover:bg-primary/90 disabled:opacity-60"
                  >
                    {customizing ? <Loader2 className="size-4 animate-spin" /> : null}
                    {preview.isSample ? 'Customize this template' : 'Customize a copy'}
                  </button>
                  {AI_EDIT_AVAILABLE && !isEmail(preview) ? (
                    <div className="rounded-xl border border-border p-3">
                      <p className="mb-2 flex items-center gap-2 text-sm font-medium">
                        <Sparkles className="size-4 text-primary" />
                        Make this template yours with AI
                      </p>
                      <textarea
            data-no-ai-assist
                        value={aiText}
                        onChange={(event) => setAiText(event.target.value)}
                        disabled={customizing}
                        rows={3}
                        placeholder="Describe your idea — e.g. green colours, add our school name, bigger title"
                        className="w-full resize-none rounded-lg border border-border bg-muted p-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
                      />
                      <button
                        type="button"
                        disabled={customizing || aiText.trim().length < 3}
                        onClick={() => void customize(preview, aiText.trim())}
                        className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-border text-sm font-semibold hover:bg-muted disabled:opacity-40"
                      >
                        {customizing ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                        Edit with AI
                      </button>
                    </div>
                  ) : null}
                  {preview.isSample ? null : (
                  <button
                    type="button"
                    disabled={customizing}
                    onClick={() => router.push(isEmail(preview) ? `${editorBase}/email/${preview.id}` : `${editorBase}/editor/${preview.id}`)}
                    className="w-full text-center text-xs text-muted-foreground underline-offset-2 hover:text-foreground/80 hover:underline"
                  >
                    Edit the original template instead
                  </button>
                  )}
                  <div className="flex justify-center gap-4 text-xs text-muted-foreground">
                    {onDownloadPdf && !preview.isSample ? (
                      <button type="button" disabled={customizing} onClick={() => void handlePdf(preview)} className="hover:text-foreground/80">
                        Download PDF
                      </button>
                    ) : null}
                    {preview.isSample ? null : (
                      <button type="button" disabled={customizing} onClick={() => void handleDelete(preview)} className="hover:text-red-600">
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
                      className="overflow-hidden rounded-lg border border-border text-left transition hover:border-primary"
                      title={t.name}
                    >
                      {thumbnail(t)}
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
  onUse,
  thumbnail,
  inUseId,
  blank,
}: {
  templates: GalleryItem[];
  onOpen: (template: GalleryItem) => void;
  /** The picture of a template: a drawn page, or an e-mail. */
  thumbnail: (template: GalleryItem) => React.ReactNode;
  /** The e-mail template Outreach uses now. */
  inUseId: number | null;
  /** Present for saved templates only — samples are used after they are customized. */
  onUse?: (template: GalleryItem) => void;
  blank?: { label: string; onClick: () => void };
}) {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
      {blank ? (
        <button
          type="button"
          onClick={blank.onClick}
          className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted p-4 text-center text-sm font-medium text-foreground/80 transition hover:border-primary hover:bg-primary/5"
        >
          <Plus className="size-6" />
          {blank.label}
        </button>
      ) : null}
      {templates.map((template) => (
        <div key={template.id} className="group">
        <button
          type="button"
          onClick={() => onOpen(template)}
          className="block w-full text-left"
          title={template.name}
        >
          <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm transition group-hover:-translate-y-0.5 group-hover:border-primary group-hover:shadow-md">
            <div className="relative">
              {thumbnail(template)}
              {isEmail(template) && inUseId === template.id ? (
                <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                  <Check className="size-3" />
                  Used for Outreach
                </span>
              ) : null}
              {template.isSample ? (
                <span className="absolute top-2 left-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-white">
                  Sample
                </span>
              ) : null}
            </div>
          </div>
          <p className="mt-2 truncate text-sm font-medium text-foreground">{template.name}</p>
          <p className="text-xs text-muted-foreground">{categoryMeta(template.category).label}</p>
        </button>
        {onUse && (!template.isSample || isEmail(template)) && !(isEmail(template) && inUseId === template.id) ? (
          <button
            type="button"
            onClick={() => onUse(template)}
            className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary/90"
          >
            <FileOutput className="size-3.5" />
            {isEmail(template) ? 'Use for Outreach' : 'Use'}
          </button>
        ) : null}
        </div>
      ))}
    </div>
  );
}
