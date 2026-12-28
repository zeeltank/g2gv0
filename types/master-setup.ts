/**
 * Master setup: the shapes the server sends and takes, exactly as the back-end contract writes them (docs/platform-services/master-setup, track 3).
 *
 * Base address `/api/platform/master-setup`. Nothing here is a guess except the two members marked "not in the contract yet" below: each is optional, so a server that does not
 * send it changes nothing on screen.
 */

export type AreaStatus = 'not_set_up' | 'scheduled' | 'customised'

/**
 * Who a rule is written for. Names are the server's. `grade` is offered by Probation and notice only (the owner's answer of 24 Dec 2026: only probation and notice differ by grade):
 * a rule for the people of one step of the organisation's own list of grades. For one person the order is employee, department, grade, category, organisation.
 */
export type ScopeType = 'organisation' | 'department' | 'grade' | 'category' | 'employee'

export interface ScopeRef {
  scope_type: ScopeType
  scope_id: number | string
}

/** One sentence the server wrote about a rule. `sentence` is the whole line, `short` the part that changes ("21 days a year"). */
export interface PolicySentence {
  key: string
  label: string
  sentence: string
  short: string
}

export interface LiveState {
  live: boolean
  from: string | null
}

export interface AreaChange {
  by: string | null
  at: string | null
  from: string
}

/** One point of the year strip: a month ("2027-04") and the balance at the end of it. */
export interface StripPoint {
  month: string
  balance: number
}

export interface AreaSummary {
  key: string
  module: string
  title: string
  purpose: string
  status: AreaStatus
  scheduled_from: string | null
  /** Null for an area that has no on / off. */
  live: LiveState | null
  headline: string | null
  sentences: PolicySentence[]
  more: number
  overrides: number
  changed: AreaChange | null
  can_edit: boolean
  /** Not in the contract yet: a typical person's year, for the small strip in the list row. Drawn only when the server sends it. */
  strip?: StripPoint[] | null
}

export interface HubLink {
  key: string
  module: string
  title: string
  purpose: string
  href: string
}

export interface AreasResponse {
  today: string
  areas: AreaSummary[]
  hubs: HubLink[]
}

export interface SettingOption {
  value: string
  label: string
}

export interface AreaSetting {
  key: string
  label: string
  type: string
  unit: string | null
  min: number | null
  max: number | null
  default: unknown
  options: SettingOption[]
  help: string | null
}

export interface AreaPickers {
  months: Array<{ value: number | string; label: string }>
  leave_types: Array<{ id: number | string; name: string }>
  departments: Array<{ id: number | string; name: string }>
  categories: Array<{ value: string; label: string }>
  category_field: boolean
  /** Won and lost stages only: the active stages of the shared stage list, in the board's order (`value` is what a deal stores, `label` what people read). The other areas send none. */
  stages?: Array<{ value: string; label: string }>
  /** Probation and notice only: the organisation's grades in the order its list writes them (`code` is what a rule stores and is never shown, `label` is the grade as people read it, "G2"). The other areas send none. */
  grades?: Array<{ code: string; label: string }>
  /** Probation and notice only: whether the organisation has written a list of grades at all. False means there is nothing to pick yet, and the screen says to write the list first. The other areas send none. */
  grade_list?: boolean
}

export interface LeaveTypeRules {
  paid: boolean
  arrives: 'yearly' | 'monthly'
  amount: number
  joiner_proration: 'none' | 'by_month' | 'by_day'
  eligibility_after_months: number
  unused: 'expire' | 'carry_cap' | 'keep_adding'
  carry_cap: number
  max_balance: number | null
  carry_expiry_months: number | null
  runs_out: 'block' | 'unpaid_extra' | 'allow_negative'
  negative_limit: number
  min_days: number | null
  max_days: number | null
  notice_days: number
  half_day: boolean
  backdate_days: number
}

export interface LeavePolicyPayload {
  cycle_start_month: number
  leave_types: Record<string, LeaveTypeRules>
}

/** What any versioned area stores. The leave form reads it as `LeavePolicyPayload`; another area reads its own. */
export type PolicyPayload = Record<string, unknown>

/**
 * "Probation and notice" (`people.probation_notice`): nothing else is stored. `probation_months` is 1 to 24, or null when the organisation writes no default (HR types the dates);
 * `notice_days` is 0 to 365 and is 30 until the organisation says otherwise.
 */
