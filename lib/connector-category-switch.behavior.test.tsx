import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from './scaffolds/dom-test-kit'

describe('the two connector workspaces', () => {
  afterEach(disposeAll)

  it('opens one category at a time with a clear selected state and keeps a way to switch back', async () => {
    const k = await kit()
    const { ConnectorCategorySwitch } = await import('@/components/domain/signals/connector-category-switch')
    let selected: 'social' | 'llm' = 'social'
    const render = () => k.h(ConnectorCategorySwitch, {
        value: selected,
        onChange: (category: 'social' | 'llm') => { selected = category },
        socialContent: k.h('div', { 'data-testid': 'social-only' }, 'LinkedIn and YouTube actions'),
        llmContent: k.h('div', { 'data-testid': 'llm-only' }, 'Claude delivery history and retry'),
    })
    await k.render(render())

    const socialTab = k.one('[data-testid="connector-tab-social"]')!
    const llmTab = k.one('[data-testid="connector-tab-llm"]')!
    assert.equal(socialTab.getAttribute('aria-selected'), 'true')
    assert.equal(llmTab.getAttribute('aria-selected'), 'false')
    assert.equal(k.one('[data-testid="connector-panel-social"]')?.hasAttribute('hidden'), false)
    assert.equal(k.one('[data-testid="connector-panel-llm"]')?.hasAttribute('hidden'), true)
    assert.ok(k.one('[data-testid="social-only"]'))
    assert.equal(k.one('[data-testid="llm-only"]')?.closest('[role="tabpanel"]')?.hasAttribute('hidden'), true, 'LLM history and actions are hidden from the social view')

    await k.click(llmTab)
    assert.equal(selected, 'llm', 'the LLM option changes the selected category')
    await k.render(render())
    assert.equal(llmTab.getAttribute('aria-selected'), 'true')
    assert.equal(socialTab.getAttribute('aria-selected'), 'false')
    assert.equal(k.one('[data-testid="connector-panel-social"]')?.hasAttribute('hidden'), true)
    assert.equal(k.one('[data-testid="connector-panel-llm"]')?.hasAttribute('hidden'), false)
    assert.ok(k.one('[data-testid="llm-only"]'))
    assert.equal(k.one('[data-testid="social-only"]')?.closest('[role="tabpanel"]')?.hasAttribute('hidden'), true, 'social settings and sync controls are hidden from the LLM view')

    await k.click(socialTab)
    assert.equal(selected, 'social', 'the social option switches back')
    await k.render(render())
    assert.equal(k.one('[data-testid="connector-panel-social"]')?.hasAttribute('hidden'), false)
    assert.equal(k.one('[data-testid="connector-panel-llm"]')?.hasAttribute('hidden'), true)
  })
})
