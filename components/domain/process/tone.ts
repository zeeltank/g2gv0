/**
 * Text colours for a warning and for an error that still read at 4.5 to 1 on a card, in both themes.
 *
 * The status colours themselves are too light to be small text on white (the red measures 3.8 to 1, the amber under 2 to 1), so the text is half the status colour and half the
 * theme's own text colour, the same mix the shared status badge uses. The class names are written out whole because Tailwind only generates a class it can read in the source.
 */
export const TEXT_DANGER = 'text-[color-mix(in_oklab,var(--destructive)_55%,var(--foreground))]'
export const TEXT_WARNING = 'text-[color-mix(in_oklab,var(--warning)_50%,var(--foreground))]'