export interface ProbationNoticePayload {
  probation_months: number | null
  notice_days: number
}

/** The four task priorities the rule writes hours for, in the order the organisation reads them. The order and the four levels are fixed. */
export type TaskSlaLevel = 'urgent' | 'high' | 'medium' | 'low'

/**
 * "Task priorities and deadlines" (`task.priority_sla`): the working day (`work_start`, `work_end`, both `HH:MM`) and, for each level, how many working hours a task of that
 * level is meant to take (`sla_hours`, 1 to 720, or null for "no automatic due time"). `tickets_working_hours` is there only when it is true: the response time of a support ticket
 * is counted in these working hours (a no is not stored, so a rule saved before the switch existed has none). A level may also carry `label`, the organisation's own word for it ("P1" for
 * Urgent): 1 to 30 characters, there only when one was chosen, and never the stored word, which stays the key (`urgent` is always "Urgent" in a task). Nothing else is stored.
 */
export interface TaskSlaPayload {
  work_start: string
  work_end: string
  levels: Record<TaskSlaLevel, { sla_hours: number | null; label?: string }>
  tickets_working_hours?: boolean
}

/** The working day a task priority preview was worked out with. */
export interface PreviewTaskSlaWork {
  start: string
  end: string
}

/**
 * One worked example of "Task priorities and deadlines": a task of this level made at `made` is due at `due`, both worked out on the server by the function that fills in a real
 * due date. `made` and `due` are `Y-m-d H:i` in the organisation's own clock. `due` is null for a level with no hours.
 */
export interface PreviewTaskSlaExample {
  level: string
  name: string
  sla_hours: number | null
  made: string
  due: string | null
}

/**
 * The worked example of a SUPPORT TICKET in "Task priorities and deadlines": a ticket with a response time of `response_hours` made at `made` is due at `due`, worked out on the server by
 * the calculator the Tickets screens use, with the switch as it stands on screen (`working_hours`). `made` and `due` are `Y-m-d H:i` in the organisation's own clock. The response time is
 * an example, not the organisation's own. The preview sends none (null) when the calendar has no working day to make the ticket on.
 */
export interface PreviewTaskSlaTicket {
  working_hours: boolean
  response_hours: number
  made: string
  due: string
}

/** The four levels that have a score band, highest first. Level 1 is everything below Level 2 and has no number of its own. */
export type CapabilityBandLevel = 5 | 4 | 3 | 2

/**
 * "Capability scale and scoring" (`capability.scale`): the lowest percent that gives each of Levels 5, 4, 3 and 2 (`bands`, keyed "5", "4", "3", "2", strictly descending, 1 to 100) and
 * how many scored questions are needed before a level is proposed (`min_questions`, 1 to 10). The scale itself, five levels, is fixed. Nothing else is stored.
 */
export interface CapabilityScalePayload {
  bands: Record<`${CapabilityBandLevel}`, number>
  min_questions: number
}

/** One band of the capability scale preview: the scores from `from` to `to` give `level`. Worked out on the server, by the function that scores a test. */
export interface PreviewCapabilityBand {
  level: number
  from: number
  to: number
}

/** One worked example of the capability scale: a test score of `percent` gives `level`. The preview's `examples` member holds these for this area (and task examples for another). */
export interface PreviewCapabilityExample {
  percent: number
  level: number
}

/**
 * "Performance rating scale" (`performance.rating_scale`): how many points a NEW review cycle is rated on (`default_points`, a whole number from 3 to 10, 5 until the organisation says
 * otherwise). A cycle can still choose its own, and a review already made keeps the scale it was made on. Nothing else is stored.
 */
export interface RatingScalePayload {
  default_points: number
}

/** One worked example of the rating scale: a rating of `rating` on the scale comes to `label`. Worked out on the server, by the function that words every rating. */
export interface PreviewRatingExample {
  rating: number
  label: string
}

/**
 * "Credential reminders" (`capability.credential_reminders`): how many days before a credential lapses it reads as expiring soon (`expiring_days`, a whole number from 7 to 365, 90 until
 * the organisation says otherwise) and how many days before it lapses people are reminded (`reminder_days`, one to four whole numbers from 1 to 365, each smaller than the one before,
 * 90, 60 and 30 until the organisation says otherwise). Nothing else is stored.
 */
export interface CredentialRemindersPayload {
  expiring_days: number
  reminder_days: number[]
}

