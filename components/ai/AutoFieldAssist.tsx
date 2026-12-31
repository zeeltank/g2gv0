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
const MAX_RELATED = 20;
// What a form is filled with: typed boxes, native selects, and the button-shaped selects, ticks and switches.
const CONTROLS = "input, select, textarea, button[role='combobox'], button[role='checkbox'], button[role='switch'], button[role='radio']";
const TYPED = ["text", "", "number", "email", "date", "month", "time", "datetime-local"];

type Field = HTMLTextAreaElement | HTMLInputElement;
type Control = Field | HTMLSelectElement | HTMLButtonElement;

interface Entry {
  field: Field;
  host: HTMLElement;
  id: string;
}

let counter = 0;

function labelOf(field: Control): string {
  const id = field.id;
  if (id) {
    const explicit = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (explicit?.textContent) return explicit.textContent.trim();
  }
  const wrapping = field.closest("label");
  if (wrapping?.textContent) return wrapping.textContent.trim();
  return (field.getAttribute("aria-label") ?? "").trim();
}

/** The label of another control of the form, including the common "label above the box" markup with no `for`. */
function controlLabel(el: Control): string {
  const own = labelOf(el);
  if (own) return own;
  for (let node = el.parentElement, i = 0; node && i < 2; node = node.parentElement, i += 1) {
    const labels = node.querySelectorAll("label");
    if (labels.length === 1) return labels[0].textContent?.trim() ?? "";
  }
  return el.getAttribute("name") || el.id || el.getAttribute("placeholder") || "";
}

/** What is chosen or typed in a control; empty when nothing is. */
function chosenOf(el: Control): string {
  if (el instanceof HTMLSelectElement) return el.value ? el.selectedOptions[0]?.textContent?.trim() ?? "" : "";
  const role = el.getAttribute("role");
  if (role === "checkbox" || role === "switch") return el.getAttribute("aria-checked") === "true" ? "Yes" : "";
  if (role === "radio") return el.getAttribute("aria-checked") === "true" ? labelOf(el) : "";
  if (role === "combobox" && el instanceof HTMLButtonElement) {
    if (el.hasAttribute("data-placeholder")) return "";
    const text = el.textContent?.trim() ?? "";
    return /^(select|choose|pick)\b/i.test(text) ? "" : text;
  }
  if (el instanceof HTMLInputElement) {
    if (el.type === "checkbox") return el.checked ? "Yes" : "";
    if (el.type === "radio") return el.checked ? labelOf(el) || el.value : "";
    if (!TYPED.includes(el.type)) return "";
  }
  return el.value.trim();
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

/** Everything else filled in or selected on the same form, so the answer fits the data on screen. */
function relatedOf(field: Field): Record<string, string> {
  const out: Record<string, string> = {};
  // The whole dialog first: its filters and selects often sit outside the inner <form>.
  let root: HTMLElement | null = field.closest<HTMLElement>('[role="dialog"]') ?? field.closest("form");
  if (!root) {
    root = field.parentElement;
    for (let i = 0; i < 6 && root && root.querySelectorAll(CONTROLS).length < 3; i += 1) {
      root = root.parentElement;
    }
  }
  if (!root) return out;
  for (const el of Array.from(root.querySelectorAll<Control>(CONTROLS))) {
    if (el === field || Object.keys(out).length >= MAX_RELATED) continue;
    if (el.closest("[data-ai-assist]")) continue; // the assistant's own boxes
    const value = chosenOf(el);
    if (!value || value.length > 500) continue;
    const label = controlLabel(el).replace(/\*|\(optional\)/gi, "").trim().slice(0, 40);
    if (!label || /password|token|secret/i.test(label)) continue;
    out[label] = value;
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
