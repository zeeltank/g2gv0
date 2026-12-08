# Dashboard kit

One set of building blocks, in `components/shared/dashboard/`, for the dashboard of every module and for the main dashboard. The Capability Intelligence dashboard
(`components/domain/competency/cm-command-center-view.tsx`) is the first screen built from it and the model to copy.

Written 8 Dec 2026. Layer 2 in `docs/frontend/design-system-strategy.md`: used by more than one domain, so it lives in `shared`. Nothing here edits `components/ui/*`.

## Why it exists

The app had about eleven dashboards and eleven separate copies of a KPI tile or ring (Talent, LMS, Group, GTM, Agentic, plans, certifications ...). Only the two Home dashboards
shared code. The Capability dashboard was also hard to read: six identical counters, four rings whose colours meant nothing, six filters, eleven links called "View all", and almost
everything behind a closed dropdown. This kit fixes the building blocks once.

## The direction (five lines)

- **Product.** A page where someone sees in five seconds how things stand and what to do next.
- **Character.** Calm, exact, plainspoken.
- **World.** A ledger: ruled lines, tick marks, a wall chart. Quiet cool-neutral surfaces; one accent, the product blue.
- **Moments.** At most two drawn things per dashboard (the hero figure with its trust bar, the ranked list with thin bars). Everything else is text and hairlines.
- **Signature.** Where a level appears, show it on the five-tick scale.

## The rules every dashboard follows

1. **Answer first, then detail.** A one-sentence summary under the title, built from the numbers by a tested function (never written by a model, so it is always true). Then what
   the person should do (a numbered list of at most three, the rest listed quietly beneath). Then the evidence.
2. **Nothing hidden behind a closed section.** Progressive disclosure means "a link to more", not "the useful part is collapsed".
3. **Every card fails on its own.** Use `Panel`: loading, error (with Try again) and empty are states of the card, so one slow source never blanks the page. A server that does not
   have a route yet (HTTP 404) is reported as "not available", not as an error to retry.
4. **Colour carries status, never decoration.** Surfaces and text are neutral. One accent. Green, amber and red only for status, always with an icon or a word as well. The trust bar
   is one hue: solid for "checked", striped for "self-rated", plain grey for the rest.
5. **Plain words.** Sentence case, no exclamation marks, singular and plural agreeing, a number always says what it counts and what it is compared with.
6. **Type and space.** Sizes 12, 14, 16, 20 and 36 only. Weights 400 and 500. Numbers in tabular figures. 4px spacing steps. Card radius from the token; no blur, no coloured shadows.
7. **Accessible by default.** Real buttons with a visible focus ring and an accessible name that says what they open; dots and bars are never the only carrier of meaning (the number
   or a word is); every date button of the calendar says what is on it; hit areas at least 24px.
8. **No chart library unless the data needs one.** Thin CSS bars (`Meter`) cover ranked lists and progress. Recharts 3 is installed and is the choice for a real trend line, through
   `lib/chart-colors.ts`.
9. **Cards are as tall as their own content.** The grid uses `items-start`; a short card is never stretched into a big empty box beside a tall one.

## The blocks

| Block | What it is |
|---|---|
| `DashboardPage` | The frame: title, one-sentence summary, actions, filter row, one quiet note, a notice slot. `DASHBOARD_GRID` is the 12-column card grid. |
| `Panel` | The card: title, optional description and header action, and its own loading / error / empty states. |
| `HeroMetric` + `TrustBar` | The one big figure, and the stacked bar that says how far to trust it (named, counted and given a percentage in its legend). |
| `ActionList` | "What do I do now": numbered first few, the rest quieter beneath, a real sentence when there is nothing to do. |
| `RankedBars` | A ranked list with a thin bar under each name; a row can be a toggle (a chosen centre). |
| `ProgressList` | "How far along": a percentage and a thin bar; nothing to measure says "No data yet", never 0%. |
| `MiniCalendar` | A month grid with a dot on days that have something, and a list under it (a chosen day, or overdue plus the next 14 days). Built on `components/ui/calendar.tsx`. |
| `ActivityList`, `GlanceStrip` | Who did what; and the quiet one-line library counts. |
| `DashboardFilters`, `SegmentedControl` | The shared filter row (Clear appears only while something is filtered) and the either-or switch. |
| `calendar-days.ts` | The date rules (local dates, never UTC; Monday-first grid; the range to ask the server for). |

Every block is props-only, so it renders and clicks in a test with `lib/scaffolds/dom-test-kit`. Tests: `lib/dashboard-kit/dashboard-kit.test.tsx`.

## Building a module dashboard from it

1. Put the numbers and the words in a pure file with its own test (see `lib/competency/dashboard-figures.ts`): the summary sentence, the do-next list, the rows for each card.
2. Write one props-only view that composes `DashboardPage` and `Panel`s. Keep data fetching, routing and filter state in a thin container (see `cm-command-center.tsx`).
3. Give each separate data source its own request and its own `Panel` state.
4. Map "what opens what" in one small file (`cm-dashboard-targets.ts`), through `resolveAccessLink` so a profile without the right sees a message, not a wrong page.
5. Test: the rules, the view with fixtures shaped like the real server answer, and one real-browser pass (three widths, keyboard, axe).

## Rollout order for the other dashboards (each is its own task)

Home (HR / admin), Home (everyone else), Talent, LMS, Leave, Expense, Attendance, Agentic, GTM, Group. Each swaps its local `KpiCard` / ring / `Widget` for the kit blocks and
keeps its own cards and data. Start with the two Home dashboards: they already use `shared/business` and are the most visible.

## Known issues found on the way (not fixed here)

- The app shell's off-canvas mobile sidebar is `aria-hidden` but holds focusable links (axe `aria-hidden-focus`, serious), and the header's user-menu button has no accessible name at
  phone width (axe `button-name`, critical). Both appear on every screen, the Home dashboard included.
- `docs/frontend/design-system-strategy.md` says to write colours as `hsl(var(--token))`, but the tokens in `app/globals.css` hold full `hsl(...)` values, so that form is invalid CSS.
  Use the Tailwind classes (`bg-card`, `text-muted-foreground`, `bg-primary`) or `var(--token)` directly.
- Contrast: white text on the `--success` and `--warning` fills is about 2.3:1 and 2.1:1. The kit puts no text on those fills; use the token's own foreground colour.