/**
 * One worked example of the credential reminders: a credential with `days_left` days left reads as `state`, and is in the `reminder` day reminder (null when no reminder applies yet).
 * Worked out on the server, by the reader the register and the daily reminder run use.
 */
export interface PreviewCredentialExample {
  days_left: number
  state: string
  reminder: number | null
}

/** The seven steps of hiring, in the order they are always read. The steps, their order and what each one means are fixed; only the word for each is the organisation's. */
export type HiringStageKey = 'applied' | 'screened' | 'assessment' | 'interview' | 'offer' | 'hired' | 'rejected'

/**
 * "Hiring stages" (`talent.hiring_stages`): the organisation's own word for each step of hiring (`labels`: one to 30 characters, no `<` or `>`, all seven different). A step that is
 * left out keeps its standard word. Nothing else is stored.
 */
export interface HiringStagesPayload {
  labels: Partial<Record<HiringStageKey, string>>
}

/**
 * One worked example of hiring stages, as the preview's `examples` may carry it: a step and its word (`stage` and `label`), a stored status and the word of the step it falls in
 * (`status` and `label`), or a sentence the server wrote whole (`sentence`). Worked out on the server, by the one reader every screen and report uses. Every member is optional: what
 * is not there is simply not shown.
 */
export interface PreviewHiringStageExample {
  stage?: HiringStageKey
  status?: string
  label?: string
  sentence?: string
}

/** One step as `GET /api/talent/hiring-stages` sends it: its word now, the standard word, the stored statuses that mean it, and the status a move into it writes. */
export interface HiringStageApi {
  key: HiringStageKey
  label: string
  default_label: string
  statuses: string[]
  move_status: string
}

/** The answer of `GET /api/talent/hiring-stages`: the seven steps, in order. */
export interface HiringStagesResponse {
  status: number
  data: { stages: HiringStageApi[] }
}

// ---- BEGIN Talent interviewer programme, wave 4, slice S8a (28 Dec 2026): Interview rules ----

/** Who may read the other interviewers' scorecards: after they have submitted their own, never, or always. The server lists the words and their labels in the setting's `options`. */
export type InterviewVisibility = 'after_own' | 'never' | 'always'

/**
 * "Interview rules" (`talent.interview_rules`): who may read the other interviewers' scorecards (`scorecard_visibility`), how many hours a submitted scorecard can still be changed
 * (`edit_window_hours`, 1 to 168, 24 until the organisation says otherwise), after how many hours a missing scorecard is overdue (`overdue_after_hours`, 1 to 720, 24), how reminders are
 * paced (`first_after_minutes` 0 to 1440, 60; `repeat_every_hours` 1 to 168, 24; `max` 0 to 30, 7; `window_start` and `window_end`, both `HH:MM` on the organisation's own clock, 08:00 and
 * 20:00), how many hours HR's Remind button leaves the same person alone (`manual_nudge_hours`, 1 to 168, 6) and how many days an outside guest can open an interview after it ends
 * (`guest_access_days`, 1 to 30, 3). Nothing else is stored, and every key is always sent.
 */
export interface InterviewRulesPayload {
  scorecard_visibility: InterviewVisibility
  edit_window_hours: number
  overdue_after_hours: number
  first_after_minutes: number
  repeat_every_hours: number
  max: number
  window_start: string
  window_end: string
  manual_nudge_hours: number
  guest_access_days: number
}

/**
 * One worked example of the interview rules, the preview's `examples` member for this area: a sentence the server wrote whole about one typical interview that ends at 11:00 (`sentence`),
 * with its `key` (`amend`, `overdue`, `reminders`, `guests`) and the moment it is about (`at`, `Y-m-d H:i` on the organisation's own clock; null for the reminders, which list theirs in
 * `times`). Worked out on the server, by the functions the programme uses.
 */
export interface PreviewInterviewExample {
  key: string
  at: string | null
  times?: string[]
  sentence: string
}

// ---- END slice S8a ----

/**
 * "Outreach limits" (`crm.outreach_limits`): the most messages an organisation sends in a day (`daily_cap`, a whole number from 1 to 10000, or null for the system's own number), the most
 * messages one contact may get in 7 days (`weekly_per_contact`, a whole number from 1 to 50, or null for no limit), and the hours in which nothing is sent (`quiet_from` and `quiet_to`, both
 * `HH:MM` on the organisation's own clock, both set or both null, different from each other; the window may go past midnight). Nothing else is stored, and every key is always sent.
 */
