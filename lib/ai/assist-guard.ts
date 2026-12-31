/**
 * The AI box belongs to the form it was opened from, but not to that form's React tree: the sparkle button is
 * portalled into the field by AutoFieldAssist and its popover by the popover itself. A Radix Dialog or Sheet decides
 * "outside" by the React tree, so without this it closes the moment the box is opened or typed in.
 */
export function isAiAssistTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-ai-auto-assist], [data-ai-assist]") !== null;
}
