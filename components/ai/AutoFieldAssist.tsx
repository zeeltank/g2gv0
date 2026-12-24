"use client";

/**
 * Puts the AI field assistant (the sparkle button) beside EVERY written-text field in the app (description, instructions, notes, details...),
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
 * EVERY visible, editable <textarea> (a textarea is written text by nature), plus a text <input> that says
 * description / instruction / summary. Chat, search, prompt, e-mail, phone, URL, address, password, and code
 * boxes (json, sql, html...) are never touched (see NOT). A module therefore cannot be "left out".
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

// A chat or search box is a conversation, not a field of the form.
const NOT = /chat|\bask\b|search|query|prompt|otp|captcha|password|e-?mail|phone|url|link|address|\b(json|sql|html|css|script|regex|xml|code|payload|webhook|headers?|curl|csv|token|secret|key)\b/i;
const SKIP_PATHS = /^\/(login|signup|set-password|forgot-password)(\/|$)/;
const MAX_RELATED = 10;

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

/** Where the field lives: the open dialog's title if there is one, else the page heading, else the tab title. */
function placeOf(field: Field): string {
  const scope = field.closest('[role="dialog"], dialog, form') ?? document;
  const heading = scope.querySelector("h1, h2, h3, [data-slot='dialog-title']")?.textContent?.trim();
  const page = document.title?.trim();
  return [heading, page].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" — ").slice(0, 160);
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
  const sig = signature(field);
  if (NOT.test(sig)) return false;
  // A textarea is written text by nature: every one gets the assistant (a code/chat/search box is excluded by NOT).
  // A single-line input is a name or a code, not a written field, unless it says it is a description or instruction.
  if (!(field instanceof HTMLTextAreaElement) && !/descri|instruction|summary/i.test(sig)) return false;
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

/** The kind of text it is, so the assistant offers the right actions. */
function typeOf(field: Field): "instructions" | "summary" | "feedback" | "description" {
  const sig = signature(field);
  if (/instruction|guideline|direction|procedure/i.test(sig)) return "instructions";
  if (/summary|abstract|overview/i.test(sig)) return "summary";
  if (/feedback|remark/i.test(sig)) return "feedback";
  return "description";
}

function Assistant({ entry, module }: { entry: Entry; module: string }) {
  const [related, setRelated] = React.useState<Record<string, string>>(() => relatedOf(entry.field));
  const label = labelOf(entry.field).replace(/\(optional\)|\*/gi, "").trim() || entry.field.placeholder?.trim().slice(0, 60) || "this field";
  return createPortal(
    // The related values are read just before the popover opens, so what was typed after the page loaded is included.
    <span onPointerDownCapture={() => setRelated(relatedOf(entry.field))}>
      <AiFieldAssistant
        targetId={entry.id}
        fieldType={typeOf(entry.field)}
        label={label}
        module={module}
        page={placeOf(entry.field) || undefined}
        entityType="form_field"
        related={Object.keys(related).length ? related : undefined}
      />
    </span>,
    entry.host
  );
}

export function AutoFieldAssist() {
  const pathname = usePathname() ?? "";
  const [entries, setEntries] = React.useState<Entry[]>([]);
  const moduleKey = pathname.split("/").filter(Boolean)[0] ?? "general";
  const skip = SKIP_PATHS.test(pathname);

  React.useEffect(() => {
    if (skip) return;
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
  }, [pathname, skip]);

  if (skip) return null;

  return (
    <>
      {entries.map((entry) => (
        <Assistant key={entry.id} entry={entry} module={moduleKey} />
      ))}
    </>
  );
}
