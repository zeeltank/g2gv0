/**
 * The agent panel as plain data: what the form holds, whether it may start, what the big button of a finished run does and says, how often a working run is asked about, and the
 * small edits to the agent's words (hashtags). No React, no DOM, no clock: every function that needs "now" takes it. `agent-panel-state.test.ts` covers it.
 *
 * The shapes of a run come from `services/social/agent.ts` (the front end's half of `SOCIAL-AGENT-CONTRACT.md`); the wording of states from `agent-words.ts`.
 */
import { formatWhen } from '@/components/domain/crm/social/social-platform'
import { ApiError } from '@/services/core'
import type { SocialAccount, SocialPlatform, SocialViewer } from '@/services/social'
import type {
  AgentAcceptInput, AgentAccepted, AgentDraft, AgentOptions, AgentPictureMode, AgentReview, AgentRun, AgentRunInput, AgentRunStatus, AgentStep, DailyAgentInput,
} from '@/services/social/agent'
import { isRunWorking, weekdaysSummary } from './agent-words'
import { MIN_LEAD_MS, isFarEnough, parseLocal, toInstant, toLocalValue } from './composer-dates'
import { accountLabel, accountState, platformsOf, sentenceList } from './composer-state'
import { NO_MEDIA, capabilitiesFor, numberFormat, violations, type MediaFacts } from './content-rules'
import { errorSentence } from './workspace-errors'

export const BRIEF_MAX = 1000
/** What the caption and the headline boxes take: the longest text any network allows, and the server's 70 characters for a headline. */
export const CAPTION_MAX = 3000
export const HEADLINE_MAX = 70
/** The agent writes 3 to 8 hashtags (`AgentDraft`); the screen keeps to the same ceiling. Each is 2 to 30 letters and digits. */
export const HASHTAG_MAX = 8
export const HASHTAG_SHORTEST = 2
export const HASHTAG_LONGEST = 30
/** A working run is asked about every 3 seconds. */
export const POLL_MS = 3000
/** After this many answers in a row that did not come, the screen stops asking and says so. */
export const MAX_POLL_FAILURES = 6
export const EVERY_DAY = '1111111'
export const DEFAULT_DAILY_TIME = '10:00'

// ── the form ──────────────────────────────────────────────────────────────────

/** `words`: the agent reads a time (and "without review") from what was written. `picker`: the person chose a time. */
export type WhenChoice = 'words' | 'picker'

export interface AgentForm {
  /** The product's key; '' lets the agent choose. */
  productKey: string
  brief: string
  connectorIds: number[]
  pictureMode: AgentPictureMode
  video: boolean
  whenChoice: WhenChoice
  /** `YYYY-MM-DDTHH:mm` in the viewer's zone, or '' (only used while `whenChoice` is `picker`). */
  whenLocal: string
  review: AgentReview
  /** Repeat every day: the button becomes "Start daily agent". */
  daily: boolean
  /** `HH:MM` in the organisation's zone. */
  dailyTime: string
  /** Monday to Sunday, 1 = runs. */
  weekdays: string
}

export interface StartArgs {
  accounts: readonly SocialAccount[]
  now: Date
  /** The accounts the person filtered by on the calendar. */
  initialConnectorIds?: readonly number[]
  /** A time that was clicked on the calendar: it starts as the picked time. */
  initialPlannedFor?: Date | null
  /** The accounts chosen last time (the composer remembers them too). */
  remembered?: readonly number[]
  maxAccounts?: number
  /** The video switch is on: an account that takes only a video may be chosen for the person too. */
  video?: boolean
}

/** The accounts a new agent post starts with: the calendar's filter, else last time's, else the only account that can publish, else none. */
export function startingAccounts({ accounts, now, initialConnectorIds = [], remembered = [], maxAccounts = Number.POSITIVE_INFINITY, video = false }: Pick<StartArgs, 'accounts' | 'now' | 'initialConnectorIds' | 'remembered' | 'maxAccounts' | 'video'>): number[] {
  // An account that takes only a video (YouTube) is left out unless the video is on: a picture cannot go to it, so choosing it for the person would stop "Send for approval" at once.
  const fits = (account: SocialAccount) => accountState(account, now).selectable && (video || !takesOnlyVideo(account))
  const usable = (id: number) => accounts.some((account) => account.id === id && fits(account))
  const wanted = initialConnectorIds.filter(usable)
  const earlier = remembered.filter(usable)
  const all = accounts.filter(fits)
  // Minimal input: the accounts are already chosen. The calendar's filter first, then last time's, then every account that can publish when there are at most three, else none.
  const chosen = wanted.length > 0 ? wanted : earlier.length > 0 ? earlier : all.length <= 3 ? all.map((account) => account.id) : []
  return chosen.slice(0, maxAccounts)
}

