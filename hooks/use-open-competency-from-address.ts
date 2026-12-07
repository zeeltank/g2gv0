'use client'

import { useEffect, useRef } from 'react'

/**
 * Opens the competency the ADDRESS asks for - once (FO2, 5 Dec 2026; the approval queue's "Open in Competency Library" sends `?competency_id=12&competency=...`, and so does the Employee Directory).
 *
 * `competencyId` is what `useCompetencyFocus()` read from the address (digits only, or null). The first time a given id arrives it is loaded and handed to `onOpen`; then `onDone` runs so the
 * screen can take the id out of the address (otherwise closing the drawer and coming back would open it again). The same id is never opened twice, whatever re-renders happen, and under React
 * StrictMode's double run in development it still opens exactly once.
 *
 * A competency that cannot be loaded (deleted, another organisation's, or a failed read) is reported to `onMissing`, never thrown: the screen simply shows its list and says so.
 *
 * The callbacks are read through a ref, so passing new functions on every render neither re-runs the effect nor drops the answer that is on its way.
 */
export function useOpenCompetencyFromAddress<T>(
  competencyId: string | null,
  load: (id: number) => Promise<T | null | undefined>,
  onOpen: (item: T) => void,
  onDone: () => void,
  onMissing?: (id: number) => void,
): void {
  const handled = useRef<string | null>(null)
  const alive = useRef(false)
  const latest = useRef({ load, onOpen, onDone, onMissing })

  // Kept current after each render; read only when the effect below fires.
  useEffect(() => {
    latest.current = { load, onOpen, onDone, onMissing }
  })

  // `alive` is true whenever the component is mounted - including the second run of StrictMode's mount / unmount / mount, which happens before an answer can arrive.
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  useEffect(() => {
    if (competencyId === null || handled.current === competencyId) return
    handled.current = competencyId

    const id = Number(competencyId)
    if (!Number.isInteger(id) || id <= 0) {
      latest.current.onDone()
      return
    }

    latest.current
      .load(id)
      .then((item) => {
        if (!alive.current) return
        if (item) latest.current.onOpen(item)
        else latest.current.onMissing?.(id)
      })
      .catch(() => {
        if (alive.current) latest.current.onMissing?.(id)
      })
      .finally(() => {
        if (alive.current) latest.current.onDone()
      })
  }, [competencyId])
}
