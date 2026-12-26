'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { readTemplatePayload, templateNameProblem, type TaskTemplate, type TemplatePayload } from '@/lib/task/task-template'
import { taskService } from '@/services/task'

/**
 * The templates of the Assign Task form: "Use a template" fills the form in, "Save as template" keeps what is in it, and a manager or an administrator can delete one.
 *
 * It lives INSIDE the form (a new assignment only), not on a screen of its own. A template holds no person: choosing one never changes who the task is for (see
 * lib/task/task-template.ts). Whether the delete control is shown is the server's answer (`can_delete`), not a guess from the person's role here; the server refuses the delete
 * to anybody else as well.
 */
export function TaskTemplateBar({ open, hasTitle, defaultName, buildPayload, onApply }: {
  /** The form is open: the templates are read when it opens. */
  open: boolean
  /** Whether the form has a title: a template without one is no use. */
  hasTitle: boolean
  /** What the name box starts with (the title). */
  defaultName: string
  /** The form as a template, read when Save is pressed. */
  buildPayload: () => TemplatePayload
  /** Fills the form in. Answers a sentence for what it left out, or ''. */
  onApply: (payload: TemplatePayload) => Promise<string>
}) {
  const [templates, setTemplates] = useState<TaskTemplate[]>([])
  const [canDelete, setCanDelete] = useState(false)
  const [loaded, setLoaded] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [pickedId, setPickedId] = useState('')
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async (): Promise<void> => {
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) { setLoaded('failed'); return }
    try {
      const response = await taskService.getTaskTemplates(context)
      setTemplates(Array.isArray(response.data?.templates) ? response.data.templates : [])
      setCanDelete(response.data?.can_delete === true)
      setLoaded('ready')
    } catch {
      setLoaded('failed')
    }
  }, [])

  useEffect(() => {
    if (!open) return
    let active = true
    // Deferred so the load's first setState lands after this render, as the form's other loads do.
    queueMicrotask(() => { if (active) void load() })
    return () => { active = false }
  }, [open, load])

  const picked = templates.find((template) => template.id === pickedId) ?? null

  async function pick(id: string) {
    setPickedId(id); setConfirming(false); setError(''); setMessage('')
    const template = templates.find((candidate) => candidate.id === id)
    if (!template) return
    const payload = readTemplatePayload(template.payload)
    if (!payload) { setError('This template is saved in a form this screen cannot read.'); return }
    const left = await onApply(payload)
    setMessage(['Template applied.', left].filter(Boolean).join(' '))
  }

  function startNaming() {
    setNaming(true); setName(defaultName); setError(''); setMessage('')
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const problem = templateNameProblem(name)
    if (problem) { setError(problem); return }
    const context = getLaravelContext()
    setBusy('save'); setError('')
    try {
      await taskService.saveTaskTemplate(context, name.trim(), buildPayload())
      setNaming(false); setName(''); setPickedId('')
      setMessage('Template saved.')
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The template was not saved.')
    } finally {
      setBusy(null)
    }
  }

  async function remove() {
    if (!picked) return
    const context = getLaravelContext()
    setBusy('delete'); setError('')
    try {
      await taskService.deleteTaskTemplate(context, picked.id)
      setPickedId(''); setConfirming(false)
      setMessage('Template deleted.')
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The template was not deleted.')
      setConfirming(false)
    } finally {
      setBusy(null)
    }
  }

  const placeholder = loaded === 'loading' ? 'Loading templates…' : loaded === 'failed' ? 'Templates could not be loaded' : templates.length ? 'Choose a template' : 'No templates saved yet'

  return (
    <section aria-label="Task templates" className="rounded-xl border bg-muted/20 p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[14rem] flex-1 @2xl/form:max-w-sm">
          <span className="mb-1.5 block text-xs font-medium">Use a template</span>
          <Select
            aria-label="Use a template"
            value={pickedId}
            onChange={(id) => void pick(id)}
            options={templates.map((template) => ({ value: template.id, label: template.name }))}
            placeholder={placeholder}
            disabled={loaded !== 'ready' || templates.length === 0 || busy !== null}
          />
        </div>

        {canDelete && picked && !confirming && (
          <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => setConfirming(true)}>
            <Trash2 className="mr-1.5 size-4" aria-hidden="true" />Delete template
          </Button>
        )}
        {canDelete && picked && confirming && (
          <span role="group" aria-label="Confirm delete" className="flex flex-wrap items-center gap-2 text-sm">
            <span>Delete “{picked.name}” for everyone?</span>
            <Button type="button" variant="destructive" size="sm" disabled={busy !== null} onClick={() => void remove()}>Delete</Button>
            <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => setConfirming(false)}>Keep</Button>
          </span>
        )}

        <div className="ml-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasTitle || busy !== null}
            title={hasTitle ? undefined : 'Enter a task title first'}
            onClick={startNaming}
          >
            Save as template
          </Button>
        </div>
      </div>

      {naming && (
        <form onSubmit={(event) => void save(event)} className="mt-3 flex flex-wrap items-center gap-2">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={191}
            placeholder="Template name"
            aria-label="Template name"
            className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button type="submit" size="sm" disabled={busy !== null}>{busy === 'save' ? 'Saving…' : 'Save'}</Button>
          <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => { setNaming(false); setError('') }}>Cancel</Button>
        </form>
      )}

      <p aria-live="polite" className={message ? 'mt-2 text-xs text-muted-foreground' : 'sr-only'}>{message}</p>
      {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
    </section>
  )
}
