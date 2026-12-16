/**
 * The look the Support Projects screens share. Class strings only, all through the product's tokens (`app/globals.css`): no raw colour, no gradient, no animated layout property.
 *
 * Direction (the owner approved the mock-up, so its lines are the Direction here): one place where a support team plans, assigns and tracks the set-up of G2G for one customer; calm, exact,
 * dependable; a planning wall; the moment is the timeline and the signature is the deadline diamond (both drawn by the Gantt, not here). These screens are the quiet chrome around it: neutral
 * surfaces, one accent for the primary action, selection and links, red for late and nothing else, state told by an icon and a word and never by colour alone.
 * Craft rules follow unslop (CC-BY-4.0, Damir Sokolovsky, https://heydamir.design/unslop) and the Operate mode of impeccable.
 */

/** At least 40 px tall on a phone, where a thumb has to hit it, and the product's usual 32 px from the small breakpoint up (the same pair the Workflows screens use). */
export const TOUCH = 'min-h-10 sm:min-h-8'

/** `Button` and the native select set their height with `h-8`; this is the same override for a control whose height class would otherwise win. */
export const CONTROL_TOUCH = 'h-10 sm:h-8'

/**
 * Text colours for a state. The status colours alone measure 2.30:1 (success) and 4.53:1 (destructive) on a white row, and 4.24:1 for destructive on the dark card, so the ink is half
 * the status colour and half the theme's own text colour (the way `StatusBadge` does it, `components/ui/status-badge.tsx`): it keeps its hue and clears 4.5:1 on both themes. The class
 * names are written out in full because Tailwind only generates a class it can read in the source.
 */
export const INK_LATE = 'text-[color-mix(in_oklab,var(--destructive)_65%,var(--foreground))]'
export const INK_DONE = 'text-[color-mix(in_oklab,var(--success)_60%,var(--foreground))]'

/** A filter chip a person can press: the pressed one has a stronger border and a surface step, and a tick as well, so it is not told apart by colour alone. */
export const CHIP = `inline-flex items-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${TOUCH}`
export const CHIP_ON = 'border-foreground bg-muted text-foreground'
export const CHIP_OFF = 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'

/** A column head: sentence case at 12 px (the `Table` primitive's own head is uppercase and tracked, which the design does not use). */
export const TH = 'h-9 px-4 text-xs font-medium normal-case tracking-normal text-muted-foreground'
export const TD = 'px-4 py-3 align-middle'

/** The frame of a table on these screens. */
export const TABLE_FRAME = 'overflow-x-auto rounded-lg border border-border bg-card'

/** A link in running text: the accent, underlined on hover and on focus, never the only cue that it is a link (the underline is always there for the one in the header). */
export const LINK = 'rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

/** A sentence about the whole screen: quiet, on the card surface, with a full border (never a bar down one side). */
export const NOTE = 'flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground'
