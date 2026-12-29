/**
 * Small pure helpers behind the platform previews: how a network cuts a long text, what a link card shows, the letter in an account's round avatar. The previews draw a post the way the
 * network will show it, with nothing fetched: the title and picture a network takes from a page are not known here, so the card shows the address.
 */

/** Instagram shows the first 125 characters of a caption and then "more". Cuts on characters (not UTF-16 units), at a space when one is close. */
export function cutCaption(text: string, max: number): { shown: string; cut: boolean } {
  const characters = Array.from(text)
  if (characters.length <= max) return { shown: text, cut: false }
  let end = max
  for (let index = max; index > Math.max(0, max - 20); index -= 1) {
    if (/\s/.test(characters[index])) {
      end = index
      break
    }
  }
  return { shown: characters.slice(0, end).join('').trimEnd(), cut: true }
}

/**
 * How Facebook and LinkedIn cut a long text: after a number of LINES, a line break and a blank line each using one, and a long paragraph using as many as it wraps to. `perLine` is how
 * many characters fit on a line at the width it is drawn (the preview measures it); the cut falls at a space and the "see more" goes right after it.
 */
export function cutLines(text: string, maxLines: number, perLine: number): { shown: string; cut: boolean } {
  const width = Math.max(10, Math.floor(perLine))
  const lines = text.split('\n')
  const kept: string[] = []
  let used = 0
  for (const line of lines) {
    const characters = Array.from(line)
    const needs = Math.max(1, Math.ceil(characters.length / width))
    if (used + needs <= maxLines) {
      kept.push(line)
      used += needs
      continue
    }
    const room = (maxLines - used) * width
    if (room > 0) {
      let end = room
      for (let index = room; index > Math.max(0, room - 15); index -= 1) {
        if (/\s/.test(characters[index] ?? '')) { end = index; break }
      }
      kept.push(characters.slice(0, end).join(''))
    }
    return { shown: kept.join('\n').trimEnd(), cut: true }
  }
  return { shown: text, cut: false }
}

/** A video's length the way a player writes it: "0:05", "12:30", "1:02:03". Empty when the length is not known. */
export function clockText(durationMs: number | null | undefined): string {
  if (durationMs === null || durationMs === undefined || !Number.isFinite(durationMs) || durationMs < 0) return ''
  const total = Math.round(durationMs / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = String(total % 60).padStart(2, '0')
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`
}

/** The letter in the round avatar: the first letter of the account's name, in capitals. */
export function initialOf(name: string): string {
  const first = Array.from(name.trim())[0]
  return first ? first.toUpperCase() : '?'
}

export interface LinkCard {
  host: string
  title: string
}

function titleFromPath(path: string): string {
  const segment = path.split('/').filter(Boolean).pop()
  if (!segment) return ''
  let decoded = segment
  try {
    decoded = decodeURIComponent(segment)
  } catch {
    decoded = segment
  }
  const words = decoded.replace(/\.(html?|php|aspx?)$/i, '').replace(/[-_+]+/g, ' ').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : ''
}

/** What the card under a link post can show without asking the page: the site, and a title made from the last part of the address. Null when the address is not a web address. */
export function linkCard(url: string): LinkCard | null {
  const text = url.trim()
  if (!text) return null
  try {
    const parsed = new URL(text)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    const host = parsed.hostname.replace(/^www\./, '')
    return { host, title: titleFromPath(parsed.pathname) || host }
  } catch {
    return null
  }
}

/** The words a person reads out of a number of lines of text: used to know whether a preview has anything to cut. */
export function lineCount(text: string): number {
  return text === '' ? 0 : text.split('\n').length
}
