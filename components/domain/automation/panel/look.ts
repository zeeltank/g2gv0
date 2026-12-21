/**
 * The look the Workflows screens share, taken from the look that is already on this page (lib/workflows/tones.ts, which is the Organisation 360 look): a status is a WORD
 * in a chip whose only coloured part is the border, and a notice is a sentence on a solid surface with a coloured border. The text is always the foreground colour, so the
 * contrast is the one that file's test already measures in both themes, and nothing here brings a colour of its own.
 *
 * Only the class strings are taken from there, never its types about automations: those belong to the older engine.
 */

import { CHIP_BASE, chipClass, NOTE_TONE } from '@/lib/workflows/tones'
import type { Tone } from '@/lib/automation/status'

export { CHIP_BASE, NOTE_TONE }

/** At least 40 px tall on a phone, where a thumb has to hit it, and the table's usual 32 px from the small breakpoint up. */
export const TOUCH = 'min-h-10 sm:min-h-8'

/** `Button` sets its height in rems; use a pixel floor so the phone target is at least 40px even when the shell changes the root font size. */
export const BUTTON_TOUCH = 'h-[40px] sm:h-8'

/** The chip's class for a tone. Good, warning and bad get a coloured border; neutral stays on the plain one. */
export function chipFor(tone: Tone): string {
  return chipClass(tone === 'good' ? 'positive' : tone === 'warning' ? 'caution' : tone === 'bad' ? 'problem' : 'neutral')
}

/** A filter chip a person can press: the pressed one has a stronger border and a surface step, and also a tick, so it is not told apart by colour. */
export const FILTER_CHIP = `inline-flex items-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${TOUCH}`
export const FILTER_CHIP_ON = 'border-foreground bg-muted text-foreground'
export const FILTER_CHIP_OFF = 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
