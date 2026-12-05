/**
 * Should a dropdown list that opens under its field open ABOVE it instead? Only when there is too little room below the field to show the list (a search box and about ten rows) and more
 * room above than below. Pure, so it can be tested; the two list components read the field's rectangle when they open and pass it here.
 */
export const LIST_ROOM_PX = 300

export function wantsDropUp(field: { top: number; bottom: number }, viewportHeight: number, need: number = LIST_ROOM_PX): boolean {
  const below = viewportHeight - field.bottom
  const above = field.top
  return below < need && above > below
}

/** The same decision from a field element; false when there is no element or no window (a server render, a test with no layout). */
export function fieldWantsDropUp(el: Element | null | undefined): boolean {
  if (!el || typeof window === 'undefined') return false
  const r = el.getBoundingClientRect()
  return wantsDropUp({ top: r.top, bottom: r.bottom }, window.innerHeight)
}
