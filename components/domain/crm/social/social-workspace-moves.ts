'use client'

/**
 * Moving a post by dragging it on the calendar.
 *
 * The post is shown at its new time straight away (and frozen, with a spinner on its chip) while the server is asked. If the server refuses, the post goes back to where it was and
 * the server's own sentence is shown. If it accepts, what the server answered replaces what was guessed, and a message says where the post is now, with an Undo that moves it back.
 */
import { useCallback, useState } from 'react'
import type { LaravelContext } from '@/lib/laravel-context'
import { withMovedTime, type DragRule } from '@/lib/social/calendar-model'
import { errorSentence } from '@/lib/social/workspace-errors'
import { socialService, type SocialCalendarItem, type SocialPost } from '@/services/social'
import { formatWhen, postTime } from './social-platform'
import type { MoveRequest } from './social-calendar'
import type { WorkspaceToast } from './social-workspace-toast'

export type Notify = (message: string, tone?: 'success' | 'error', action?: WorkspaceToast['action']) => void

function call(context: LaravelContext, id: number, via: NonNullable<DragRule['via']>, to: Date): Promise<{ data: SocialPost }> {
  const iso = to.toISOString()
  return via === 'schedule' ? socialService.act(context, id, 'schedule', { scheduled_for: iso }) : socialService.plan(context, id, iso)
}

/** The server's post, as a calendar item sitting where the server says it is (falling back to where it was dropped). */
function itemFrom(post: SocialPost, before: SocialCalendarItem, dropped: Date): SocialCalendarItem {
  const { at } = postTime(post)
  const { events: _events, ...rest } = post
  void _events
  return { ...rest, at: (at ?? dropped).toISOString(), at_kind: before.at_kind }
}

export function useCalendarMoves({ context, items, replaceItem, reload, notify }: {
  context: LaravelContext
  items: readonly SocialCalendarItem[]
  replaceItem: (id: number, item: SocialCalendarItem) => void
  reload: () => void
  notify: Notify
}) {
  const [movingId, setMovingId] = useState<number | null>(null)

  const move = useCallback(async (request: MoveRequest) => {
    const before = items.find((item) => item.id === request.postId)
    if (!before) return
    setMovingId(before.id)
    replaceItem(before.id, withMovedTime(before, request.to, request.via))
    try {
      const answer = await call(context, before.id, request.via, request.to)
      replaceItem(before.id, itemFrom(answer.data, before, request.to))
      notify(`Moved to ${formatWhen(request.to)}`, 'success', {
        label: 'Undo',
        run: () => {
          const back = new Date(before.at)
          setMovingId(before.id)
          replaceItem(before.id, before)
          call(context, before.id, request.via, back)
            .then((undone) => {
              replaceItem(before.id, itemFrom(undone.data, before, back))
              notify(`Moved back to ${formatWhen(back)}`)
            })
            .catch((reason) => {
              replaceItem(before.id, withMovedTime(before, request.to, request.via))
              notify(errorSentence(reason, 'The move could not be undone.'), 'error')
              reload()
            })
            .finally(() => setMovingId(null))
        },
      })
    } catch (reason) {
      replaceItem(before.id, before)
      notify(errorSentence(reason, 'The post could not be moved.'), 'error')
    } finally {
      setMovingId(null)
      reload()
    }
  }, [context, items, replaceItem, reload, notify])

  return { movingId, move }
}
