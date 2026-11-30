import { useState } from 'react'
import { ContactSection } from '@/components/domain/signals/signal-contact-section'
import type { Opportunity } from '@/services/signals/opportunities'
import { signalReviewService } from '@/services/signal-review/signal-review-service'
import type { SignalCardService } from '@/components/domain/signals/signal-card-actions'

type SearchFn = (id: number) => Promise<{ status: number; message: string }>

/**
 * The two contact actions of one signal: ask for a public-web contact search, and reload the signal to show what it found.
 * Neither action touches the signal's status; a failure only shows a message and the signal stays exactly as it was.
 * The card holds one of these so its compact footer's "Find contacts" and the expanded contact section share one busy state and one message.
 */
export function useSignalContactSearch({ signal, service, onChanged, search = signalReviewService.researchContacts }: {
  signal: Opportunity
  service: Pick<SignalCardService, 'get'>
  onChanged: (next: Opportunity) => void
  search?: SearchFn
}) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const onSearch = async () => {
    setBusy(true)
    setNotice(null)
    try {
      const res = await search(signal.id)
      setNotice(res.message)
    } catch (e) {
      setNotice(e instanceof Error && e.message ? e.message : 'The contact search could not be started.')
    } finally {
      setBusy(false)
    }
  }

  const onRefresh = async () => {
    setBusy(true)
    try {
      const res = await service.get(signal.id)
      const next = (res as unknown as { data?: Opportunity }).data
      if (next) onChanged(next)
      setNotice(next?.contact?.contacts?.length ? null : 'Nothing found yet. Searching can take a minute.')
    } catch (e) {
      setNotice(e instanceof Error && e.message ? e.message : 'Could not reload the signal.')
    } finally {
      setBusy(false)
    }
  }

  return { busy, notice, onSearch, onRefresh }
}

export type SignalContactSearch = ReturnType<typeof useSignalContactSearch>

/** The contact box of one signal, with its two actions. Uses the card's shared `controller` when given, else its own. */
export function SignalContactPanel({ signal, service, onChanged, search, controller, hideEmpty = false }: {
  signal: Opportunity
  service: Pick<SignalCardService, 'get'>
  onChanged: (next: Opportunity) => void
  search?: SearchFn
  controller?: SignalContactSearch
  /** The expanded card passes true: a missing detail is not printed. */
  hideEmpty?: boolean
}) {
  const own = useSignalContactSearch({ signal, service, onChanged, search })
  const c = controller ?? own

  return <ContactSection c={signal.contact} onSearch={c.onSearch} onRefresh={c.onRefresh} busy={c.busy} notice={c.notice} hideEmpty={hideEmpty} />
}
