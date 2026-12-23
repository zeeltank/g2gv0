"use client";

/**
 * Puts the AI field assistant (the sparkle button) beside EVERY "Description" field in the app,
 * without editing each form.
 *
 * WHY IT IS DONE THIS WAY
 * More than a hundred forms have a description box. Each already had the same problem: no AI
 * button. Wiring `AiFieldAssistant` into each one by hand is a hundred edits that drift apart.
 * Instead this one component, mounted once in the root layout, finds the boxes and gives each the
 * same assistant. `AiFieldAssistant` already supports this: with `targetId` it reads and writes the
 * element through React's own value setter, so controlled and uncontrolled fields both update.
 *
 * WHAT COUNTS AS A DESCRIPTION FIELD
 * A visible, editable <textarea> (or text <input>) whose label, id, name, placeholder or aria-label
 * says "description" / "summary" / "objective" / "purpose" / "overview". Nothing else: a chat box or a
 * comment box is not touched.
 *
 * WHAT THE MODEL IS TOLD
 * The label, the page, and the other filled text fields of the same form (e.g. the department name),
 * which is what lets "Description" be written about the right thing.
 *
 * OPT OUT
 * Put `data-no-ai-assist` on the field or any ancestor. A field that already has its own assistant
 * (a button labelled "... with AI" next to it) is left alone.
 */

import * as React from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";

import { AiFieldAssistant } from "@/components/ai/AiFieldAssistant";

const MATCH = /descri|summary|objective|purpose|overview/i;
const SKIP_PATHS = /^\/(login|signup|set-password|forgot-password)(\/|$)/;
const MAX_RELATED = 6;

type Field = HTMLTextAreaElement | HTMLInputElement;

interface Entry {
  field: Field;
  host: HTMLElement;
  id: string;
}

let counter = 0;

function labelOf(field: Field): string {
  const id = field.id;
  if (id) {
    const explicit = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (explicit?.textContent) return explicit.textContent.trim();
  }
  const wrapping = field.closest("label");
  if (wrapping?.textContent) return wrapping.textContent.trim();
  return (field.getAttribute("aria-label") ?? "").trim();
}

function signature(field: Field): string {
  return [labelOf(field), field.id, field.getAttribute("name"), field.placeholder, field.getAttribute("aria-label")]
    .filter(Boolean)
    .join(" ");
}

function eligible(field: Field): boolean {
  if (field.disabled || field.readOnly) return false;
  if (field instanceof HTMLInputElement && field.type !== "text" && field.type !== "") return false;
  if (field.closest("[data-no-ai-assist]")) return false;
  if (field.offsetParent === null) return false; // hidden
  if (!MATCH.test(signature(field))) return false;
  // Its own assistant is already beside it: leave it alone.
  if (field.parentElement?.querySelector('button[aria-label$="with AI"]')) return false;
  return true;
}

/** The other filled text fields of the same form, so the model knows what the description is about. */
function relatedOf(field: Field): Record<string, string> {
  const out: Record<string, string> = {};
  let root: HTMLElement | null = field.closest("form");
  if (!root) {
    root = field.parentElement;
    for (let i = 0; i < 6 && root && root.querySelectorAll("input, select, textarea").length < 3; i += 1) {
      root = root.parentElement;
    }
  }
  if (!root) return out;
  for (const el of Array.from(root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea"))) {
    if (el === field || Object.keys(out).length >= MAX_RELATED) continue;
    if (el instanceof HTMLInputElement && !["text", "", "number", "email"].includes(el.type)) continue;
    const raw = el instanceof HTMLSelectElement ? el.selectedOptions[0]?.textContent ?? "" : el.value;
    const value = raw.trim();
    if (!value || value.length > 200) continue;
    const label = labelOf(el as Field) || el.getAttribute("name") || el.id || el.getAttribute("placeholder") || "";
    if (!label || /password|token|secret/i.test(label)) continue;
    out[label.replace(/\*|\(optional\)/gi, "").trim().slice(0, 40)] = value;
  }
  return out;
}

function Assistant({ entry, module }: { entry: Entry; module: string }) {
  const [related, setRelated] = React.useState<Record<string, string>>(() => relatedOf(entry.field));
  const label = labelOf(entry.field).replace(/\(optional\)|\*/gi, "").trim() || "Description";
  return createPortal(
    // The related values are read just before the popover opens, so what was typed after the page loaded is included.
    <span onPointerDownCapture={() => setRelated(relatedOf(entry.field))}>
      <AiFieldAssistant
        targetId={entry.id}
        fieldType="description"
        label={label}
        module={module}
        page={typeof document !== "undefined" ? document.title : undefined}
        entityType="description"
        related={Object.keys(related).length ? related : undefined}
      />
    </span>,
    entry.host
  );
}

export function AutoFieldAssist() {
  const pathname = usePathname() ?? "";
  const [entries, setEntries] = React.useState<Entry[]>([]);
  const module = pathname.split("/").filter(Boolean)[0] ?? "general";

  React.useEffect(() => {
    if (SKIP_PATHS.test(pathname)) {
      setEntries([]);
      return;
    }
    let frame = 0;

    const scan = () => {
      frame = 0;
      setEntries((previous) => {
        const alive = previous.filter((e) => e.field.isConnected && e.host.isConnected);
        const known = new Set(alive.map((e) => e.field));
        const added: Entry[] = [];
        for (const field of Array.from(document.querySelectorAll<Field>("textarea, input[type='text']"))) {
          if (known.has(field) || !eligible(field)) continue;
          if (!field.id) field.id = `ai-auto-${(counter += 1)}`;
          const host = document.createElement("div");
          host.setAttribute("data-ai-auto-assist", "");
          host.style.cssText = "display:flex;justify-content:flex-end;margin-bottom:4px";
          field.parentElement?.insertBefore(host, field);
          added.push({ field, host, id: field.id });
        }
        // Hosts of fields that left the page are removed with them; drop the ones whose field is gone.
        previous.filter((e) => !e.field.isConnected).forEach((e) => e.host.remove());
        return added.length || alive.length !== previous.length ? [...alive, ...added] : previous;
      });
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(scan);
    };

    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [pathname]);

  return (
    <>
      {entries.map((entry) => (
        <Assistant key={entry.id} entry={entry} module={module} />
      ))}
    </>
  );
}
