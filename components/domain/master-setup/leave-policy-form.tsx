'use client'

/**
 * Master setup: the leave rules, one leave type at a time.
 *
 * Short rows, in the order a person thinks them: how days arrive, what happens to a joiner, what happens to days left over, what happens when they run out, whether the leave is
 * paid, whether days can be cashed in, and (folded away, with a count of how many are set) the rare ones. Each row hides what does not apply instead of greying it:
 *
 *   - "pro rata by month" is not offered when days arrive monthly;
 *   - "carry over up to" shows its number only when days carry over; "keep adding" shows its maximum; carried days can expire only when some carry over;
 *   - "when days run out" and its limit below zero do not exist for leave that is not paid;
 *   - "cash in days" exists only for leave that is paid, and only when the server lists the setting (it does so once the whole of cashing in is built).
 *
 * A leave type that has no rules yet starts from an example. The examples, the leave types, the months and the choices' own words come from the server (`presets`, `pickers`,
 * `settings`); what the server refuses comes back as a sentence for a field and is shown under that field.
 */

import { useId, useMemo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { PageTabs, TabPanel } from '@/components/shared/scaffolds/page-tabs'
import { Switch } from '@/components/ui/switch'
import {
  applicable,
  chooseRunsOut,
  chooseUnused,
  cleanPayload,
  cycleMonthDefault,
  daysPerYear,
  defaultRules,
  leaveTypeOfPath,
  MORE_RULE_KEYS,
  moreRulesSet,
  readLeavePayload,
  rulesFromPreset,
  samePayload,
  withLeaveType,
  withRule,
  type RuleKey,
} from '@/lib/master-setup/payload'
import type { AreaDetail, AreaSetting, LeavePolicyPayload, LeaveTypeRules, PolicyPayload } from '@/types/master-setup'
import { cn } from '@/lib/utils'
import { COPY } from './copy'
import type { PolicyFocus, PolicyFormProps, PolicyKind } from './policy-kind'
import { EncashmentSection } from './encashment-section'
import { ChoiceSelect, DaysInput, RuleRow, Segmented, type Choice } from './rule-controls'
import { ScrollCue } from './scroll-cue'

const TAB_PREFIX = 'leave-types'

interface TypeTab {
  id: string
  name: string
  set: boolean
}

/** The leave types the organisation has, in the server's order, then any that a rule names and the organisation no longer lists. */
export function leaveTabs(detail: AreaDetail, draft: LeavePolicyPayload): TypeTab[] {
  const tabs: TypeTab[] = detail.pickers.leave_types.map((type) => ({ id: String(type.id), name: type.name, set: String(type.id) in draft.leave_types }))
  const known = new Set(tabs.map((tab) => tab.id))

  for (const id of Object.keys(draft.leave_types)) {
    if (!known.has(id)) tabs.push({ id, name: COPY.unknownLeaveType, set: true })
  }

  return tabs
}

/** A choice's words from the server when it lists them, from copy.ts when it does not. */
function choicesFrom<V extends string>(settings: readonly AreaSetting[], key: string, fallback: ReadonlyArray<Choice<V>>): Array<Choice<V>> {
  const listed = settings.find((setting) => setting.key === key)?.options ?? []
  if (listed.length === 0) return [...fallback]

  const known = new Set<string>(fallback.map((choice) => choice.value))
  const fromServer = listed.filter((option) => known.has(option.value)).map((option) => ({ value: option.value as V, label: option.label }))

  return fromServer.length > 0 ? fromServer : [...fallback]
}

export function LeavePolicyForm({ detail, draft, onChange, errors, disabled, view, onView }: PolicyFormProps<LeavePolicyPayload>) {
  const uid = useId()
  const defaults = useMemo(() => defaultRules(detail.settings), [detail.settings])
  const tabs = useMemo(() => leaveTabs(detail, draft), [detail, draft])
  const [moreOpen, setMoreOpen] = useState(false)

  const active = tabs.find((tab) => tab.id === view) ?? tabs[0] ?? null

  if (!active) return <p className="text-sm text-muted-foreground">{COPY.noLeaveTypes}</p>

  const rules = draft.leave_types[active.id] ?? null
  const path = (key: string) => `leave_types.${active.id}.${key}`
  const live = detail.live?.live === true
  const monthLabel = detail.pickers.months.find((month) => Number(month.value) === draft.cycle_start_month)?.label ?? ''

  const replace = (next: LeaveTypeRules) => onChange(withLeaveType(draft, active.id, next))

  return (
    <div className="space-y-4">
      <ScrollCue>
        <PageTabs
          tabs={tabs.map((tab) => ({ id: tab.id, label: tab.set ? tab.name : `${tab.name} · ${COPY.typeNotSet}` }))}
          active={active.id}
          onChange={onView}
          label={COPY.leaveTypes}
          idPrefix={TAB_PREFIX}
        />
      </ScrollCue>

      <TabPanel id={active.id} active={active.id} idPrefix={TAB_PREFIX}>
        {rules === null ? (
          <StartRules
            name={active.name}
            detail={detail}
            disabled={disabled}
            groupName={`${uid}-start`}
            onStart={(started) => replace(started)}
          />
        ) : (
          <RulesRows
            uid={uid}
            detail={detail}
            rules={rules}
            defaults={defaults}
            disabled={disabled}
            errors={errors}
            path={path}
            live={live}
            monthLabel={monthLabel}
            cycleMonth={draft.cycle_start_month}
            onCycleMonth={(month) => onChange({ ...draft, cycle_start_month: month })}
            onRules={replace}
            moreOpen={moreOpen}
            onMoreOpen={setMoreOpen}
          />
        )}
      </TabPanel>
    </div>
  )
}

/** A leave type with no rules yet: start from one of the server's examples. */
function StartRules({ name, detail, disabled, groupName, onStart }: {
  name: string
  detail: AreaDetail
  disabled: boolean
  groupName: string
  onStart: (rules: LeaveTypeRules) => void
}) {
  const presets = detail.presets

  return (
    <div className="divide-y divide-border border-y border-border">
      <p className="py-3 text-sm text-muted-foreground">{COPY.noRulesYet(name)}</p>
      {presets.length > 0 ? (
        <RuleRow label={COPY.startFromExample} hint={COPY.examplesNote}>
          {(ids) => (
            <>
              <Segmented
                name={groupName}
                labelledBy={ids.label}
                describedBy={ids.describedBy}
                value={null}
                choices={presets.map((preset) => ({ value: preset.key, label: preset.label }))}
                disabled={disabled}
                onChange={(key) => {
                  const preset = presets.find((candidate) => candidate.key === key)
                  if (preset) onStart(rulesFromPreset(preset, detail.settings))
                }}
              />
              <ul className="space-y-0.5 text-sm text-muted-foreground">
                {presets.map((preset) => (
                  <li key={preset.key}>
                    <span className="font-medium text-foreground">{preset.label}</span> {preset.hint}
                  </li>
                ))}
              </ul>
            </>
          )}
        </RuleRow>
      ) : (
        <div className="py-3">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onStart(defaultRules(detail.settings))}
            className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 sm:min-h-8"
          >
            {COPY.startRules(name)}
          </button>
        </div>
      )}
    </div>
  )
}

