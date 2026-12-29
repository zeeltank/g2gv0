'use client'

import { useId, useRef, type ReactNode } from 'react'
import { ChevronRight, CircleX, Info, Loader2, PenLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Radio } from '@/components/ui/radio-group'
import { SearchableSelect, type SearchableOption } from '@/components/ui/searchable-select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { BRIEF_MAX, PICTURE_EXPLAIN, dailySentence, optionsSummary, toggleWeekday, withoutReviewReason } from '@/lib/social/agent-panel-state'
import { numberFormat } from '@/lib/social/content-rules'
import type { AgentReview } from '@/services/social/agent'
import { SocialAccountPicker } from './social-account-picker'
import { AgentWhen } from './social-agent-when'
import type { AgentController } from './social-agent-controller'
import { EASE, FOCUS_RING, TONE_TEXT } from './social-composer-tones'
import { SegmentedControl } from './social-filters'
import { useRememberedChoice } from './social-workspace-browser'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const MORE = ['open', 'closed'] as const

/** One step of the form, in the composer's own style: a plain heading, one sentence about it, its controls; the steps are separated by space and a hairline, never boxed inside one another. */
export function AgentSection({ name, title, hint, aside, children }: { name: string; title: string; hint?: ReactNode; aside?: ReactNode; children?: ReactNode }) {
  const id = useId()
  return (
    <section data-agent-section={name} aria-labelledby={`${id}-title`} className="scroll-mt-4 space-y-3 py-6 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 id={`${id}-title`} className="text-base font-semibold text-foreground">{title}</h3>
        {aside}
      </div>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {children}
    </section>
  )
}

/** The one line the person may fill in. Nothing is required: with nothing here the agent picks the product and the angle itself. */
function BriefSection({ c }: { c: AgentController }) {
  const base = useId()
  const box = useRef<HTMLTextAreaElement>(null)
  const { form, options } = c
  const over = form.brief.length > BRIEF_MAX
  return (
    <AgentSection
      name="brief"
      title="Anything to include?"
      hint="Optional. Leave it empty and the agent chooses what to write about. It also reads a time (“post on 2 Jan at 10 am”) from your words."
      aside={form.brief.length > 0 ? <span id={`${base}-count`} className={cn('text-xs tabular-nums', over ? TONE_TEXT.error : 'text-muted-foreground')}>{numberFormat(form.brief.length)} / {numberFormat(BRIEF_MAX)}</span> : null}
    >
      <Label htmlFor={`${base}-brief`} className="sr-only">Anything to include?</Label>
      <div data-no-ai-assist>
        <Textarea
          id={`${base}-brief`} ref={box} value={form.brief} rows={2} aria-invalid={over || undefined} aria-describedby={form.brief.length > 0 ? `${base}-count` : undefined} data-no-ai-assist
          placeholder="For example: the open day on Saturday…" className="min-h-16 resize-y text-[15px] leading-relaxed" onChange={(event) => c.change({ brief: event.target.value })}
        />
      </div>
      {options.examples.length > 0 && form.brief === '' && (
        <ul className="space-y-2" aria-label="Examples">
          {options.examples.map((example) => (
            <li key={example}>
              <button
                type="button"
                onClick={() => { c.change({ brief: example }); box.current?.focus() }}
                className={cn('w-full rounded-lg border border-border bg-card px-3 py-2 text-left text-sm text-foreground hover:border-primary/50 hover:bg-accent/40 disabled:pointer-events-none disabled:opacity-50', EASE, FOCUS_RING)}
              >
                {example}
              </button>
            </li>
          ))}
        </ul>
      )}
    </AgentSection>
  )
}