export interface OutreachLimitsPayload {
  daily_cap: number | null
  weekly_per_contact: number | null
  quiet_from: string | null
  quiet_to: string | null
}

/**
 * One worked example of the outreach limits: a message at `at` (`Y-m-d H:i`, the organisation's own clock, on the next weekday) may be sent (`allowed`) or is held back, and `code` says why
 * (`quiet_hours`) when it is. Worked out on the server, by the function the mailers use. The limit per contact needs a real contact and is not part of an example.
 */
export interface PreviewOutreachExample {
  at: string
  allowed: boolean
  code: string | null
}

/** The three kinds of document that are numbered, in the order the screen shows them. */
export type NumberedDocument = 'invoice' | 'quote' | 'order'

/** `random` is the code the system has always made (`INV-` and eight capitals); `series` is the organisation's own unbroken count, like `INV/2026-27/00042`. */
export type NumberingMode = 'random' | 'series'

/** What goes between the parts of a number: a slash or a dash. The same for the three kinds. */
export type NumberSeparator = '/' | '-'

/**
 * How one kind of document is numbered: its `mode`, the letters a series starts with (`prefix`, 1 to 12 letters, digits or dashes), the digits the count is filled with zeros up to (`digits`,
 * a whole number from 3 to 8), and whether the financial year is in the number so that the count starts again at 1 each year (`with_year`).
 */
export interface DocumentNumbersKindPayload {
  mode: NumberingMode
  prefix: string
  digits: number
  with_year: boolean
}

/**
 * "Document numbers" (`crm.document_numbers`): the `separator` and, for `invoice`, `quote` and `order`, how that kind is numbered. Every key is always sent and nothing else is stored. A kind
 * that is `random` keeps the code the system makes today; its other three fields only matter for a `series`.
 */
export interface DocumentNumbersPayload {
  separator: NumberSeparator
  invoice: DocumentNumbersKindPayload
  quote: DocumentNumbersKindPayload
  order: DocumentNumbersKindPayload
}

/**
 * "Quote and invoice terms" (`crm.sales_terms`): how many days a quote stays valid (`quote_valid_days`, a whole number from 1 to 3650, or null for no validity date) and how many days after its
 * date an invoice is due (`payment_days`, a whole number from 0 to 365, where 0 is the invoice's own date, or null for no due date). Every key is always sent and nothing else is stored.
 */
export interface SalesTermsPayload {
  quote_valid_days: number | null
  payment_days: number | null
}

/** One reason a deal can be lost for, as the server sends it: its words and the code a deal stores. The code is the server's and is never shown. */
export interface LossReasonApi {
  code: string
  label: string
}

/**
 * "Loss reasons" (`crm.loss_reasons`): the organisation's own list of the reasons a deal can be lost for (`reasons`: up to 20 rows in the order people see them, each one to 60 characters of
 * words, no `<` or `>`, no two the same) and whether a deal cannot be marked Lost without choosing one (`required`). A row that came from the server carries its `code` and sends it back;
 * a row that was just added has none and the server makes it. An empty list is the standard reasons. Every key is always sent and nothing else is stored.
 */
export interface LossReasonsPayload {
  reasons: Array<{ code?: string; label: string }>
  required: boolean
}

/**
 * "Won and lost stages" (`crm.deal_outcomes`): which stage of the shared stage list means a deal was won (`won_stage`) and which means it was lost (`lost_stage`). Each is the `value` of an
 * active stage the server lists (`pickers.stages`), the two are different, and until an organisation saves a version they are `Closed Won` and `Closed Lost`. Every key is always sent and nothing
 * else is stored.
 */
export interface DealOutcomesPayload {
  won_stage: string
  lost_stage: string
}

/** One of the two stages on screen in the preview of "Won and lost stages": the stage a deal stores, the words people read, and how many deals of the organisation are in it now. */
export interface PreviewOutcomeStage {
  stage: string
  label: string
  deals: number
}

/** How many deals would count differently the moment the stages on screen are saved: start to count as won, as lost, and as open (they count as won or lost now). */
export interface PreviewOutcomeChanges {
  to_won: number
  to_lost: number
  to_open: number
}

/** One step of the grade ladder as the server sends it: the grade ("G2"), the designation that goes with it (null when there is none) and the code the server made. The code is the server's and is never shown. */
export interface GradeStepApi {
  code: string
  grade: string
  designation: string | null
}

