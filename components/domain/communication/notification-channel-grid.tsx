'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, Lock } from 'lucide-react'

import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { SectionBlock, SectionHint, ToggleRow } from '@/components/settings/sections/section-primitives'
import { useLaravelContext } from '@/hooks/use-agentic'
import { describeCell, visibleChannels, withCell } from '@/lib/communication/preferences'
import type { CommunicationPreferences, PreferenceChannel } from '@/lib/communication/types'
import { isLaravelContextReady } from '@/lib/laravel-context'
import { accountService } from '@/services/account'

const SIGNED_OUT = 'Your session has expired. Please sign in again to see your choices.'

/**
 * My Profile > Notifications, the channel dimension: for each kind of message, which channels it may reach you on.
 *
 * A cell the organisation has fixed is drawn locked with the organisation's reason, and cannot be changed (the server refuses it as well). A switch that the server
 * refuses is put back and the refusal is shown in its own words. The master e-mail switch and the ten event switches above keep their own calls: nothing here
 * touches them.
 */
export function NotificationChannelGrid() {
  const resolveContext = useLaravelContext()
  const [data, setData] = useState<CommunicationPreferences | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState<string | null>(null)
  const [token, setToken] = useState(0)

  useEffect(() => {
    let cancelled = false
    const context = resolveContext()

    if (!isLaravelContextReady(context)) {
      // Nothing is requested without a session; the answer is a sentence, not an empty grid.
      Promise.resolve().then(() => {
        if (cancelled) return
        setError(SIGNED_OUT)
        setLoading(false)
      })

      return () => {
        cancelled = true
      }
    }

    accountService
      .communicationPreferences(context)
      .then((answer) => {
        if (cancelled) return
        setData(answer.data)
        setError(null)
        setLoading(false)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setError(cause instanceof Error ? cause.message : 'Your channel choices could not be loaded.')
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [resolveContext, token])

  async function change(category: string, channel: PreferenceChannel, on: boolean) {
    if (!data) return

    const before = data
    const context = resolveContext()

    if (!isLaravelContextReady(context)) {
      setProblem(SIGNED_OUT)
      return
    }

    setProblem(null)
    // Drawn at once, and put back if the server says no.
    setData(withCell(before, category, channel, on))

    try {
      const answer = await accountService.setCommunicationPreference(context, category, channel, on)
      setData(answer.data)
    } catch (cause) {
      setData(before)
      setProblem(cause instanceof Error ? cause.message : 'That choice could not be saved. Try again.')
    }
  }

  if (loading && !data) {
    return (
      <SectionBlock title="Where you get messages" description="Choose the channel each kind of message may reach you on.">
        <Skeleton className="h-32 w-full" />
      </SectionBlock>
    )
  }

  if (!data) {
    return (
      <ErrorState
        title="Your channel choices could not be loaded"
        description={error ?? 'Nothing has been changed. Try again.'}
        retry={() => {
          setLoading(true)
          setToken((value) => value + 1)
        }}
      />
    )
  }

  const channels = visibleChannels(data.categories)

  return (
    <SectionBlock
      title="Where you get messages"
      description="Choose the channel each kind of message may reach you on. A choice with a lock is set by your organisation."
    >
      {problem && (
        <p role="alert" className="mb-3 flex items-start gap-2 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{problem}</span>
        </p>
      )}

      {data.categories.length === 0 && <SectionHint>Your organisation has no message choices to show yet.</SectionHint>}

      <div className="space-y-3">
        {data.categories.map((category) => (
          <fieldset key={category.key} className="overflow-hidden rounded-lg border border-border bg-surface-muted/40">
            <legend className="sr-only">{category.label}</legend>
            <div className="border-b border-border px-4 py-3" aria-hidden="true">
              <p className="text-sm font-medium text-foreground">{category.label}</p>
              {category.description && <p className="mt-0.5 text-sm text-muted-foreground">{category.description}</p>}
            </div>
            <div className="divide-y divide-border/60">
              {channels.map((channel) => {
                const view = describeCell(category.channels[channel.id])
                if (!view) return null

                return (
                  <div key={channel.id}>
                    <ToggleRow
                      label={channel.label}
                      description={view.reason ?? undefined}
                      checked={view.checked}
                      disabled={view.disabled}
                      onChange={(next) => void change(category.key, channel.id, next)}
                    />
                    {view.disabled && (
                      <p className="-mt-2 flex items-center gap-1.5 px-3 pb-3 text-xs text-muted-foreground">
                        <Lock className="size-3.5" aria-hidden="true" />
                        Set by your organisation
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </fieldset>
        ))}
      </div>
    </SectionBlock>
  )
}
