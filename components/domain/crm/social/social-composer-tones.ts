/**
 * Colours of a notice or a check line in the composer. Text and icons use half the status colour and half the page's text colour (the way `StatusBadge` does it), so a warning reads at
 * 4.5 to 1 or better on its own tint in both themes; the box is a 10 % tint with a 30 % border. The class names are written out in full because Tailwind only generates a class it can
 * read in the source.
 */
export type Tone = 'success' | 'warning' | 'error' | 'info' | 'neutral'

export const TONE_TEXT: Record<Tone, string> = {
  success: 'text-[color-mix(in_oklab,var(--success)_50%,var(--foreground))] dark:text-success',
  warning: 'text-[color-mix(in_oklab,var(--warning)_50%,var(--foreground))] dark:text-warning',
  error: 'text-[color-mix(in_oklab,var(--destructive)_50%,var(--foreground))]',
  info: 'text-[color-mix(in_oklab,var(--primary)_50%,var(--foreground))]',
  neutral: 'text-muted-foreground',
}

export const TONE_BOX: Record<Tone, string> = {
  success: 'border-success/30 bg-success/10',
  warning: 'border-warning/30 bg-warning/10',
  error: 'border-destructive/30 bg-destructive/10',
  info: 'border-primary/30 bg-primary/10',
  neutral: 'border-border bg-muted/40',
}

/** A focus ring for a custom control (a row, a tab, a drop zone) that matches the buttons of the app. */
export const FOCUS_RING = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

/** 150 ms with the module's one curve (contract, section 8). */
export const EASE = 'transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'