/**
 * "Designations and grades" (`org.grades`): the organisation's own ladder, in order (`grades`: up to 30 rows, each a grade of one to 20 characters, no `<` or `>`, no two the same, and a
 * designation of up to 60 characters or none). A row that came from the server carries its `code` and sends it back; a row that was just added has none and the server makes it. An empty
 * list is no list: Mobility offers the grades already typed. Nothing is enforced and nobody's grade changes. Every key is always sent and nothing else is stored.
 */
export interface DesignationGradesPayload {
  grades: Array<{ code?: string; grade: string; designation: string | null }>
}

/**
 * "Keeping time of documents" (`documents.retention`): how many days after a document was added to the library it is marked for a person to look at (`keep_days`, a whole number from 30 to 36500, or
 * null for no keeping time, when no document is marked). Every key is always sent and nothing else is stored. Nothing is deleted and nobody is told.
 */
export interface DocumentRetentionPayload {
  keep_days: number | null
}

/** One worked example of the keeping time as the server sends it: a document added on `added` is kept until `keep_until` and marked from `marked_from` (each a plain day), and `sentence` says it whole. */
export interface PreviewRetentionExample {
  added: string
  keep_until: string
  marked_from: string
  sentence: string
}

export interface PolicyPreset {
  key: string
  label: string
  hint: string
  rules: Record<string, unknown>
}

/** One saved change of a rule, as the area read returns the one in force and the one scheduled. */
export interface SavedChange {
  id: number
  version: number
  scope_type: ScopeType
  scope_id: number | string
  effective_from: string
  state: 'set' | 'inherit'
  payload: PolicyPayload | null
  note: string | null
  created_by: number | string | null
  created_at: string
  sentences: PolicySentence[]
}

export interface PolicyLevel {
  scope_type: ScopeType
  scope_id: number | string
  /** "everyone", "the Sales department", "Contract staff", "Priya Shah". */
  applies_to: string
  status: 'in_force' | 'ended' | 'scheduled'
  in_force: SavedChange | null
  scheduled: SavedChange | null
}

export interface AreaDetail {
  key: string
  module: string
  title: string
  purpose: string
  archetype: string
  scopes: ScopeType[]
  settings: AreaSetting[]
  today: string
  pickers: AreaPickers
  presets: PolicyPreset[]
  live: LiveState | null
  levels: PolicyLevel[]
  has_organisation_policy: boolean
  can_edit: boolean
}

export interface HistoryEntry {
  version: number
  effective_from: string
  state: 'set' | 'inherit'
  payload: PolicyPayload | null
  note: string | null
  by: string | null
  created_at: string
  sentences: PolicySentence[]
}

export interface ImpactResult {
  people: number
  names: string[]
  total_people: number
  applies_to: string
}

export type ResolveSource = 'employee' | 'department' | 'grade' | 'category' | 'organisation' | 'none'

export interface ResolveResult {
  source: ResolveSource
  has_policy: boolean
  version: number | null
  considered: Array<{ scope_type: ScopeType; scope_id: number | string; outcome: 'set' | 'inherit' | 'nothing' }>
  applies_to: string | null
  sentences: PolicySentence[]
}

export interface PreviewRequest {
  payload: PolicyPayload
  user_id?: number
  as_of?: string
}

export interface PreviewLeaveType {
  id: number | string
  name: string
  entitlement_to_date: number
  used: number
  balance: number
  next_grant: { date: string; days: number } | null
  year_end: { carry_days: number; expire_days: number }
  series: StripPoint[]
}

export interface PreviewPerson {
  id: number
  name: string
  joined: string | null
}

/** Probation and notice, for one person: when probation ends for a joining day, from the same function the onboarding journey uses. */
export interface PreviewProbation {
  months: number | null
  joining: string
  ends: string | null
}

/** Probation and notice, for one person: the last working day for a notice day, from the same function the exit screen uses. */
export interface PreviewNotice {
  days: number
  notice_date: string
  last_working_day: string
}