function AccountsSection({ c }: { c: AgentController }) {
  const count = c.form.connectorIds.length
  return (
    <AgentSection
      name="accounts"
      title="Post to"
      hint="Needed to send the post for approval, schedule it or publish it. A draft needs none."
      aside={<span className="text-sm text-muted-foreground">{count === 0 ? 'None chosen' : `${count} chosen`}</span>}
    >
      <SocialAccountPicker accounts={c.accounts} selected={c.form.connectorIds} onToggle={c.toggle} max={c.limits.max_accounts} now={c.now} canDecide={c.viewer.canDecide} disabled={c.locked} hasVideo={c.form.video} />
    </AgentSection>
  )
}

function ProductSection({ c }: { c: AgentController }) {
  const { options, form } = c
  const product = options.products.find((candidate) => candidate.key === form.productKey) ?? null
  const choices: SearchableOption[] = [{ value: '', label: 'Let the agent choose' }, ...options.products.map((candidate) => ({ value: candidate.key, label: candidate.label, hint: candidate.summary }))]
  return (
    <AgentSection
      name="product"
      title="Product"
      hint={options.products.length === 0 ? 'Your Product Portfolio has no product yet, so the agent writes only from your words.' : 'The agent writes about one product from your Product Portfolio, or picks one itself.'}
    >
      <SearchableSelect
        aria-label="Product" options={choices} value={form.productKey} onChange={(value) => c.change({ productKey: value })}
        searchPlaceholder="Search products…" emptyMessage="No product matches."
      />
      {product && <p className="text-sm text-muted-foreground">{product.summary}</p>}
      {product && !product.live && (
        <p className="flex items-start gap-2 text-sm text-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>Not live yet: the agent will not say it is in use.</span>
        </p>
      )}
    </AgentSection>
  )
}

function PictureSection({ c }: { c: AgentController }) {
  const { form } = c
  return (
    <AgentSection name="picture" title="Picture">
      <SegmentedControl
        label="Picture" value={form.pictureMode} onChange={(pictureMode) => c.change({ pictureMode })}
        options={[{ value: 'auto', label: 'Auto' }, { value: 'photo', label: 'Photo' }, { value: 'card', label: 'Card' }]}
      />
      <p className="text-sm text-muted-foreground">{PICTURE_EXPLAIN[form.pictureMode]}</p>
    </AgentSection>
  )
}

function VideoSection({ c }: { c: AgentController }) {
  const base = useId()
  const { form, options } = c
  const video = options.video
  return (
    <AgentSection
      name="video"
      title="Video"
      aside={
        <Switch
          id={`${base}-video`} aria-label="Make a short video" aria-describedby={`${base}-note`} checked={form.video && video.available} disabled={!video.available}
          onChange={(event) => c.change({ video: event.target.checked })}
        />
      }
    >
      <p id={`${base}-note`} className="text-sm text-muted-foreground">
        {video.available ? 'A short video made from the picture and the headline. You choose whether the post goes out with the picture or the video.' : (video.reason ?? 'A video cannot be made here.')}
      </p>
    </AgentSection>
  )
}

function ReviewChoice({ name, value, chosen, title, body, warn = false, onChoose }: { name: string; value: AgentReview; chosen: boolean; title: string; body: string; warn?: boolean; onChoose: (value: AgentReview) => void }) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5', EASE, 'focus-within:ring-3 focus-within:ring-ring/50',
        chosen ? (warn ? 'border-warning bg-warning/10' : 'border-primary bg-primary/5') : 'border-border bg-card hover:border-primary/50 hover:bg-accent/40',
      )}
    >
      <span className="mt-0.5"><Radio name={name} value={value} checked={chosen} onChange={() => onChoose(value)} className="focus-visible:ring-0 focus-visible:ring-offset-0" /></span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        <span className="block text-sm text-muted-foreground">{body}</span>
      </span>
    </label>
  )
}

