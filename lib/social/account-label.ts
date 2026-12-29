/**
 * How an account's name is printed on a tile or a card. Pure.
 *
 * A connector sometimes keeps the address of the profile as the account's name ("https://www.linkedin.com/in/kalpesh-sheth-3882234/"). On a tile that is one long line of noise, so an
 * address is shown without its "https://", its "www.", its query and its trailing slash ("linkedin.com/in/kalpesh-sheth-3882234"). Every other name comes back exactly as it was written
 * ("acme.insta" is a handle, not an address). The screen ends a line that is still too long with its own ellipsis, and keeps the full value in the title.
 *
 * (`accountLabel` in `composer-state.ts` is a different thing: it picks which stored name an account has. This one only prepares that name for a small space.)
 */

const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i

/** "https://…", "www.…" or "host.tld/path": what a person pastes from the address bar. A name with a dot in it but no path after it is a name. */
export function isAddress(value: string): boolean {
  const text = value.trim()
  if (text === '' || /\s/.test(text)) return false
  if (SCHEME.test(text) || /^www\./i.test(text)) return true
  const slash = text.indexOf('/')
  return slash > 0 && text.slice(0, slash).includes('.')
}

/** `text` cut in the middle to `max` characters, keeping the start and the end (the end of an address is the part that tells two accounts apart). */
function inTheMiddle(text: string, max: number): string {
  if (max < 5 || text.length <= max) return text
  const keep = max - 1
  const head = Math.ceil(keep / 2)
  return `${text.slice(0, head)}…${text.slice(text.length - (keep - head))}`
}

/**
 * The name to print. An address loses its scheme, "www.", query, fragment and trailing slashes; with `max` it is also cut in the middle to that many characters. Any other name is
 * returned unchanged.
 */
export function accountLabel(name: string, max?: number): string {
  if (!isAddress(name)) return name
  let rest = name.trim().replace(SCHEME, '').replace(/^www\./i, '')
  rest = (rest.split(/[?#]/)[0] ?? '').replace(/\/+$/, '')
  try { rest = decodeURIComponent(rest) } catch { /* not valid percent-encoding: keep it as written */ }
  if (rest === '') return name.trim()
  return max === undefined ? rest : inTheMiddle(rest, max)
}