function RulesRows({ uid, detail, rules, defaults, disabled, errors, path, live, monthLabel, cycleMonth, onCycleMonth, onRules, moreOpen, onMoreOpen }: {
  uid: string
  detail: AreaDetail
  rules: LeaveTypeRules
  defaults: LeaveTypeRules
  disabled: boolean
  errors: Record<string, string>
  path: (key: string) => string
  live: boolean
  monthLabel: string
  cycleMonth: number
  onCycleMonth: (month: number) => void
  onRules: (rules: LeaveTypeRules) => void
  moreOpen: boolean
  onMoreOpen: (open: boolean) => void
}) {
  const show = applicable(rules)
  const err = (key: string) => errors[path(key)]
  const set = <K extends RuleKey>(key: K, value: LeaveTypeRules[K]) => onRules(withRule(rules, key, value))

  const arrives = choicesFrom<LeaveTypeRules['arrives']>(detail.settings, 'arrives', [
    { value: 'yearly', label: COPY.arrivesYearly },
    { value: 'monthly', label: COPY.arrivesMonthly },
  ])
  const joiners = choicesFrom<LeaveTypeRules['joiner_proration']>(detail.settings, 'joiner_proration', [
    { value: 'none', label: COPY.joinNone },
    { value: 'by_month', label: COPY.joinMonth },
    { value: 'by_day', label: COPY.joinDay },
  ]).filter((choice) => choice.value !== 'by_month' || show.proratedByMonth)

  const unused: Array<Choice<LeaveTypeRules['unused']>> = [
    { value: 'expire', label: COPY.unusedExpire },
    { value: 'carry_cap', label: COPY.unusedCarry },
    { value: 'keep_adding', label: COPY.unusedKeep },
  ]
  const runsOut: Array<Choice<LeaveTypeRules['runs_out']>> = [
    { value: 'block', label: COPY.runsBlock },
    { value: 'unpaid_extra', label: COPY.runsUnpaid },
    { value: 'allow_negative', label: COPY.runsNegative },
  ]

  const encashListed = detail.settings.some((setting) => setting.key === 'encash')
  const moreSet = moreRulesSet(rules, defaults).length
  const moreHasError = MORE_RULE_KEYS.some((key) => err(key))
  const moreShown = moreOpen || moreHasError
  const moreId = `${uid}-more`

  const months = detail.pickers.months.map((month) => ({ value: String(month.value), label: month.label }))

  return (
    <div className="divide-y divide-border border-y border-border">
      <RuleRow label={COPY.daysArrive} error={[err('arrives'), err('amount'), errors.cycle_start_month]}>
        {(ids) => (
          <>
            <Segmented
              name={`${uid}-arrives`}
              labelledBy={ids.label}
              describedBy={ids.describedBy}
              value={rules.arrives}
              choices={arrives}
              disabled={disabled}
              fieldPath={path('arrives')}
              onChange={(value) => set('arrives', value)}
            />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm text-foreground">
              <span>{COPY.everyoneGets}</span>
              <DaysInput
                label={COPY.daysLabel}
                value={rules.amount}
                onValue={(value) => set('amount', value ?? 0)}
                disabled={disabled}
                invalid={Boolean(err('amount'))}
                describedBy={ids.describedBy}
                fieldPath={path('amount')}
              />
              {rules.arrives === 'yearly' ? (
                live ? (
                  <span>{`${COPY.daysOnThe} ${monthLabel}`}</span>
                ) : (
                  <>
                    <span>{COPY.daysOnThe}</span>
                    <ChoiceSelect
                      label={COPY.monthLabel}
                      value={String(cycleMonth)}
                      options={months}
                      disabled={disabled}
                      invalid={Boolean(errors.cycle_start_month)}
                      describedBy={ids.describedBy}
                      fieldPath="cycle_start_month"
                      onValue={(value) => onCycleMonth(Number(value))}
                    />
                  </>
                )
              ) : (
                <span>{COPY.daysEveryMonth}</span>
              )}
            </div>
          </>
        )}
      </RuleRow>

      <RuleRow label={COPY.joiners} error={err('joiner_proration')}>
        {(ids) => (
          <Segmented
            name={`${uid}-joiners`}
            labelledBy={ids.label}
            describedBy={ids.describedBy}
            value={rules.joiner_proration}
            choices={joiners}
            disabled={disabled}
            fieldPath={path('joiner_proration')}
            onChange={(value) => set('joiner_proration', value)}
          />
        )}
      </RuleRow>

      <RuleRow label={COPY.unusedDays} error={[err('unused'), err('carry_cap'), err('max_balance'), err('carry_expiry_months')]}>
        {(ids) => (
          <>
            <Segmented
              name={`${uid}-unused`}
              labelledBy={ids.label}
              describedBy={ids.describedBy}
              value={rules.unused}
              choices={unused}
              disabled={disabled}
              fieldPath={path('unused')}
              onChange={(value) => onRules(chooseUnused(rules, value, defaults))}
            />
            {show.carryCap && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-foreground">
                <span>{COPY.upTo}</span>
                <DaysInput
                  label={COPY.carryLimitLabel}
                  value={rules.carry_cap}
                  onValue={(value) => set('carry_cap', value ?? 0)}
                  unit={COPY.unitDays}
                  disabled={disabled}
                  invalid={Boolean(err('carry_cap'))}
                  describedBy={ids.describedBy}
                  fieldPath={path('carry_cap')}
                />
              </div>
            )}
            {show.maxBalance && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-foreground">
                <span>{COPY.toAMaximumOf}</span>
                <DaysInput
                  label={COPY.maxBalanceLabel}
                  value={rules.max_balance}
                  allowEmpty
                  onValue={(value) => set('max_balance', value)}
                  unit={COPY.unitDays}
                  disabled={disabled}
                  invalid={Boolean(err('max_balance'))}
                  describedBy={ids.describedBy}
                  fieldPath={path('max_balance')}
                />
              </div>
            )}
            {show.carryExpiry && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-foreground">
                <span>{COPY.carryExpiry}</span>
                <DaysInput
                  label={COPY.carryExpiry}
                  value={rules.carry_expiry_months}
                  integer
                  allowEmpty
                  placeholder={COPY.carryExpiryNone}
                  onValue={(value) => set('carry_expiry_months', value)}
                  unit={COPY.unitMonths}
                  disabled={disabled}
                  invalid={Boolean(err('carry_expiry_months'))}
                  describedBy={ids.describedBy}
                  fieldPath={path('carry_expiry_months')}
                />
                <span className="text-xs text-muted-foreground">{COPY.carryExpiryHint}</span>
              </div>
            )}
          </>
        )}
      </RuleRow>

      {show.runsOut && (
        <RuleRow label={COPY.runsOut} error={[err('runs_out'), err('negative_limit')]}>
          {(ids) => (
            <>
              <Segmented
                name={`${uid}-runs`}
                labelledBy={ids.label}
                describedBy={ids.describedBy}
                value={rules.runs_out}
                choices={runsOut}
                disabled={disabled}
                fieldPath={path('runs_out')}
                onChange={(value) => onRules(chooseRunsOut(rules, value, defaults))}
              />
              {show.negativeLimit && (
                <div className="flex flex-wrap items-center gap-2 text-sm text-foreground">
                  <span>{COPY.upTo}</span>
                  <DaysInput
                    label={COPY.negativeLimitLabel}
                    value={rules.negative_limit}
                    onValue={(value) => set('negative_limit', value ?? 0)}
                    unit={COPY.unitDays}
                    disabled={disabled}
                    invalid={Boolean(err('negative_limit'))}
                    describedBy={ids.describedBy}
                    fieldPath={path('negative_limit')}
                  />
                </div>
              )}
            </>
          )}
        </RuleRow>
      )}

      <RuleRow label={COPY.paid} error={err('paid')} hint={rules.paid ? undefined : COPY.paidOff}>
        {(ids) => (
          <label className="inline-flex min-h-10 items-center gap-3 sm:min-h-8">
            <Switch
              checked={rules.paid}
              disabled={disabled}
              aria-labelledby={ids.label}
              aria-describedby={ids.describedBy}
              data-field={path('paid')}
              onChange={(event) => set('paid', event.target.checked)}
            />
          </label>
        )}
      </RuleRow>

      {encashListed && show.encashChoice && <EncashmentSection rules={rules} defaults={defaults} onRules={onRules} errors={errors} path={path} disabled={disabled} />}

      <div className="py-1">
        <button
          type="button"
          aria-expanded={moreShown}
          aria-controls={moreId}
          onClick={() => onMoreOpen(!moreOpen)}
          className="flex min-h-10 w-full items-center gap-2 rounded-lg px-1 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
        >
          <ChevronRight className={cn('size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', moreShown && 'rotate-90')} strokeWidth={1.5} aria-hidden="true" />
          <span>
            {COPY.moreRules}
            {' '}
            <span className="text-xs font-normal text-muted-foreground">{COPY.moreRulesSet(moreSet)}</span>
          </span>
        </button>

        {moreShown && (
          <div id={moreId} className="divide-y divide-border">
            <RuleRow label={COPY.eligibility} error={err('eligibility_after_months')}>
              {(ids) => (
                <DaysInput label={COPY.eligibility} value={rules.eligibility_after_months} integer onValue={(value) => set('eligibility_after_months', value ?? 0)} unit={COPY.eligibilityUnit} disabled={disabled} invalid={Boolean(err('eligibility_after_months'))} describedBy={ids.describedBy} fieldPath={path('eligibility_after_months')} />
              )}
            </RuleRow>
            <RuleRow label={COPY.minDays} error={err('min_days')}>
              {(ids) => (
                <DaysInput label={COPY.minDays} value={rules.min_days} allowEmpty placeholder={COPY.noLimit} onValue={(value) => set('min_days', value)} unit={COPY.unitDays} disabled={disabled} invalid={Boolean(err('min_days'))} describedBy={ids.describedBy} fieldPath={path('min_days')} />
              )}
            </RuleRow>
            <RuleRow label={COPY.maxDays} error={err('max_days')}>
              {(ids) => (
                <DaysInput label={COPY.maxDays} value={rules.max_days} allowEmpty placeholder={COPY.noLimit} onValue={(value) => set('max_days', value)} unit={COPY.unitDays} disabled={disabled} invalid={Boolean(err('max_days'))} describedBy={ids.describedBy} fieldPath={path('max_days')} />
              )}
            </RuleRow>
            <RuleRow label={COPY.noticeDays} error={err('notice_days')}>
              {(ids) => (
                <DaysInput label={COPY.noticeDays} value={rules.notice_days} integer onValue={(value) => set('notice_days', value ?? 0)} unit={COPY.noticeUnit} disabled={disabled} invalid={Boolean(err('notice_days'))} describedBy={ids.describedBy} fieldPath={path('notice_days')} />
              )}
            </RuleRow>
            <RuleRow label={COPY.halfDay} error={err('half_day')}>
              {(ids) => (
                <label className="inline-flex min-h-10 items-center gap-3 sm:min-h-8">
                  <Switch checked={rules.half_day} disabled={disabled} aria-labelledby={ids.label} aria-describedby={ids.describedBy} data-field={path('half_day')} onChange={(event) => set('half_day', event.target.checked)} />
                </label>
              )}
            </RuleRow>
            <RuleRow label={COPY.backdate} error={err('backdate_days')}>
              {(ids) => (
                <DaysInput label={COPY.backdate} value={rules.backdate_days} integer onValue={(value) => set('backdate_days', value ?? 0)} unit={COPY.backdateUnit} disabled={disabled} invalid={Boolean(err('backdate_days'))} describedBy={ids.describedBy} fieldPath={path('backdate_days')} />
              )}
            </RuleRow>
          </div>
        )}
      </div>
    </div>
  )
}