export interface PreviewResult {
  payload: PolicyPayload
  sentences: PolicySentence[]
  person: {
    /** Leave policy. An area that is not about leave sends none. */
    leave_types: PreviewLeaveType[]
    as_of: string
    person: PreviewPerson | null
    typical: boolean
    /** Probation and notice only. */
    probation?: PreviewProbation
    notice?: PreviewNotice
    /** Task priorities and deadlines only. */
    work?: PreviewTaskSlaWork
    examples?: PreviewTaskSlaExample[]
    ticket?: PreviewTaskSlaTicket | null
    /** Capability scale and scoring only: the bands and the minimum the rule on screen comes to. Its `examples` are `PreviewCapabilityExample[]`, read as plain data. */
    bands?: PreviewCapabilityBand[]
    min_questions?: number
    /** Performance rating scale only: the number of points the rule on screen gives a new review cycle. Its `examples` are `PreviewRatingExample[]`, read as plain data. */
    points?: number
    /** Credential reminders only: the two numbers the rule on screen comes to. Its `examples` are `PreviewCredentialExample[]`, read as plain data. */
    expiring_days?: number
    reminder_days?: number[]
    /** Hiring stages only: the word each step has under the rule on screen, by step. Its `examples` are `PreviewHiringStageExample[]`, read as plain data. */
    labels?: Record<string, string>
    /** Outreach limits only: what the rule on screen comes to (`daily_cap` is the organisation's number or the system's; `weekly_per_contact` is null for no limit; `quiet` is null for no quiet hours). Its `examples` are `PreviewOutreachExample[]`, read as plain data. */
    daily_cap?: number | null
    weekly_per_contact?: number | null
    quiet?: { from: string; to: string } | null
    /** Document numbers only: the financial year of the day asked about (`2026-27`, or `2027` when the year starts in January), and the number the next document of each kind would get under the rule on screen (`next`, by kind; null for a kind that is a random code). */
    fy?: string
    next?: Partial<Record<NumberedDocument, string | null>>
    /** Quote and invoice terms only: the last day a quote made on `as_of` is valid, and the day an invoice dated `as_of` is due, under the rule on screen (each null when that box is empty). */
    quote_valid_till?: string | null
    invoice_due?: string | null
    /** Quote and invoice terms only: how many of the organisation's open quotes are already past their date today and would be marked Expired by the first daily check after the rule on screen is saved (null when the rule has no number of days for quotes). */
    quotes_to_expire?: number | null
    /** Loss reasons only: the reasons a lost deal will offer under the rule on screen, in order (`{code, label}`: the code is the server's and is never shown), and whether choosing one is required. */
    reasons?: LossReasonApi[]
    required?: boolean
    /** Won and lost stages only: the two stages on screen with the deals in each, how many deals would count differently once they are saved, and the server's plain sentences about it (empty when nothing would change). */
    won?: PreviewOutcomeStage
    lost?: PreviewOutcomeStage
    changes?: PreviewOutcomeChanges
    notes?: string[]
    /** Designations and grades only: the grades Mobility will offer under the rule on screen, in order (`{code, grade, designation}`: the code is the server's and is never shown). */
    steps?: GradeStepApi[]
    /** Keeping time of documents only: the number of days the rule on screen comes to (null for no keeping time). Its `examples` are `PreviewRetentionExample[]`, read as plain data. */
    keep_days?: number | null
  }
}

export interface SaveRequest extends ScopeRef {
  state: 'set' | 'inherit'
  payload?: PolicyPayload
  effective_from?: string
  note?: string
}

export interface SaveResult {
  version: number
  sentences: PolicySentence[]
  applies_to: string
}

export interface PersonHit {
  id: number
  name: string
  department: string | null
}

/** How people start when an area is turned on: `legacy` = the days they have left now, `policy` = the new rules as if they had applied since the leave year began. */
export type OpeningMode = 'legacy' | 'policy'

/** One way to start, with the words the server gives it (shown as they arrive). */
export interface OpeningChoice {
  id: OpeningMode
  label: string
}

/**
 * What switching an area on would do. From the engine track: a 404 means this area has no on / off.
 *
 * `modes` are the ways people can start (an area with nothing to choose sends none) and `default_mode` the one to preselect. In each `opening` row `remaining` is what that person starts
 * with in the `legacy` mode and `by_policy` what they start with in the `policy` mode.
 */
export interface LivePreview {
  ready: boolean
  blockers: string[]
  people: number
  modes: OpeningChoice[]
  default_mode: OpeningMode | null
  opening: Array<{ person: string; leave_type: string; remaining: number; by_policy: number }>
  differences: Array<{ person: string; leave_type: string; old: number; new: number; reason: string }>
}

/** What turning an area on answers: where it stands now, and the way people started (null for an area with nothing to choose). */
export interface TurnOnResult {
  live: LiveState | null
  opening_mode: OpeningMode | null
}
