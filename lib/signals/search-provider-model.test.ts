import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activeProviderLabel, connectionState, hasUnsavedChanges, savePayload, searxngForm, type SearxngSettings } from './search-provider-model'

const saved: SearxngSettings = {
  base_url: 'https://searx.example.com', server_default_available: false, token_saved: true, timeout: 20, connect_timeout: 5,
  language: 'auto', results: 20, safesearch: 1, time_range: 'auto', engines: '',
}

test('choosing Tavily sends no SearXNG settings', () => {
  assert.deepEqual(savePayload('tavily', searxngForm(saved)), { provider: 'tavily' })
})

test('a blank token is left out, so the saved one is kept', () => {
  const body = savePayload('searxng', searxngForm(saved))
  assert.equal('token' in body.searxng!, false)
  assert.equal(body.searxng!.base_url, 'https://searx.example.com')
  assert.equal(body.searxng!.timeout, 20)
})

test('a typed token is sent, and removing is explicit', () => {
  assert.equal(savePayload('searxng', { ...searxngForm(saved), token: ' abc ' }).searxng!.token, 'abc')
  assert.equal(savePayload('searxng', { ...searxngForm(saved), clear_token: true }).searxng!.clear_token, true)
})

test('unsaved changes are noticed', () => {
  assert.equal(hasUnsavedChanges(saved, searxngForm(saved)), false)
  assert.equal(hasUnsavedChanges(saved, { ...searxngForm(saved), results: '5' }), true)
})

test('configured is not connected until a test succeeded', () => {
  assert.equal(connectionState(true, null).label, 'Configured, not tested')
  assert.equal(connectionState(true, { ok: true }).label, 'Connected')
  assert.equal(connectionState(true, { ok: false }).label, 'Test failed')
  assert.equal(connectionState(false, { ok: true }).label, 'Not configured')
})

test('the active provider is named', () => {
  assert.equal(activeProviderLabel({ driver: 'searxng', label: 'SearXNG' }), 'SearXNG')
  assert.equal(activeProviderLabel({ driver: 'none' }), 'none selected')
})
