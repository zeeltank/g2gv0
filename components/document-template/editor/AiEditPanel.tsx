'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor } from '@craftjs/core';
import { ArrowUp, Loader2, PanelLeftClose, Sparkles, Undo2 } from 'lucide-react';

import { aiEditTemplate } from '@/app/document-templates/api';
import { normalizeTemplateDocument } from '@/components/document-template/editor/utils/documentModel';

const SUGGESTIONS = [
  'Make the title bigger and bolder',
  'Change the colour scheme to green',
  'Add a "Date of issue" line near the bottom',
  'Make the layout cleaner with more spacing',
];

interface Turn {
  id: number;
  instruction: string;
  /** The assistant's reply; null while it is still working, `error` when it failed. */
  summary: string | null;
  error?: boolean;
  /** The document as it was before this change, so it can be undone. */
  before?: string;
  undone?: boolean;
}

/**
 * "Edit with AI" — a chat docked beside the canvas. Describe a change, the AI returns
 * the changed design, and it is applied to the open canvas. Nothing is saved until
 * "Save changes"; every applied change can be undone from the thread.
 *
 * Rendered as a flex sibling of the canvas (so the canvas makes room for it), or as a
 * small button when closed.
 */
export function AiEditPanel() {
  const { actions, query } = useEditor();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns]);

  const send = useCallback(
    async (value: string) => {
      const instruction = value.trim();
      if (instruction.length < 3 || busy) return;

      const id = nextId.current++;
      setTurns((current) => [...current, { id, instruction, summary: null }]);
      setText('');
      setBusy(true);

      try {
        const before = query.serialize();
        const result = await aiEditTemplate(instruction, before);
        actions.deserialize(normalizeTemplateDocument(result.content));
        setTurns((current) =>
          current.map((turn) => (turn.id === id ? { ...turn, summary: result.summary, before } : turn))
        );
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "Couldn't apply that change. Try again.";
        setTurns((current) =>
          current.map((turn) => (turn.id === id ? { ...turn, summary: message, error: true } : turn))
        );
      } finally {
        setBusy(false);
      }
    },
    [actions, query, busy]
  );

  const undo = (turnId: number) => {
    const index = turns.findIndex((turn) => turn.id === turnId);
    const turn = turns[index];
    if (!turn?.before) return;
    actions.deserialize(normalizeTemplateDocument(turn.before));
    // Undoing a change also undoes everything after it, because later edits were made on top of it.
    setTurns((current) => current.map((t, i) => (i >= index && t.before ? { ...t, undone: true } : t)));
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
    <aside className="relative z-30 flex h-full w-[360px] shrink-0 flex-col border-r border-border bg-white">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <span className="inline-flex items-center gap-2 font-semibold text-foreground">
          <span className="flex size-7 items-center justify-center rounded-full bg-gradient-to-br from-brand-navy to-primary text-white">
            <Sparkles className="size-4" />
          </span>
          AI assistant
        </span>
        <button
          type="button"
          aria-label="Close assistant"
          onClick={() => setOpen(false)}
          className="rounded p-1 text-muted-foreground hover:bg-muted"
        >
          <PanelLeftClose className="size-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {turns.length === 0 ? (
          <div className="pt-6">
            <h3 className="text-xl font-semibold text-foreground">What shall we change in this design?</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Describe it in your own words. Changes show on the canvas straight away and are saved only when you press
              Save changes.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  disabled={busy}
                  onClick={() => void send(suggestion)}
                  className="rounded-xl border border-border px-3 py-2 text-left text-sm text-foreground/80 hover:border-primary hover:bg-primary/5"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((turn) => (
            <div key={turn.id} className="space-y-2">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm text-white">
                {turn.instruction}
              </p>
              {turn.summary === null ? (
                <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  Working on your design…
                </p>
              ) : (
                <div
                  className={`max-w-[92%] rounded-2xl rounded-bl-sm border px-3 py-2 text-sm ${
                    turn.error ? 'border-red-200 bg-red-50 text-red-700' : 'border-border bg-muted text-foreground/80'
                  }`}
                >
                  <p>{turn.summary}</p>
                  {!turn.error && turn.before ? (
                    turn.undone ? (
                      <p className="mt-1 text-xs text-muted-foreground">Undone</p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => undo(turn.id)}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        <Undo2 className="size-3" />
                        Undo this and later changes
                      </button>
                    )
                  ) : null}
                </div>
              )}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-border p-3">
        <div className="flex items-end gap-2 rounded-2xl border border-border bg-muted p-2 focus-within:border-primary">
          <textarea
            data-no-ai-assist
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void send(text);
              }
            }}
            rows={2}
            disabled={busy}
            placeholder="How can I help?"
            className="max-h-32 min-h-10 flex-1 resize-none bg-transparent px-2 py-1 text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          <button
            type="button"
            aria-label="Send"
            disabled={busy || text.trim().length < 3}
            onClick={() => void send(text)}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-white hover:bg-primary/90 disabled:opacity-40"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
          </button>
        </div>
      </div>
    </aside>
  );
}
