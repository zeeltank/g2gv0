'use client'

import type { ReactNode } from 'react'
import { Bot, Globe } from 'lucide-react'

export type ConnectorCategory = 'social' | 'llm'

/** Two focused views over the existing social connector and LLM delivery panels. */
export function ConnectorCategorySwitch({
  value,
  onChange,
  socialContent,
  llmContent,
}: {
  value: ConnectorCategory
  onChange: (category: ConnectorCategory) => void
  socialContent: ReactNode
  llmContent: ReactNode
}) {
  const choices = [
    { id: 'social' as const, label: 'Social Media Connectors', detail: 'LinkedIn, YouTube, Facebook, Instagram and web sources.', Icon: Globe },
    { id: 'llm' as const, label: 'LLM Connectors', detail: 'Claude, ChatGPT/GPT, DeepSeek and Gemini signal deliveries.', Icon: Bot },
  ]

  return (
    <section aria-labelledby="connector-workspace-heading" className="space-y-5" data-testid="connector-workspace">
      <h2 id="connector-workspace-heading" className="sr-only">Connectors</h2>

      <div role="tablist" aria-label="Connector categories" className="grid grid-cols-1 gap-1 rounded-2xl border border-border bg-muted/50 p-1 sm:grid-cols-2">
        {choices.map(({ id, label, detail, Icon }) => {
          const selected = value === id
          return (
            <button
              key={id}
              id={`connector-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`connector-panel-${id}`}
              title={detail}
              onClick={() => onChange(id)}
              className={`flex min-h-12 items-center justify-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? 'border border-border bg-card text-foreground shadow-sm' : 'border border-transparent text-muted-foreground hover:bg-card/60 hover:text-foreground'}`}
              data-testid={`connector-tab-${id}`}
            >
              <Icon className="size-4.5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
              <span className="sr-only">{detail}</span>
            </button>
          )
        })}
      </div>

      <div
        id="connector-panel-social"
        role="tabpanel"
        aria-labelledby="connector-tab-social"
        hidden={value !== 'social'}
        className="min-w-0"
        data-testid="connector-panel-social"
      >
        {socialContent}
      </div>
      <div
        id="connector-panel-llm"
        role="tabpanel"
        aria-labelledby="connector-tab-llm"
        hidden={value !== 'llm'}
        className="min-w-0"
        data-testid="connector-panel-llm"
      >
        {llmContent}
      </div>
    </section>
  )
}
