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
- **Moments.** A row of key figures first, then charts that each answer one question (where things stand, how it changed over time, where the gaps are, what is coming). Everything else
  is text and hairlines. (The first version of the Capability dashboard allowed only two drawn things and had no chart at all; the owner asked for graphs the same day, so the rule changed.)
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
6. **Type and space.** Sizes 12, 14, 16 and 20, 28 for a key figure and 36 for a hero figure only. Weights 400 and 500. Numbers in tabular figures. 4px spacing steps. Card radius from the token; no blur, no coloured shadows.
7. **Accessible by default.** Real buttons with a visible focus ring and an accessible name that says what they open; dots and bars are never the only carrier of meaning (the number
   or a word is); every date button of the calendar says what is on it; hit areas at least 24px.
8. **Charts are for a question, and are never the only carrier of a figure.** Recharts 3 (already installed, already used by the Home and Leave dashboards) draws them through the kit's
   chart blocks, never directly. Every chart: the drawing is hidden from assistive technology (`aria-hidden`), the same numbers are a real table for screen readers and a legend with the
   numbers for everyone; colours come from tokens only; a second shade of the same thing is striped, not just another colour; thin columns with rounded tops, hairline grid, no animation;
   a chart with nothing to draw says so in a sentence. When the rows must be real buttons (a chosen Center, a gap that opens its course) or carry long names, use `HorizontalBars`
   (HTML) instead of a drawing.
9. **Cards are as tall as their own content.** The grid uses `items-start`; a short card is never stretched into a big empty box beside a tall one.

## The blocks

