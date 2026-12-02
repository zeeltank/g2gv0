import { countryOptions } from '@/lib/region-scope'

const fold = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

let codes: Map<string, string> | null = null
function byName(): Map<string, string> {
  if (codes) return codes
  codes = new Map()
  for (const { code, name } of countryOptions()) {
    codes.set(fold(name), code)
    codes.set(code.toLowerCase(), code)
  }
  codes.set('uk', 'GB')
  codes.set('usa', 'US')
  codes.set('uae', 'AE')
  return codes
}

/**
 * The two-letter code of the country a form's Country box holds, for the place lists: a blank Country is India (the lists start on India, as Generate Signals does), India and "IN" are India, any
 * other name or code the browser knows is that country, and a name nobody knows is null (the form then keeps its plain State and City boxes: a place is never converted to another country).
 */
export function geoCountryCode(text: string | null | undefined): string | null {
  const wanted = fold(text ?? '')
  if (wanted === '') return 'IN'
  return byName().get(wanted) ?? null
}
