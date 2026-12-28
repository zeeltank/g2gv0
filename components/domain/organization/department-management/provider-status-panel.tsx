'use client'

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, CircleAlert, Loader2, PlugZap } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { LaravelContext } from '@/lib/laravel-context'
import { ApiError } from '@/services/core'
import { opportunitiesService, type ProviderCheck, type ProvidersResponse } from '@/services/signals/opportunities'
import { Fact, Notice, Surface } from './signals-ui'
import { SearchProviderSection } from './search-provider-section'
import { activeProviderLabel, connectionState } from '@/lib/signals/search-provider-model'

type Data = ProvidersResponse['data']

function when(value?: string | null) {
  if (!value) return 'never'
  return new Date(value).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function ProviderCard({
  title,
  configured,
  test,
  facts,
  testing,
  canTest,
  onTest,
}: {
  title: string
  configured: boolean
  test: ProviderCheck | null
  facts: { label: string; value: string }[]
  testing: boolean
  canTest: boolean
  onTest: () => void
}) {
  const state = connectionState(configured, test)
  return (
    <div className="min-w-0 space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <Badge variant={state.variant} className="gap-1">
          {test?.ok ? <CheckCircle2 className="size-3" /> : !configured || test ? <CircleAlert className="size-3" /> : null}
          {state.label}
        </Badge>
      </div>

      <dl className="grid gap-3 @lg:grid-cols-2">
        {facts.map((f) => <Fact key={f.label} label={f.label}>{f.value}</Fact>)}
        <Fact label="Last successful test">{when(test?.last_success_at)}</Fact>
      </dl>

      {test && !test.ok && <Notice tone="error">{test.message}</Notice>}
      {test?.ok && <p className="text-xs leading-relaxed text-muted-foreground">{test.message}{test.results ? ` (${test.results} results)` : ''} Tested {when(test.tested_at)} in {test.latency_ms} ms.</p>}

      {canTest && (
        <Button size="sm" variant="outline" onClick={onTest} disabled={testing}>
          {testing ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <PlugZap className="mr-1.5 size-3.5" />}
          {testing ? 'Testing…' : 'Test connection'}
        </Button>
      )}
    </div>
  )
}

export function ProviderStatusPanel({ context, canTest, onChanged }: { context: LaravelContext; canTest: boolean; onChanged?: () => void }) {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [testing, setTesting] = useState(false)

  const load = useCallback(async () => {
    try {
      setData((await opportunitiesService.getProviders(context)).data)
      setError('')
    } catch (cause) {
      setError(cause instanceof ApiError || cause instanceof Error ? cause.message : 'Could not load provider status.')
    }
  }, [context])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- Intentional: load status on mount
  useEffect(() => { void load() }, [load])

  const reload = useCallback(async () => {
    await load()
    onChanged?.()
  }, [load, onChanged])

  async function testAi() {
    if (testing) return
    setTesting(true)
    try {
      await opportunitiesService.testProvider(context, 'ai')
      await reload()
    } catch (cause) {
      setError(cause instanceof ApiError || cause instanceof Error ? cause.message : 'The test could not be run.')
    } finally {
      setTesting(false)
    }
  }

  if (error && !data) return <Notice tone="error">{error}</Notice>
  if (!data) return <Skeleton className="h-40 w-full rounded-xl" />

  const { ai, search, runtime, schedule } = data

  return (
    <section aria-label="Connections" className="space-y-3">
      <Surface>
        <div className="divide-y divide-border/60">
          <ProviderCard
            title="AI provider"
            configured={ai.configured}
            test={ai.last_test}
            testing={testing}
            canTest={canTest}
            onTest={() => void testAi()}
            facts={[
              { label: 'Provider', value: ai.provider_label ?? 'Not selected' },
              { label: 'Model', value: ai.model ?? '—' },
              { label: 'Status', value: ai.configured ? 'Configured' : 'Not configured' },
            ]}
          />
          <SearchProviderSection context={context} search={search} canTest={canTest} reload={reload} />
        </div>
        <div className="border-t border-border/60 p-4">
          <dl className="grid gap-4 @xl:grid-cols-2 text-xs">
            <Fact label="Daily Schedule">
              {schedule.enabled ? `${schedule.frequency} at ${schedule.time} ${schedule.timezone}` : 'Manual on-demand research'}
            </Fact>
            <Fact label="Search Engine">{activeProviderLabel(search)}</Fact>
          </dl>
        </div>
      </Surface>

      {error && <Notice tone="error">{error}</Notice>}
    </section>
  )
}