function ReviewSection({ c }: { c: AgentController }) {
  const base = useId()
  const { form, options, viewer } = c
  return (
    <AgentSection name="review" title="Review">
      <div role="radiogroup" aria-label="Review" className="space-y-2">
        <ReviewChoice
          name={`${base}-review`} value="review" chosen={form.review === 'review'} onChoose={(review) => c.change({ review })}
          title="I check it first" body="The post is sent for approval. Nothing goes out until a person approves it."
        />
        {options.can_publish_without_review && (
          <ReviewChoice
            name={`${base}-review`} value="auto" chosen={form.review === 'auto'} warn onChoose={(review) => c.change({ review })}
            title="Publish without review" body="The post is scheduled, or published at once, with nobody reading it first. Only administrators can choose this."
          />
        )}
      </div>
      {!options.can_publish_without_review && <p className="text-sm text-muted-foreground">{withoutReviewReason(viewer)}</p>}
    </AgentSection>
  )
}

function DailySection({ c }: { c: AgentController }) {
  const base = useId()
  const { form, options } = c
  return (
    <AgentSection
      name="daily"
      title="Repeat every day"
      hint="The agent writes a new post at the same time each day."
      aside={<Switch aria-label="Repeat every day" checked={form.daily} onChange={(event) => c.setDaily(event.target.checked)} />}
    >
      {form.daily && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`${base}-time`} className="text-sm font-medium text-foreground">Time</Label>
            <Input
              id={`${base}-time`} type="time" step={300} value={form.dailyTime} onChange={(event) => c.change({ dailyTime: event.target.value })}
              aria-describedby={`${base}-zone`} className="h-9 w-36"
            />
            <p id={`${base}-zone`} className="text-xs text-muted-foreground">In {options.timezone}, your organisation’s time zone.</p>
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-foreground" id={`${base}-days`}>Days</p>
            <div role="group" aria-labelledby={`${base}-days`} className="flex flex-wrap gap-1.5">
              {DAYS.map((day, index) => {
                const on = form.weekdays[index] === '1'
                return (
                  <button
                    key={day} type="button" aria-pressed={on} onClick={() => c.change({ weekdays: toggleWeekday(form.weekdays, index) })}
                    className={cn(
                      'inline-flex h-9 min-w-12 items-center justify-center rounded-lg border px-2.5 text-sm font-medium', EASE, FOCUS_RING,
                      on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    {day}
                  </button>
                )
              })}
            </div>
          </div>
          <p className="text-sm text-foreground">{dailySentence(form, options)}</p>
        </div>
      )}
    </AgentSection>
  )
}

/** Everything the agent can be told besides the words, shut by default and remembered: a one-line summary says what is set while it is closed. */
function MoreOptions({ c }: { c: AgentController }) {
  const id = useId()
  const more = useRememberedChoice('g2g.social.agent.more', 'closed', MORE)
  const open = more.value === 'open'
  return (
    <section data-agent-section="more" className="py-6 last:pb-0">
      <button
        type="button" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => more.choose(open ? 'closed' : 'open')}
        className={cn('-mx-1 flex w-[calc(100%+0.5rem)] items-start gap-2 rounded-lg px-1 py-1 text-left hover:bg-accent/40', EASE, FOCUS_RING)}
      >
        <ChevronRight className={cn('mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none', open && 'rotate-90')} aria-hidden="true" />
        <span className="min-w-0">
          <span className="block text-base font-semibold text-foreground">More options</span>
          {!open && <span className="block text-sm text-muted-foreground">{optionsSummary(c.form, c.options)}</span>}
        </span>
      </button>
      {open && (
        <div id={`${id}-panel`} className="mt-4 divide-y divide-border">
          <ProductSection c={c} />
          <PictureSection c={c} />
          <VideoSection c={c} />
          {!c.form.daily && (
            <AgentSection name="when" title="When" hint="Choose the time the post goes out, or let the agent read it from your words.">
              <AgentWhen choice={c.form.whenChoice} onChoice={(whenChoice) => c.change({ whenChoice })} whenLocal={c.form.whenLocal} onWhen={(whenLocal) => c.change({ whenLocal })} now={c.now} />
            </AgentSection>
          )}
          <ReviewSection c={c} />
          <DailySection c={c} />
        </div>
      )}
    </section>
  )
}