| Block | What it is |
|---|---|
| `DashboardPage` | The frame: title, one-sentence summary, actions, filter row, one quiet note, a notice slot. `DASHBOARD_GRID` is the 12-column card grid. |
| `Panel` | The card: title, optional description and header action, and its own loading / error / empty states. |
| `KpiCard` + `KPI_GRID` | One key figure: label, a 28px number, what it counts, an optional change in words ("3 more than last month", only when both sides are real), loading and "not available" states. A button only when it opens something; its accessible name must then include the figure. Six across at 1280, three on a tablet, two on a phone. |
| `DonutChart` | A part-to-whole ring with the figure in its hole and a legend that names, counts and gives the share of every part (a part with nobody in it stays in the legend). |
| `ColumnChart` | Columns over categories (months, levels): stacked or side by side, one key entry per series, hover card with the exact numbers, a hidden table. |
| `HorizontalBars` | A ranked or compared list as bars on a faint track, with optional grid lines and a scale (percent). Rows can be toggle buttons. On a phone the name sits above a full-width bar. |
| `chart-parts` | `ChartSeries`, `Swatch`, `StripePattern`, `ChartLegend`, `ChartKey`, `ChartTable`, `ChartTooltip`: what every chart is made of. |
| `HeroMetric` + `TrustBar` | The one big figure, and the stacked bar that says how far to trust it (named, counted and given a percentage in its legend). `TrustBar compact` is the slim legend-less version for inside a key-figure card. |
| `ActionList` | "What do I do now": numbered first few, the rest quieter beneath, a real sentence when there is nothing to do. |
| `RankedBars` | A ranked list with a thin bar under each name; a row can be a toggle (a chosen centre). |
| `ProgressList` | "How far along": a percentage and a thin bar; nothing to measure says "No data yet", never 0%. |
| `MiniCalendar` | A month grid with a dot on days that have something, and a list under it (a chosen day, or overdue plus the next 14 days). Built on `components/ui/calendar.tsx`. |
| `ActivityList`, `GlanceStrip` | Who did what; and the quiet one-line library counts. |
| `DashboardFilters`, `SegmentedControl` | The shared filter row and the either-or switch. The row is: an optional search box (`search`, sent once typing pauses), a label above each dropdown (`fields`), one "More filters (n)" popover for dates, numbers, switches and the rarely used dropdowns (`more`, native controls because a popover closes on the app's own Select), a `trailing` slot for the view switch and the main action, and Clear, which appears only while something is filtered. A drawer is never used for filters. Talent uses it on every screen (25 Dec 2026): `lib/talent/filter-state.ts` turns each screen's own word for "all" (`''`, `'All'`, `'all'`) into the kit's one word and back. |
| `calendar-days.ts` | The date rules (local dates, never UTC; Monday-first grid; the range to ask the server for). |

Every block is props-only, so it renders and clicks in a test with `lib/scaffolds/dom-test-kit`. Tests: `lib/dashboard-kit/dashboard-kit.test.tsx`.

## Chart colours (validated)

The hues, by what they mean, in the validated order: blue, orange, teal, indigo (red is left out because it reads as an alarm). The same kind of thing is the same hue on every chart.
Both themes were run through the dataviz palette validator (`validate_palette.js`). **Light passes.** On a light card orange and teal are below 3:1, which the validator allows only with
visible labels or a table; every chart has both. **Dark: the shared `--chart-orange` and `--chart-teal` tokens are too light for the validator's band**, so the kit uses `--dash-orange`
and `--dash-teal` (`app/globals.css`): identical to the shared tokens on a light page, darker on a dark one; all checks pass. Use them, not the shared pair, in any dashboard chart.

## What the real browser taught us about charts (each cost a fix)

- A visually-hidden **table must be wrapped** in the hidden box (`<div class="sr-only"><table>`): a table ignores a 1px width, sizes itself to its content and pushed the whole page
  67px wider than the screen. jsdom cannot see this.
- Recharts puts a **tab-focusable layer** inside the ring (`Pie` `rootTabIndex` defaults to 0), which axe reports as `aria-hidden-focus` inside the hidden drawing. Set `rootTabIndex={-1}`,
  and `accessibilityLayer={false}` on every chart (the table and legend are the accessible version).
- A label that wraps ("Checked by someone else") pushes its figure lower than the cards beside it: the label row is two lines tall (`min-h-8`) on every key-figure card.
- A bar chart with a fixed label column leaves a phone about 70px of bar: below `sm` the name goes on its own line and the grid lines and scale are dropped.
- `ResponsiveContainer` gets `initialDimension` so the first paint (and a test) has a size.
- Test dark mode with the app's own switch (`<html class="dark">`), and measure the card colour to prove it applied: `prefers-color-scheme` alone does nothing in this app.

## Building a module dashboard from it

1. Put the numbers and the words in a pure file with its own test (see `lib/competency/dashboard-figures.ts`): the summary sentence, the six key figures, the do-next list, the rows for each
   card and the data and series of each chart. A chart's figures come from the server's counts; nothing is estimated or compared with a past figure the server did not send.
2. Write one props-only view that composes `DashboardPage` and `Panel`s. Keep data fetching, routing and filter state in a thin container (see `cm-command-center.tsx`).
3. Give each separate data source its own request and its own `Panel` state (the Capability dashboard has three: the figures, the calendar and the chart feed, so a missing or slow one blanks only its own cards).
4. Map "what opens what" in one small file (`cm-dashboard-targets.ts`), through `resolveAccessLink` so a profile without the right sees a message, not a wrong page.
5. Test: the rules, the view with fixtures shaped like the real server answer, and one real-browser pass (three widths, light and dark, keyboard, axe, hover a chart, no sideways scroll).

The page order that works: title, one summary sentence, filters, **key figures**, **charts** (where things stand), **what to do and what is due** (stack cards in two columns so neither side leaves
an empty block), the quiet counts line.

## Rollout order for the other dashboards (each is its own task)

Home (HR / admin), Home (everyone else), Talent, LMS, Leave, Expense, Attendance, Agentic, GTM, Group. Each swaps its local `KpiCard` / ring / `Widget` for the kit blocks and
keeps its own cards and data. Start with the two Home dashboards: they already use `shared/business` and are the most visible.

## Known issues found on the way (not fixed here)

- The app shell's off-canvas mobile sidebar is `aria-hidden` but holds focusable links (axe `aria-hidden-focus`, serious), and the header's user-menu button has no accessible name at
  phone width (axe `button-name`, critical). Both appear on every screen, the Home dashboard included.
- `docs/frontend/design-system-strategy.md` says to write colours as `hsl(var(--token))`, but the tokens in `app/globals.css` hold full `hsl(...)` values, so that form is invalid CSS.
  Use the Tailwind classes (`bg-card`, `text-muted-foreground`, `bg-primary`) or `var(--token)` directly.
- Contrast: white text on the `--success` and `--warning` fills is about 2.3:1 and 2.1:1. The kit puts no text on those fills; use the token's own foreground colour.
