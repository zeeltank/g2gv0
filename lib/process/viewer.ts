/**
 * Who is looking: the signed-in person's id, read from the session the login stored. Plain function, no hook, so a screen that is handed a different person (a test, an embed)
 * can say so, and a screen that is not reads the real one.
 */

import { readLaravelSession } from '@/lib/laravel-session'

export function currentUserId(): number | null {
  const id = Number(readLaravelSession()?.user_id)

  return Number.isFinite(id) && id > 0 ? id : null
}
