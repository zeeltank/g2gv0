'use client'

import { useState } from 'react'
import { CheckCircle2, CircleAlert, Loader2, PlugZap } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  activeProviderLabel, connectionState, hasUnsavedChanges, savePayload, searxngForm,
  type SearchProviderId, type SearxngForm, type TimeRangeSetting,
} from '@/lib/signals/search-provider-model'
import type { LaravelContext } from '@/lib/laravel-context'
import { opportunitiesService, type ProvidersResponse } from '@/services/signals/opportunities'
import { Fact, Notice } from './signals-ui'

type Search = ProvidersResponse['data']['search']

const selectClass = 'h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground'

function when(value?: string | null) {
  if (!value) return 'never'
  return new Date(value).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const message = (cause: unknown, fallback: string) => (cause instanceof Error && cause.message ? cause.message : fallback)

/** Choose Tavily or SearXNG for every Market Signals web search, set SearXNG up, and prove either one with a real request. */
export function SearchProviderSection({
  context, search, canTest, reload,
}: {
  context: LaravelContext
  search: Search
  canTest: boolean
  reload: () => Promise<void>
}) {
  const [picked, setPicked] = useState<SearchProviderId | null>(null)
  const [form, setForm] = useState<SearxngForm>(() => searxngForm(search.searxng_settings))
  const [busy, setBusy] = useState<'save' | SearchProviderId | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')

  const active = search.driver
  const chosen: SearchProviderId = picked ?? (active === 'searxng' ? 'searxng' : 'tavily')
  const dirty = hasUnsavedChanges(search.searxng_settings, form)
  const canSave = chosen !== active || search.source !== 'tenant' || (chosen === 'searxng' && dirty)
  const set = <K extends keyof SearxngForm>(key: K, value: SearxngForm[K]) => setForm((f) => ({ ...f, [key]: value }))

  async function save() {
    if (busy) return
    setBusy('save')
    setError('')
    setSaved('')
    try {
      const response = await opportunitiesService.saveSearchProvider(context, savePayload(chosen, form))
      setForm(searxngForm(response.data.searxng_settings))
      setSaved(response.message)
      await reload()
    } catch (cause) {
      setError(message(cause, 'The provider could not be saved.'))
    } finally {
      setBusy(null)
    }
  }

  async function test(id: SearchProviderId) {
    if (busy) return
    setBusy(id)
    setError('')
    setSaved('')
    try {
      await opportunitiesService.testProvider(context, 'search', id)
      await reload()
    } catch (cause) {
      setError(message(cause, 'The test could not be run.'))
    } finally {
      setBusy(null)
    }
  }

  const activeTest = search.last_test

  return (
    <div className="min-w-0 space-y-4 p-5">
      <div className="space-y-1">
        <h4 className="text-sm font-semibold text-foreground">Web search provider</h4>
        <p className="text-sm text-foreground">Active Web Search Provider: <strong>{activeProviderLabel(search)}</strong></p>
        <p className="text-xs text-muted-foreground">
          Used by every Market Signals web search, including scheduled and background ones. Last successful test: {when(activeTest?.last_success_at)}.
        </p>
      </div>

      {search.source === 'unreadable' && (
        <Notice tone="error">The saved choice cannot be read, so web search is stopped. Choose a provider and save it again.</Notice>
      )}

      <div role="radiogroup" aria-label="Web search provider" className="grid gap-3 @2xl:grid-cols-2">
        {search.providers.map((p) => {
          const state = connectionState(p.configured, p.last_test)
          return (
            <div key={p.id} className={`space-y-3 rounded-lg border p-4 ${chosen === p.id ? 'border-primary ring-1 ring-primary' : 'border-border/60'}`}>
              <button type="button" role="radio" aria-checked={chosen === p.id} onClick={() => { setPicked(p.id); setSaved('') }} className="block w-full space-y-1 text-left">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{p.name}</span>
                  <span className="flex gap-1">
                    {p.selected && <Badge variant="success">Active</Badge>}
                    <Badge variant={state.variant} className="gap-1">
                      {p.last_test?.ok ? <CheckCircle2 className="size-3" /> : !p.configured || p.last_test ? <CircleAlert className="size-3" /> : null}
                      {state.label}
                    </Badge>
                  </span>
                </span>
                <span className="block text-xs leading-relaxed text-muted-foreground">{p.description}</span>
              </button>
              <dl className="grid gap-2 text-xs @lg:grid-cols-2">
                <Fact label="Configuration">{p.configured ? (p.key_masked ? `Key ${p.key_masked}` : 'Set up') : 'Not set up'}</Fact>
                <Fact label="Last successful test">{when(p.last_test?.last_success_at)}</Fact>
              </dl>
              {p.last_test && !p.last_test.ok && <Notice tone="error">{p.last_test.message}</Notice>}
              {p.last_test?.ok && (
                <p className="text-xs text-muted-foreground">{p.last_test.message} Tested {when(p.last_test.tested_at)} in {p.last_test.latency_ms} ms.</p>
              )}
              {canTest && (
                <Button size="sm" variant="outline" onClick={() => void test(p.id)} disabled={busy !== null || (p.id === 'searxng' && dirty)}>
                  {busy === p.id ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <PlugZap className="mr-1.5 size-3.5" />}
                  {busy === p.id ? 'Testing…' : p.id === 'searxng' && dirty ? 'Save before testing' : 'Test connection'}
                </Button>
              )}
            </div>
          )
        })}
      </div>

      {chosen === 'searxng' && (
        <div className="grid gap-3 rounded-lg border border-border/60 p-4 @2xl:grid-cols-2">
          <div className="space-y-1 @2xl:col-span-2">
            <Label htmlFor="sx-url">SearXNG base URL</Label>
            <Input id="sx-url" value={form.base_url} onChange={(e) => set('base_url', e.target.value)} placeholder="https://search.example.com" autoComplete="off" />
            {search.searxng_settings.server_default_available && (
              <p className="text-xs text-muted-foreground">Leave empty to use the instance set up on the server.</p>
            )}
          </div>
          <div className="space-y-1 @2xl:col-span-2">
            <Label htmlFor="sx-token">Access token (only if your SearXNG is behind a proxy that asks for one)</Label>
            <Input id="sx-token" type="password" value={form.token} onChange={(e) => set('token', e.target.value)} autoComplete="new-password"
              placeholder={search.searxng_settings.token_saved ? 'Saved. Leave empty to keep it' : 'None'} />
            {search.searxng_settings.token_saved && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={form.clear_token} onChange={(e) => set('clear_token', e.target.checked)} />
                Remove the saved token
              </label>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="sx-connect">Connection timeout (seconds)</Label>
            <Input id="sx-connect" type="number" min={1} max={15} value={form.connect_timeout} onChange={(e) => set('connect_timeout', e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sx-timeout">Search timeout (seconds)</Label>
            <Input id="sx-timeout" type="number" min={3} max={60} value={form.timeout} onChange={(e) => set('timeout', e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sx-language">Default language</Label>
            <Input id="sx-language" value={form.language} onChange={(e) => set('language', e.target.value)} placeholder="auto, all, en, en-IN, hi" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sx-results">Result limit per search</Label>
            <Input id="sx-results" type="number" min={1} max={50} value={form.results} onChange={(e) => set('results', e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sx-safe">Safe search</Label>
            <select id="sx-safe" className={selectClass} value={form.safesearch} onChange={(e) => set('safesearch', e.target.value)}>
              <option value="0">Off</option>
              <option value="1">Moderate</option>
              <option value="2">Strict</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sx-range">Time range</Label>
            <select id="sx-range" className={selectClass} value={form.time_range} onChange={(e) => set('time_range', e.target.value as TimeRangeSetting)}>
              <option value="auto">Match each search (recommended)</option>
              <option value="none">No time limit</option>
              <option value="day">Past day</option>
              <option value="month">Past month</option>
              <option value="year">Past year</option>
            </select>
          </div>
          <div className="space-y-1 @2xl:col-span-2">
            <Label htmlFor="sx-engines">Engines (optional, comma separated)</Label>
            <Input id="sx-engines" value={form.engines} onChange={(e) => set('engines', e.target.value)} placeholder="Empty: the instance's news or general engines" />
          </div>
        </div>
      )}

      {chosen === 'tavily' && <p className="text-xs text-muted-foreground">Tavily uses the API keys set on the server. Nothing else is needed here.</p>}

      {error && <Notice tone="error">{error}</Notice>}
      {saved && <p role="status" className="text-xs text-muted-foreground">{saved}</p>}

      <Button size="sm" onClick={() => void save()} disabled={busy !== null || !canSave}>
        {busy === 'save' && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
        {chosen === active ? 'Save settings' : `Use ${chosen === 'searxng' ? 'SearXNG' : 'Tavily'}`}
      </Button>
    </div>
  )
}