/** The account takes a video and nothing else: no words alone, no picture (YouTube). */
export function takesOnlyVideo(account: Pick<SocialAccount, 'platform' | 'capabilities'>): boolean {
  const rules = capabilitiesFor(account.platform, [account])
  return rules.video && !rules.image && !rules.text
}

export function initialAgentForm(args: StartArgs): AgentForm {
  const planned = args.initialPlannedFor ? toLocalValue(args.initialPlannedFor) : ''
  return {
    productKey: '',
    brief: '',
    connectorIds: startingAccounts(args),
    pictureMode: 'auto',
    video: false,
    whenChoice: planned !== '' ? 'picker' : 'words',
    whenLocal: planned,
    review: 'review',
    daily: false,
    dailyTime: DEFAULT_DAILY_TIME,
    weekdays: EVERY_DAY,
  }
}

/** The time the person picked, as an instant; null when the words decide or nothing valid is picked. */
export function pickedInstant(form: Pick<AgentForm, 'whenChoice' | 'whenLocal'>): string | null {
  return form.whenChoice === 'picker' ? toInstant(form.whenLocal) : null
}

/** "10:00": hours and minutes, 24-hour. */
export function isTimeOfDay(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

/** Switch one day on or off (`index` 0 = Monday). Always seven characters. */
export function toggleWeekday(weekdays: string, index: number): string {
  const days = weekdays.padEnd(7, '0').slice(0, 7).split('')
  if (index < 0 || index > 6) return days.join('')
  days[index] = days[index] === '1' ? '0' : '1'
  return days.join('')
}

export function anyWeekday(weekdays: string): boolean {
  return weekdays.slice(0, 7).includes('1')
}

/** What each picture choice does, in one line. */
export const PICTURE_EXPLAIN: Record<AgentPictureMode, string> = {
  auto: 'An AI photo. If a photo cannot be made, a designed card is used instead.',
  photo: 'An AI photo only. If none can be made you are told, and can use the card.',
  card: 'A designed card with the headline on it. No AI photo.',
}

/** Which picture sources are set up, in plain words ("AI photos come from Hugging Face and Cloudflare. Pollinations is not set up."). */
export function pictureSourcesLine(picture: AgentOptions['picture']): string {
  const ready = picture.providers.filter((provider) => provider.configured).map((provider) => provider.label)
  const missing = picture.providers.filter((provider) => !provider.configured).map((provider) => provider.label)
  if (ready.length === 0) return 'No AI photo source is set up yet, so the agent can only make a designed card.'
  const gap = missing.length === 0 ? '' : ` ${sentenceList(missing)} ${missing.length === 1 ? 'is' : 'are'} not set up.`
  return `AI photos come from ${sentenceList(ready)}.${gap}`
}

/** What "More options" holds, in one line while it is closed ("Agent picks the product, auto picture, you check first"). */
export function optionsSummary(form: AgentForm, options: Pick<AgentOptions, 'products'>): string {
  const product = options.products.find((candidate) => candidate.key === form.productKey)
  const parts = [form.productKey === '' ? 'Agent picks the product' : (product?.label ?? 'One product'), form.pictureMode === 'auto' ? 'auto picture' : form.pictureMode === 'photo' ? 'AI photo' : 'designed card']
  if (form.video) parts.push('with a video')
  const picked = !form.daily && form.whenChoice === 'picker' ? parseLocal(form.whenLocal) : null
  if (picked) parts.push(formatWhen(picked))
  parts.push(form.review === 'auto' ? 'publishes without review' : 'you check first')
  if (form.daily) parts.push(`every day at ${form.dailyTime}`)
  return parts.join(', ')
}

/** The question before a daily agent that publishes without review starts: when, where, and that nobody reads the posts first. */
export function dailyPublishQuestion(form: Pick<AgentForm, 'dailyTime' | 'weekdays'>, options: Pick<AgentOptions, 'timezone'>, accountNames: readonly string[]): string {
  const days = weekdaysSummary(form.weekdays)
  return `This agent will publish ${days === 'Every day' ? 'every day' : days} at ${form.dailyTime} (${options.timezone}) on ${sentenceList(accountNames)} without anyone reading the post first.`
}

/** The video is being made only while the run is on its video step; while the picture is still being made it is not. */
export function videoWorking(run: AgentRun): boolean {
  return run.status === 'video' || run.steps.some((step) => step.key === 'video' && step.state === 'working')
}

/** The picture and video block is shown once there is a picture, or the video is being made. */
export function mediaVisible(run: AgentRun): boolean {
  return run.picture !== null || run.status === 'video'
}

/** A run that has a draft can have its picture made again, whether it is ready or failed (the server's `redoPicture` takes both). */
export function canRedoPicture(run: AgentRun): boolean {
  return run.draft !== null && (run.status === 'ready' || run.status === 'failed')
}

/** Why "Publish without review" is not offered to this person, in one sentence. */
export function withoutReviewReason(viewer: Pick<SocialViewer, 'canDecide' | 'requireSecondApprover'>): string {
  if (!viewer.canDecide) return 'Only an administrator can publish without review. Your posts are sent for approval.'
  if (viewer.requireSecondApprover) return 'Your organisation asks for a second approver, so every post is sent for approval.'
  return 'Publishing without review is not available right now. Your posts are sent for approval.'
}

// ── may it start ──────────────────────────────────────────────────────────────

export interface StartCheck {
  ok: boolean
  /** One plain sentence about the first thing in the way; null when nothing is. */
  reason: string | null
}

export interface StartContext {
  options: AgentOptions
  accounts: readonly SocialAccount[]
  now: Date
  /** `run`: write one post now (also the preview of a daily agent). `daily`: start the daily agent. */
  target: 'run' | 'daily'
}

/** Why the "Write the post" or "Start daily agent" button waits, in the order a person would fix it. Everything the server will refuse anyway is said here first. */
export function startCheck(form: AgentForm, { options, accounts, now, target }: StartContext): StartCheck {
  const stop = (reason: string): StartCheck => ({ ok: false, reason })
  if (target === 'run' && options.runs_left_today <= 0) return stop('The agent has written all the posts it may write today. Try again tomorrow.')
  // No product and no words is fine: the agent then picks the product and the angle itself.
  if (form.brief.length > BRIEF_MAX) return stop(`The words are over ${numberFormat(BRIEF_MAX)} characters. Shorten them.`)
  if (form.pictureMode === 'photo' && !options.picture.providers.some((provider) => provider.configured)) return stop('No AI photo source is set up yet. Choose Auto or Card.')
  if (form.video && !options.video.available) return stop(`The video cannot be made here${options.video.reason ? `: ${options.video.reason}` : '.'}`)
  if (form.review === 'auto' && !options.can_publish_without_review) return stop('Publishing without review is not available to you. Choose “I check it first”.')

  if (target === 'daily') {
    if (form.connectorIds.length === 0) return stop('Choose at least one account for the daily post.')
    if (!isTimeOfDay(form.dailyTime)) return stop('Enter the time as hours and minutes, for example 10:00.')
    if (!anyWeekday(form.weekdays)) return stop('Choose at least one day.')
    return { ok: true, reason: null }
  }

  if (form.whenChoice === 'picker') {
    if (form.whenLocal === '') return stop('Choose a date and a time, or let the agent read them from your words.')
    if (!isFarEnough(form.whenLocal, now)) return stop('That time has passed or is too close. Choose a later time.')
  }
  if (form.review === 'auto' && form.connectorIds.length === 0) return stop('Choose an account to publish to, or choose “I check it first”.')
  return { ok: true, reason: null }
}

// ── the requests ──────────────────────────────────────────────────────────────

export function toRunInput(form: AgentForm): AgentRunInput {
  return {
    productKey: form.productKey === '' ? null : form.productKey,
    brief: form.brief.trim(),
    connectorIds: [...form.connectorIds],
    pictureMode: form.pictureMode,
    video: form.video,
    when: pickedInstant(form),
    review: form.review,
  }
}

/** What the daily agent is called in the list: the product and the time ("ScholarClone at 10:00"). */
export function dailyName(form: Pick<AgentForm, 'productKey' | 'dailyTime'>, options: Pick<AgentOptions, 'products'>): string {
  const product = options.products.find((candidate) => candidate.key === form.productKey)
  return `${product?.label ?? 'Daily post'} at ${form.dailyTime}`.slice(0, 80)
}

export function toDailyInput(form: AgentForm, options: Pick<AgentOptions, 'products' | 'timezone'>): DailyAgentInput {
  return {
    name: dailyName(form, options),
    productKeys: form.productKey === '' ? [] : [form.productKey],
    connectorIds: [...form.connectorIds],
    runTime: form.dailyTime,
    timezone: options.timezone,
    weekdays: form.weekdays,
    approval: form.review,
    pictureMode: form.pictureMode,
    video: form.video,
    brief: form.brief.trim(),
  }
}

/** The daily agent said back before it starts: when it runs and what happens to each post. */
export function dailySentence(form: Pick<AgentForm, 'dailyTime' | 'weekdays' | 'review'>, options: Pick<AgentOptions, 'timezone'>): string {
  const what = form.review === 'auto' ? 'publishes it without review' : 'sends it for approval'
  return `${weekdaysSummary(form.weekdays)} at ${form.dailyTime} (${options.timezone}), the agent writes a post and ${what}.`
}

/**
 * True when the form is no longer the one the post on screen was written from: the product, the words, the picture, the video, the review or the picked time were changed since.
 * It compares two FORMS, never the form with what the server answered: the server cleans the words, writes times its own way, reads "without review" from the words and changes the
 * picture mode when the card is used, so none of that is a change the person made.
 */
export function formChangedSince(current: AgentForm, written: AgentForm): boolean {
  if (current.productKey !== written.productKey) return true
  if (current.brief.trim() !== written.brief.trim()) return true
  if (current.pictureMode !== written.pictureMode || current.video !== written.video || current.review !== written.review) return true
  if (current.whenChoice !== written.whenChoice) return true
  return current.whenChoice === 'picker' && current.whenLocal !== written.whenLocal
}

// ── a working run ─────────────────────────────────────────────────────────────

/** The steps shown while the request that writes the post is still on its way: the server is writing, nothing else has begun. */
export function pendingSteps(form: Pick<AgentForm, 'video'>): AgentStep[] {
  return [
    { key: 'write', state: 'working', note: null },
    { key: 'picture', state: 'waiting', note: null },
    { key: 'video', state: form.video ? 'waiting' : 'skipped', note: form.video ? null : 'You did not ask for a video.' },
    { key: 'ready', state: 'waiting', note: null },
  ]
}

/**
 * How long to wait before asking about the run again: 3 seconds while it works, a little longer after answers that did not come (6, 12, then 15 seconds), and `null` (stop asking)
 * when the run is no longer working or six answers in a row failed.
 */
export function nextPollDelay(status: AgentRunStatus, failures = 0): number | null {
  if (!isRunWorking(status)) return null
  if (failures >= MAX_POLL_FAILURES) return null
  if (failures <= 1) return POLL_MS
  return Math.min(15_000, POLL_MS * 2 ** (failures - 1))
}

// ── the agent's words, edited ─────────────────────────────────────────────────

export interface DraftEdits {
  headline: string
  caption: string
  /** Each one with its `#`. */
  hashtags: string[]
}

/** "#ScholarClone": what the server keeps of a hashtag (`PostWriter::hashtags`): ASCII letters and digits only, at least 2, cut at 30, one `#` in front. Null when too little is left. */
export function normaliseHashtag(raw: string): string | null {
  const body = raw.replace(/^#+/, '').replace(/[^A-Za-z0-9]/g, '')
  return body.length < HASHTAG_SHORTEST ? null : `#${body.slice(0, HASHTAG_LONGEST)}`
}

/** Adds what was typed (one tag, or several separated by spaces or commas). Tags are not repeated (case aside), and there are never more than `max`. */
export function addHashtags(current: readonly string[], raw: string, max = HASHTAG_MAX): string[] {
  const next = [...current]
  for (const piece of raw.split(/[\s,;]+/)) {
    const tag = normaliseHashtag(piece)
    if (tag === null || next.length >= max) continue
    if (next.some((existing) => existing.toLowerCase() === tag.toLowerCase())) continue
    next.push(tag)
  }
  return next
}

export function removeHashtag(current: readonly string[], tag: string): string[] {
  return current.filter((existing) => existing !== tag)
}

/** The words as the person starts to edit them. Each hashtag of the draft is one tag, even if it was sent with a space in it. */
export function editsFromDraft(draft: AgentDraft): DraftEdits {
  const hashtags: string[] = []
  for (const raw of draft.hashtags) {
    const tag = normaliseHashtag(raw)
    if (tag === null || hashtags.length >= HASHTAG_MAX || hashtags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) continue
    hashtags.push(tag)
  }
  return { headline: draft.headline, caption: draft.caption, hashtags }
}

/** The post text the networks get: the words, a blank line, then the hashtags (the same as `AgentDraft::message()` on the server). */
export function composeMessage(caption: string, hashtags: readonly string[]): string {
  const tags = hashtags.join(' ').trim()
  return tags === '' ? caption : `${caption.trimEnd()}\n\n${tags}`
}

// ── the person's own words ────────────────────────────────────────────────────
// What the person typed is kept as typed: nothing is stripped from it (the server keeps it too, and tells us in the answer if it changed anything). Only the line breaks are made the
// same (a Windows line break is one line break) and the ends are trimmed, which is what the server counts.

/** The caption as it is sent and shown: as typed, with one kind of line break and no space at either end. */
export function cleanCaption(value: string): string {
  return value.replace(/\r\n?/g, '\n').replace(/\r/g, '\n').trim()
}

/** The headline as it is sent and shown: as typed, on one line. */
export function cleanHeadline(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

/** The post text the networks get: the words as typed, a blank line, the hashtags. */
export function postText(edits: Pick<DraftEdits, 'caption' | 'hashtags'>): string {
  return composeMessage(cleanCaption(edits.caption), edits.hashtags)
}

// ── the picture or the video that goes with the post ──────────────────────────

export type Attach = 'picture' | 'video'

export function availableAttach(run: AgentRun): Attach[] {
  const found: Attach[] = []
  if (run.picture) found.push('picture')
  if (run.video.state === 'ready' && run.video.url) found.push('video')
  return found
}

/** What goes with the post: the person's choice when it is there, the video for a network that takes nothing else (YouTube), else the picture. Null when there is nothing to send. */
export function chosenAttach(run: AgentRun, wanted: Attach | null, platforms: readonly SocialPlatform[], accounts: readonly SocialAccount[]): Attach | null {
  const found = availableAttach(run)
  if (wanted && found.includes(wanted)) return wanted
  const videoOnly = platforms.some((platform) => { const rules = capabilitiesFor(platform, accounts); return rules.video && !rules.image })
  if (videoOnly && found.includes('video')) return 'video'
  return found[0] ?? null
}

export function mediaFactsOf(run: AgentRun, attach: Attach | null): MediaFacts {
  if (attach === 'video') return { kind: 'video', mime: 'video/mp4', durationMs: run.video.duration_ms, sizeBytes: null }
  if (attach === 'picture') return { kind: 'image', mime: 'image/jpeg', durationMs: null, sizeBytes: null }
  return NO_MEDIA
}

/** What the previews draw. */
export function previewMedia(run: AgentRun, attach: Attach | null): { kind: 'image' | 'video'; url: string; durationMs?: number | null } | null {
  if (attach === 'video' && run.video.url) return { kind: 'video', url: run.video.url, durationMs: run.video.duration_ms }
  if (attach === 'picture' && run.picture) return { kind: 'image', url: run.picture.url }
  return null
}

/** Every rule the chosen networks would refuse the post for (a text that is too long, a video where only a picture is taken ...), as the server's own sentences. */
export function postProblems(input: { edits: DraftEdits; run: AgentRun; attach: Attach | null; connectorIds: readonly number[]; accounts: readonly SocialAccount[] }): string[] {
  const platforms = platformsOf(input.connectorIds, input.accounts)
  if (platforms.length === 0) return []
  const channel = input.accounts.find((account) => account.platform === 'youtube' && input.connectorIds.includes(account.id))
  return violations({
    message: postText(input.edits),
    linkUrl: null,
    title: cleanHeadline(input.edits.headline),
    media: mediaFactsOf(input.run, input.attach),
    platforms,
    capabilities: (platform) => capabilitiesFor(platform, input.accounts),
  }).map((violation) => (
    // A picture on a video-only network: say what to do about it (the server's own sentence, "needs a video", does not).
    violation.platform === 'youtube' && violation.rule === 'needs_video' && channel
      ? `YouTube takes only a video. Switch on Video and write the post again, or untick ${accountLabel(channel)}.`
      : violation.message
  ))
}

// ── the big button ────────────────────────────────────────────────────────────

export interface AcceptChoice {
  /** What `accept` is asked to do. */
  action: AgentAcceptInput['action']
  label: string
  busyLabel: string
  /** The `when` that goes to the server: `'now'`, an instant, or nothing. */
  when: 'now' | string | null
  /** Publishing goes public at once, so the button asks first (the composer does the same). */
  confirm: boolean
}

export interface PrimaryChoice extends AcceptChoice {
  /** What happens when it is pressed, in one plain sentence (with the time and the accounts). */
  note: string
  /** Something about the choice itself that stops it (a time that has passed), whatever else is fine. Null = nothing. */
  problem: string | null
}

const futureAt = (value: string | null, now: Date): Date | null => {
  if (!value) return null
  const at = new Date(value)
  return !Number.isNaN(at.getTime()) && at.getTime() - now.getTime() >= MIN_LEAD_MS ? at : null
}

const sourceOfTime = (from: AgentRun['schedule']['from']): string => (from === 'words' ? ', the time in your words' : from === 'picker' ? ', the time you picked' : '')

/** "Save as a draft": the one thing that never needs an account or a time. A time that is still ahead travels with it, so the calendar holds its place. */
export function draftChoice(run: AgentRun, now: Date): AcceptChoice {
  return { action: 'draft', label: 'Save draft', busyLabel: 'Saving…', when: futureAt(run.schedule.when, now) ? run.schedule.when : null, confirm: false }
}

/**
 * The one button of a finished run, named by what it does. The server has already decided whether "without review" is allowed (`run.review.effective`): when it is, the post is
 * scheduled for the time the words or the picker gave (or published at once when there is none); otherwise it is sent for approval. With no account only a draft can be saved.
 */
export function primaryAction(input: { connectorIds: readonly number[]; accountNames: readonly string[]; run: AgentRun; viewer: SocialViewer; now: Date }): PrimaryChoice {
  const { connectorIds, accountNames, run, viewer, now } = input
  const at = futureAt(run.schedule.when, now)
  const asked = run.schedule.when ? new Date(run.schedule.when) : null
  const gone = asked !== null && !Number.isNaN(asked.getTime()) && at === null
  const goneText = gone && asked ? `The time (${formatWhen(asked, { zone: true })}) has passed. Write the post again with a later time, or save it as a draft.` : null
  const where = sentenceList(accountNames)

  if (connectorIds.length === 0) {
    return { ...draftChoice(run, now), note: 'It is saved as a draft. Choose an account to send it for approval or to schedule it.', problem: null }
  }
  if (run.review.effective === 'auto' && viewer.canDecide) {
    if (at) {
      return {
        action: 'release', label: `Schedule for ${formatWhen(at)}`, busyLabel: 'Scheduling…', when: run.schedule.when, confirm: false, problem: null,
        note: `It goes out by itself on ${where} at ${formatWhen(at, { zone: true })}${sourceOfTime(run.schedule.from)}, without another check.`,
      }
    }
    if (gone) {
      return { action: 'release', label: 'Schedule', busyLabel: 'Scheduling…', when: run.schedule.when, confirm: false, problem: goneText, note: 'It cannot be scheduled for a time that has passed.' }
    }
    return {
      action: 'release', label: 'Publish now', busyLabel: 'Publishing…', when: 'now', confirm: true, problem: null,
      note: `It goes live at once on ${where}. You are asked to confirm first.`,
    }
  }
  const when = at ? run.schedule.when : null
  return {
    action: 'submit', label: 'Send for approval', busyLabel: 'Sending…', when, confirm: false, problem: null,
    note: at
      ? `It is sent for approval with ${formatWhen(at, { zone: true })}${sourceOfTime(run.schedule.from)} as its time. It goes out only if it is approved.`
      : 'It is sent for approval. Nothing goes out until an administrator approves it.',
  }
}

/** Why the big button cannot be pressed yet, as one sentence. Null = it can. `problems` are the networks' rules (see `postProblems`); a draft is not held up by them. */
export function blockedReason(input: { choice: AcceptChoice & { problem?: string | null }; run: AgentRun; edits: DraftEdits | null; problems: readonly string[] }): string | null {
  const { choice, run, edits, problems } = input
  switch (run.status) {
    case 'writing': return 'The agent is still writing the post.'
    case 'picture': return 'The picture is still being made.'
    case 'video': return 'The video is still being made.'
    case 'done': return 'This post has already been made.'
    case 'failed': return run.error?.code === 'picture_failed' ? 'The picture could not be made. Use the card instead.' : run.error?.message ?? 'The agent did not finish this post.'
    default: break
  }
  if (!edits || cleanCaption(edits.caption) === '') return 'The post has no words. Write something in the caption.'
  if (choice.action === 'draft') return null
  return choice.problem ?? problems[0] ?? null
}

/** The toast after the server accepted: what happened, said as the server did it (a downgrade says why). */
export function acceptedMessage(choice: Pick<AcceptChoice, 'action'> & { when?: AcceptChoice['when'] }, answer: AgentAccepted): string {
  // The server says in `notes` when it changed anything in the words (it keeps what was typed otherwise).
  const notes = (answer as { notes?: unknown }).notes
  const said = Array.isArray(notes) ? notes.filter((note): note is string => typeof note === 'string' && note.trim() !== '').join(' ') : ''
  const base = acceptedBase(choice, answer)
  return said === '' ? base : `${base} ${said}`
}

function acceptedBase(choice: Pick<AcceptChoice, 'action'> & { when?: AcceptChoice['when'] }, answer: AgentAccepted): string {
  if (answer.downgraded) {
    const done = answer.downgraded.to === 'draft' ? 'Saved as a draft instead.' : 'Sent for approval instead.'
    return `${done} ${answer.downgraded.reason}`.trim()
  }
  const post = answer.post
  if (post.status === 'scheduled' && post.scheduled_for) {
    // A video sent "now" is never sent inside the request: it comes back scheduled for this moment and the server's clock sends it within a minute (the composer says the same).
    if (choice.action === 'release' && choice.when === 'now') return 'Queued. It goes out within a minute.'
    return `Scheduled for ${formatWhen(post.scheduled_for, { zone: true })}.`
  }
  if (post.status === 'published') return 'Published.'
  if (post.status === 'publishing') return 'Publishing now.'
  if (post.status === 'failed') return 'It did not go out. Open the post to see why.'
  if (post.status === 'needs_check') return 'Check the account: the network did not say whether it posted.'
  if (post.status === 'pending_approval') return 'Sent for approval.'
  if (post.status === 'approved') return 'Approved. Choose a time to send it.'
  if (choice.action === 'draft' || post.status === 'draft') return 'Saved as a draft.'
  return 'The post is saved.'
}

export function toAcceptInput(choice: AcceptChoice, edits: DraftEdits, connectorIds: readonly number[], attach: Attach | null): AgentAcceptInput {
  return {
    action: choice.action,
    when: choice.when,
    caption: cleanCaption(edits.caption),
    hashtags: [...edits.hashtags],
    headline: cleanHeadline(edits.headline),
    connectorIds: [...connectorIds],
    ...(attach ? { attach } : {}),
  }
}

// ── a refusal ─────────────────────────────────────────────────────────────────

/** The sentence for a request that was refused or did not arrive. The server's own sentence wins; too many requests in a minute gets plain words instead of "Too Many Attempts". */
export function agentErrorSentence(reason: unknown, fallback: string): string {
  if (reason instanceof ApiError && reason.status === 429) {
    // The daily limit is a 429 too, with a good sentence of its own: use it. The framework's "Too Many Attempts." (the limit per minute) tells a person nothing.
    const said = reason.message.trim()
    if (said !== '' && !/^too many (?:attempts|requests)\.?$/i.test(said) && !/^API Error: 429/.test(said)) return reason.fullMessage
    return 'The agent was asked too many times in a minute. Wait a little, then try again.'
  }
  if (reason instanceof ApiError && reason.status === 404) return 'This post is no longer there. Write it again.'
  return errorSentence(reason, fallback)
}