function focusOf(draft: LeavePolicyPayload, view: string | null, detail: AreaDetail): PolicyFocus {
  const tabs = leaveTabs(detail, draft)
  const active = tabs.find((tab) => tab.id === view) ?? tabs[0] ?? null
  const rules = active ? draft.leave_types[active.id] : undefined

  return {
    id: active ? active.id : null,
    name: active ? active.name : null,
    daysPerYear: rules ? daysPerYear(rules) : null,
    hasRule: Object.keys(draft.leave_types).length > 0,
  }
}

/** What the generic screen needs to know about leave rules. */
export const leavePolicyKind: PolicyKind<LeavePolicyPayload> = {
  read: (raw: PolicyPayload | null, detail) => readLeavePayload(raw, defaultRules(detail.settings), cycleMonthDefault(detail.settings)),
  clean: (draft) => cleanPayload(draft) as unknown as PolicyPayload,
  same: samePayload,
  firstView: (draft, detail) => {
    const tabs = leaveTabs(detail, draft)

    return (tabs.find((tab) => tab.set) ?? tabs[0])?.id ?? null
  },
  viewOfPath: leaveTypeOfPath,
  focus: focusOf,
  cycleMonth: (draft) => draft.cycle_start_month,
  Form: LeavePolicyForm,
}
