'use client';

import { useCallback, useState } from 'react';
import { useEditor } from '@craftjs/core';
import { Loader2, Sparkles, Undo2, X } from 'lucide-react';

import { aiEditTemplate } from '@/app/document-templates/api';
import { normalizeTemplateDocument } from '@/components/document-template/editor/utils/documentModel';

const SUGGESTIONS = [
  'Make the title bigger and bolder',
  'Change the colour scheme to green',
  'Add a "Date of issue" line near the bottom',
  'Make the layout cleaner with more spacing',
];

interface Change {
  instruction: string;
  summary: string;
  /** The document as it was before this change, so it can be undone. */
  before: string;
}

/**
 * "Edit with AI" — describe a change, the AI returns the changed design, and it is
 * applied to the open canvas. The change is not saved until "Save changes"; each one
 * can be undone from here.
 */
export function AiEditPanel() {
  const { actions, query } = useEditor();
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [changes, setChanges] = useState<Change[]>([]);

  const apply = useCallback(
    async (text: string) => {
      const prompt = text.trim();
      if (prompt.length < 3 || busy) return;
      setBusy(true);
      setError('');
      try {
        const before = query.serialize();
        const result = await aiEditTemplate(prompt, before);
        actions.deserialize(normalizeTemplateDocument(result.content));
        setChanges((current) => [{ instruction: prompt, summary: result.summary, before }, ...current]);
        setInstruction('');
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Couldn't apply that change. Try again.");
      } finally {
        setBusy(false);
      }
    },
    [actions, query, busy]
  );

  const undo = (index: number) => {
    const change = changes[index];
    if (!change) return;
    actions.deserialize(normalizeTemplateDocument(change.before));
    setChanges((current) => current.slice(index + 1));
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="absolute top-4 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-brand-navy to-primary px-4 py-2 text-sm font-semibold text-white shadow-lg hover:opacity-95"
      >
        <Sparkles className="size-4" />
        Edit with AI
      </button>
    );
  }

  return (
    <aside className="absolute top-0 right-0 z-40 flex h-full w-80 flex-col border-l border-border bg-card shadow-xl">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <span className="inline-flex items-center gap-2 font-semibold text-foreground">
          <Sparkles className="size-4 text-primary" />
          Edit with AI
        </span>
        <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="rounded p-1 hover:bg-muted">
          <X className="size-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div>
          <textarea
            data-no-ai-assist
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void apply(instruction);
            }}
            rows={4}
            disabled={busy}
            placeholder="Describe the change you want…"
            className="w-full resize-none rounded-xl border border-border p-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring/20"
          />
          <button
            type="button"
            disabled={busy || instruction.trim().length < 3}
            onClick={() => void apply(instruction)}
            className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {busy ? 'Working on your design…' : 'Apply change'}
          </button>
        </div>

        {error ? <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</p> : null}

        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">Try</p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((text) => (
              <button
                key={text}
                type="button"
                disabled={busy}
                onClick={() => setInstruction(text)}
                className="rounded-full border border-border px-3 py-1 text-xs text-foreground/80 hover:border-primary hover:bg-primary/5"
              >
                {text}
              </button>
            ))}
          </div>
        </div>

        {changes.length > 0 ? (
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Changes this session — save to keep them</p>
            <ul className="space-y-2">
              {changes.map((change, index) => (
                <li key={index} className="rounded-lg border border-border p-3 text-xs">
                  <p className="font-medium text-foreground">{change.instruction}</p>
                  <p className="mt-1 text-muted-foreground">{change.summary}</p>
                  <button
                    type="button"
                    onClick={() => undo(index)}
                    className="mt-2 inline-flex items-center gap-1 text-primary hover:underline"
                  >
                    <Undo2 className="size-3" />
                    Undo this and later changes
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
