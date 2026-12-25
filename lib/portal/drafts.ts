/**
 * What someone has typed but not sent. It is kept in this tab's sessionStorage, so a failed send, an ended
 * session or an accidental back button does not throw it away. Files cannot be stored and are not.
 */
const PREFIX = 'portal-draft:'

export function readDraft(key: string): Record<string, string> {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(PREFIX + key) ?? '{}') as unknown
    return value && typeof value === 'object' ? (value as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export function writeDraft(key: string, value: Record<string, string>): void {
  try {
    window.sessionStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // Storage is full or blocked: the text still lives in the form.
  }
}

export function clearDraft(key: string): void {
  try {
    window.sessionStorage.removeItem(PREFIX + key)
  } catch {
    // Nothing was stored.
  }
}

/** On sign-out: the next person on this phone must not find the last one's words. */
export function clearAllDrafts(): void {
  try {
    for (const key of Object.keys(window.sessionStorage)) {
      if (key.startsWith(PREFIX)) window.sessionStorage.removeItem(key)
    }
  } catch {
    // Nothing was stored.
  }
}
