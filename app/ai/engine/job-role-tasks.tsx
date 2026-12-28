'use client'

/**
 * "Do a job role's tasks": pick the role, its details and tasks come from the organisation's own library, and one button
 * gives them to the task agent. Nothing has to be typed, and nothing is changed without the agent asking.
 */

import { useEffect, useMemo, useState } from 'react'

import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { competencyLibrariesService, type JobroleDetail, type JobroleRow } from '@/services/competency/libraries'

/** The agent takes at most this much text, and does a few tasks well rather than many badly. */
const MAX_LENGTH = 2000
const MAX_TASKS = 8

const cut = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text)

function requirementFor(detail: JobroleDetail, tasks: string[]): string {
  const { record } = detail
  return [
    `Complete the tasks of the job role "${record.jobrole}" (job role id ${record.id}${record.department ? `, department ${record.department}` : ''}).`,
    record.description ? `About the role: ${cut(record.description, 250)}` : '',
    'Tasks:',
    ...tasks.map((t, i) => `${i + 1}. ${cut(t, 140)}`),
    'Do them one at a time, only where this application allows it, using my organisation\'s data. Ask me if information is missing. Ask permission before adding or changing anything.',
    'At the end list each task as completed, partly done, or not done, with the reason.',
  ].filter(Boolean).join('\n')
}

export function JobRoleTasks({ disabled, onStart }: { disabled: boolean; onStart: (requirement: string) => void }) {
  const context = useMemo(() => getLaravelContext(), [])
  const [open, setOpen] = useState(false)
  const [roles, setRoles] = useState<JobroleRow[]>([])
  const [detail, setDetail] = useState<JobroleDetail | null>(null)
  const [picked, setPicked] = useState<number[]>([])
  const [loading, setLoading] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open || roles.length > 0 || !isLaravelContextReady(context)) return
    let gone = false
    async function load() {
      setLoading('Loading job roles…')
      try {
        const all: JobroleRow[] = []
        let page = 1
        let last = 1
        do {
          const res = await competencyLibrariesService.list<JobroleRow>(context, 'jobrole', { page, per_page: 200 })
          all.push(...res.data)
          last = res.pagination.last_page
          page += 1
        } while (page <= last && page <= 10)
        if (!gone) setRoles(all.sort((a, b) => a.jobrole.localeCompare(b.jobrole)))
      } catch {
        if (!gone) setError('The job roles could not be loaded. Close this and open it again.')
      } finally {
        if (!gone) setLoading('')
      }
    }
    void load()
    return () => { gone = true }
  }, [open, roles.length, context])

  async function choose(id: number) {
    setDetail(null)
    setError('')
    if (!id) return
    setLoading('Loading the role and its tasks…')
    try {
      const res = await competencyLibrariesService.get<JobroleDetail>(context, 'jobrole', id)
      setDetail(res.data)
      setPicked(res.data.tasks.slice(0, 5).map((t) => t.id))
    } catch {
      setError('This job role could not be loaded.')
    } finally {
      setLoading('')
    }
  }

  const tasks = detail ? detail.tasks.filter((t) => picked.includes(t.id)).map((t) => t.task) : []
  const requirement = detail ? requirementFor(detail, tasks) : ''
  const tooLong = requirement.length > MAX_LENGTH

  return (
    <section className="mt-4 rounded-lg border border-border bg-card p-4" data-testid="engine-jobrole">
      <button type="button" onClick={() => setOpen(!open)} className="text-sm font-semibold text-foreground">
        Do the tasks of a job role {open ? '▴' : '▾'}
      </button>

      {open && (
        <div className="mt-3">
          <select aria-label="Job role" onChange={(e) => void choose(Number(e.target.value))} className="w-full rounded-md border border-border bg-background p-2 text-sm" defaultValue="">
            <option value="">Choose a job role…</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.jobrole}{r.department ? ` (${r.department})` : ''}</option>)}
          </select>
          {loading && <p className="mt-2 text-xs text-muted-foreground">{loading}</p>}
          {error && <p className="mt-2 text-xs text-red-700" role="alert">{error}</p>}

          {detail && (
            <div className="mt-3">
              <p className="text-xs text-muted-foreground">{detail.record.description}</p>
              {detail.tasks.length === 0 ? (
                <p className="mt-2 text-sm text-foreground">This job role has no tasks recorded. Add them under Roles, Tasks &amp; Skills first.</p>
              ) : (
                <>
                  <p className="mt-2 text-sm font-medium text-foreground">{detail.tasks.length} task(s). Choose up to {MAX_TASKS} for one run.</p>
                  <ul className="mt-1 max-h-64 space-y-1 overflow-y-auto">
                    {detail.tasks.map((t) => (
                      <li key={t.id}>
                        <label className="flex gap-2 text-sm text-foreground">
                          <input
                            type="checkbox"
                            checked={picked.includes(t.id)}
                            disabled={!picked.includes(t.id) && picked.length >= MAX_TASKS}
                            onChange={(e) => setPicked(e.target.checked ? [...picked, t.id] : picked.filter((x) => x !== t.id))}
                          />
                          <span>{t.task}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  {tooLong && <p className="mt-2 text-xs text-red-700">These tasks are too long for one run; untick one or two.</p>}
                  <button
                    type="button"
                    disabled={disabled || tasks.length === 0 || tooLong}
                    onClick={() => onStart(requirement)}
                    className="mt-3 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
                  >
                    Make an agent and complete {tasks.length} task(s)
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
