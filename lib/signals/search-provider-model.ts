/**
 * The web search provider choice on the connectivity screen: what each card says, and what is sent when saving. Pure.
 */

export type SearchProviderId = 'tavily' | 'searxng'

export type TimeRangeSetting = 'auto' | 'none' | 'day' | 'month' | 'year'

export interface SearxngSettings {
  base_url: string
  server_default_available: boolean
  token_saved: boolean
  timeout: number
  connect_timeout: number
  language: string
  results: number
  safesearch: number
  time_range: TimeRangeSetting
  engines: string
}

export interface SearxngForm {
  base_url: string
  token: string
  clear_token: boolean
  timeout: string
  connect_timeout: string
  language: string
  results: string
  safesearch: string
  time_range: TimeRangeSetting
  engines: string
}

export function searxngForm(saved: SearxngSettings): SearxngForm {
  return {
    base_url: saved.base_url,
    token: '',
    clear_token: false,
    timeout: String(saved.timeout),
    connect_timeout: String(saved.connect_timeout),
    language: saved.language,
    results: String(saved.results),
    safesearch: String(saved.safesearch),
    time_range: saved.time_range,
    engines: saved.engines,
  }
}

/** The request body. SearXNG settings travel only with SearXNG, so choosing Tavily never touches them. A blank token is not sent. */
export function savePayload(provider: SearchProviderId, form: SearxngForm) {
  if (provider === 'tavily') return { provider }
  const number = (value: string) => (value.trim() === '' || !Number.isFinite(Number(value)) ? undefined : Math.trunc(Number(value)))
  return {
    provider,
    searxng: {
      base_url: form.base_url.trim(),
      ...(form.token.trim() ? { token: form.token.trim() } : {}),
      ...(form.clear_token && !form.token.trim() ? { clear_token: true } : {}),
      timeout: number(form.timeout),
      connect_timeout: number(form.connect_timeout),
      language: form.language.trim() || 'auto',
      results: number(form.results),
      safesearch: number(form.safesearch),
      time_range: form.time_range,
      engines: form.engines.trim(),
    },
  }
}

/** True when the form differs from what is saved: a connection test uses the SAVED settings, so it must wait for a save. */
export function hasUnsavedChanges(saved: SearxngSettings, form: SearxngForm): boolean {
  return JSON.stringify(searxngForm(saved)) !== JSON.stringify(form)
}

/**
 * "Connected" means a real request succeeded with the present settings. A key or address merely being present is
 * "Configured, not tested", never connected.
 */
export function connectionState(configured: boolean, test: { ok: boolean } | null) {
  if (!configured) return { label: 'Not configured', variant: 'destructive' as const }
  if (!test) return { label: 'Configured, not tested', variant: 'muted' as const }
  return test.ok ? { label: 'Connected', variant: 'success' as const } : { label: 'Test failed', variant: 'destructive' as const }
}

export function activeProviderLabel(search: { driver: string; label?: string }): string {
  if (search.driver === 'none' || search.driver === '') return 'none selected'
  return search.label || search.driver
}
