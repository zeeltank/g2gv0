/**
 * The template editor's two pure helpers: putting a variable at the cursor, and holding back the live preview until the person stops typing.
 */

/** A variable is written `{payload.key}`. A term from the organisation's own vocabulary (`{term:key}`) is typed by hand and shown as is. */
export function variableToken(key: string): string {
  return `{payload.${key}}`
}

export interface InsertResult {
  value: string
  /** Where the cursor goes: straight after the inserted text. */
  cursor: number
}

/**
 * Inserts `token` at the selection of a text box, replacing what is selected. A selection outside the text (a box that never had focus reports its end, or null) is
 * clamped, so a chip clicked before the box was ever focused appends at the end instead of throwing.
 */
export function insertAtCursor(value: string, selectionStart: number | null, selectionEnd: number | null, token: string): InsertResult {
  const end = Math.min(Math.max(selectionEnd ?? value.length, 0), value.length)
  const start = Math.min(Math.max(selectionStart ?? end, 0), end)

  return { value: value.slice(0, start) + token + value.slice(end), cursor: start + token.length }
}

export interface Timers {
  set: (run: () => void, ms: number) => unknown
  clear: (handle: unknown) => void
}

const REAL_TIMERS: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

export interface Debouncer {
  /** Schedules `run`; a call made before the wait is over replaces the one waiting. */
  call: (run: () => void) => void
  cancel: () => void
}

/**
 * Runs only the last call of a burst. The editor asks the server for a preview through this, so typing a sentence costs one request and not one per key; `cancel`
 * is called when the editor closes, so nothing runs against a screen that is gone. Timers are injectable, so a test needs no clock.
 */
export function createDebouncer(ms: number, timers: Timers = REAL_TIMERS): Debouncer {
  let handle: unknown = null

  const cancel = () => {
    if (handle !== null) timers.clear(handle)
    handle = null
  }

  return {
    call: (run) => {
      cancel()
      handle = timers.set(() => {
        handle = null
        run()
      }, ms)
    },
    cancel,
  }
}

/** The preview's SMS line in plain words: how many text messages the text costs, and why the length limit is what it is. */
export function describeSms(sms: { encoding: string; characters: number; segments: number; per_segment?: number } | undefined): string | null {
  if (!sms) return null

  const messages = sms.segments === 1 ? '1 text message' : `${sms.segments} text messages`
  const kind = sms.encoding === 'UCS-2'
    ? 'it has special characters, so each message holds fewer'
    : 'standard characters'

  return `Counts as ${messages} (${sms.characters} characters; ${kind}).`
}