/** The bar under the form: what is in the way (or what just went wrong), and the button that sets the agent going. It floats only until there is a post to read; then it sits quietly under the form. */
function FormActions({ c }: { c: AgentController }) {
  const base = useId()
  const { form, run, busy, stale } = c
  const check = form.daily ? c.dailyCheck : c.runCheck
  // "Preview one post now" counts against the day's posts; "Start daily agent" does not. When only the preview is stopped, say why.
  const previewReason = form.daily && check.ok && !c.runCheck.ok ? c.runCheck.reason : null
  const error = c.error?.where === 'form' ? c.error.message : null
  const writing = busy?.step === 'writing'
  const starting = busy?.step === 'daily'
  const left = c.options.runs_left_today
  const reasonId = `${base}-reason`
  return (
    <div className={cn('mt-8', run ? 'border-t border-border pt-4' : 'sticky bottom-3 z-20 rounded-xl border border-border bg-card p-3 shadow-card-lg')}>
      <div className="space-y-3">
        <div id={reasonId} aria-live="polite" className="min-w-0 text-sm">
          {error ? (
            <p role="alert" className="flex items-start gap-2 text-foreground">
              <CircleX className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT.error)} aria-hidden="true" />
              <span>{error}</span>
            </p>
          ) : !check.ok ? (
            <p className="text-foreground">{check.reason}</p>
          ) : previewReason ? (
            <p className="text-foreground">{previewReason}</p>
          ) : stale ? (
            <p className="flex items-start gap-2 text-foreground">
              <Info className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT.info)} aria-hidden="true" />
              <span>The form changed after this post was written. Write it again to use the changes.</span>
            </p>
          ) : form.daily ? (
            <p className="text-muted-foreground">Preview writes one post now and sends nothing anywhere.</p>
          ) : (
            <div className="space-y-0.5 text-muted-foreground">
              <p className="text-foreground">{form.review === 'auto' ? 'It is published without review.' : 'It is sent for approval before it goes out.'}</p>
              <p>{`You can ask the agent for ${left} more ${left === 1 ? 'post' : 'posts'} today.`}</p>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {form.daily ? (
            <>
              <Button
                type="button" size="lg" variant="outline" disabled={!c.runCheck.ok || c.locked} aria-describedby={reasonId}
                onClick={(event) => { c.returnFocus.remember(event.currentTarget); c.pressWrite() }}
              >
                {writing ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                {writing ? 'Writing the post…' : 'Preview one post now'}
              </Button>
              <Button
                type="button" size="lg" disabled={!c.dailyCheck.ok || c.locked} aria-describedby={reasonId}
                onClick={(event) => { c.returnFocus.remember(event.currentTarget); c.pressStartDaily() }}
              >
                {starting ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                {starting ? 'Starting…' : 'Start daily agent'}
              </Button>
            </>
          ) : (
            <Button
              type="button" size="lg" variant={run ? 'outline' : 'default'} disabled={!check.ok || c.locked} aria-describedby={reasonId}
              onClick={(event) => { c.returnFocus.remember(event.currentTarget); c.pressWrite() }}
            >
              {writing ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <PenLine aria-hidden="true" />}
              {writing ? 'Writing the post…' : run ? 'Write it again' : 'Write the post'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

/** The left column, with as little to fill in as possible: one optional line, the accounts (already chosen) and one button. Everything else waits under "More options". */
export function AgentForm({ c }: { c: AgentController }) {
  return (
    // A container of its own: the account list asks how much room IT has (two columns from 36rem), and this column is narrower than the screen.
    <div className="@container min-w-0">
      <fieldset disabled={c.locked} aria-label="What the agent should write" className="min-w-0 divide-y divide-border">
        <BriefSection c={c} />
        <AccountsSection c={c} />
        <MoreOptions c={c} />
      </fieldset>
      <FormActions c={c} />
    </div>
  )
}
