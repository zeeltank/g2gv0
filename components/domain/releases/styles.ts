/**
 * The few class strings every part of the Releases screen shares, so equal things are the same size everywhere.
 *
 * Targets: 40px on a phone and the compact 32px from `sm` up, the way the newest screens do it (`PageTabs` uses the same pair). Focus: one visible ring, from the ring token, on every
 * control. Icons: one set (lucide), one size, one stroke. Nothing here moves: the only transition on the screen is a colour change on hover.
 */

/** A control's height: 40px on a phone, 32px from `sm`. */
export const TARGET = 'min-h-10 sm:min-h-8'

/** The same as a fixed height, for a control that must not grow with its text. */
export const HEIGHT = 'h-10 sm:h-8'

export const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/**
 * The focus of a field at full strength. The product's own is the border at half strength and a 10% ring: 2.11:1 on the light page and 1.87:1 on the dark one, fainter than the border a
 * field rests with (2.42:1 and 2.95:1), so a person could not tell which field had the keyboard. `ring-ring` is the primary blue, solid: 4.96:1 and 4.30:1 on the page, 5.20:1 and
 * 4.13:1 on a card (measured from the tokens in `app/globals.css`; the 3:1 that WCAG 1.4.11 asks for is met everywhere). A field marked invalid keeps its red border and gets the same
 * ring; the product's red ring at 20% (1.39:1) would otherwise be all the focus it shows.
 */
const FIELD_FOCUS = 'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:focus-visible:ring-ring dark:aria-invalid:focus-visible:ring-ring'

/**
 * Passed to the product's `Input` and `NativeSelect`, which lift by half a pixel and animate every property on focus. On this screen a field only changes its border and ring.
 * `tailwind-merge` lets these win over the primitive's own classes. A field also keeps room under it (`scroll-mb-40`) when the browser scrolls it into view, so the bar that sticks to the
 * bottom of the editor does not cover the field that has the keyboard.
 */
export const QUIET_FIELD = `${HEIGHT} scroll-mb-40 transition-colors focus-visible:translate-y-0 focus-visible:shadow-none ${FIELD_FOCUS}`

/** The same for a text area (the summary, a detail, the text of a doc), whose own focus is the border and a 20% ring. */
export const AREA = `scroll-mb-40 ${FIELD_FOCUS}`

/** Spread onto a lucide icon: 16px, stroke 1.5, hidden from a screen reader (the words beside it say it). */
export const ICON = { className: 'size-4 shrink-0', strokeWidth: 1.5, 'aria-hidden': true } as const

/**
 * A quiet text button: no fill, the muted colour until it is hovered. It carries the full-strength focus ring: the product's `Button` shows a 3px ring of the ring colour at half
 * strength, 2.11:1 on the light page.
 */
export const TEXT_BUTTON = `${HEIGHT} px-3 text-muted-foreground hover:text-foreground ${FOCUS}`

/**
 * Colours for danger, measured from the tokens in `app/globals.css` (`_evidence/f/f_contrast-output.txt`): the plain destructive colour is 4.53:1 on a white card and 4.24:1 on the dark
 * one, which is not enough for small text in the dark theme. Mixed half-and-half with the text colour it is 9.0:1 on a light card and 8.8:1 on a dark one, and the same hue.
 */
export const ERROR_TEXT = 'text-[color-mix(in_oklab,var(--destructive)_55%,var(--foreground))]'

/** The fill of a button that cannot be taken back: the destructive colour darkened, so white text on it is 8.3:1 (10.5:1 hovered) and not the 4.5:1 the plain colour gives. */
export const DANGER_FILL = 'bg-[color-mix(in_oklab,var(--destructive)_75%,black)] text-white hover:bg-[color-mix(in_oklab,var(--destructive)_65%,black)]'

/**
 * The product's `Field` writes its error line with the plain destructive colour. On this screen that line gets the darker mix (`ERROR_TEXT`), put on the editor's root so every field
 * under it follows without the shared component being touched.
 */
export const FIELD_ERROR_TEXT = '[&_p.text-destructive]:text-[color-mix(in_oklab,var(--destructive)_55%,var(--foreground))]'
