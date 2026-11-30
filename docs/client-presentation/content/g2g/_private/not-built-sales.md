# Not to be claimed: family `sales` (Sales and Marketing Intelligence)

Written 2026-11-28 from the code in `hp_erp` and `g2gv0` (read only) and SELECT-only queries on the **dev database, host 202.47.117.220, tenant 6**. Production is not reachable from here, so every "on live" line says what the code or the logs say, not what live shows.
Nothing below goes into a sheet, a tour or a slide. Evidence is path:line (line numbers as of today).

## A. Rows the sidebar hides (the menu file returns them; the front end draws none of them)

| What | Why it is not a screen | Evidence |
|---|---|---|
| Signal Review | Merged into Market Signals on 13 Nov; both addresses redirect to `/signals`; row kept at status 1 so a rights save does not wipe it | `g2gv0/lib/signals-nav.ts:46-51` |
| Contacts (Sales and Support) | Merged into Organizations (People tab, All people scope); addresses redirect | `g2gv0/lib/signals-nav.ts:163-175` |
| Products, Services, Price Books | Merged into the Product Portfolio; Price Books were removed (S16) | `g2gv0/lib/signals-nav.ts:68-89`, `g2gv0/hooks/content-map-crm.ts:84-87` |
| SMS Notifier (Sales, Support), Outreach Approvals, the old Outreach screen | Folded into the Outreach tab of Market Signals (Messages > SMS log is read only) | `g2gv0/lib/signals-nav.ts:243-268`, `g2gv0/components/domain/signals/outreach/messages-panel.tsx:55` |
| Agent Run History row | Not drawn; its address redirects to the Run Log section "Sales & Marketing agents" (the item uses that screen, tied to this row because the agent API checks a right on it) | `g2gv0/lib/signals-nav.ts:215-241`, `g2gv0/lib/agent/run-log-tabs.ts:8` |
| Automation Rules, Master Fields | Merged into Workflows and Field settings; menu rows deleted on dev and db3 | `g2gv0/lib/signals-nav.ts:196-241` |
| Sales Kit row | Rights row of a tab, not a screen (the item describes the tab) | `g2gv0/lib/signals-nav.ts:270-295` |
| The menu file lists "Market Signals" twice under GTM | Same screen; one item | `g2gv0/docs/client-presentation/content/g2g/g2g-menu-2026-11-28.json` |

## B. Removed modules the older draft or old screens may still mention

- Partner Network, Prospecting, Forecast, Purchase Orders, Vendors: removed 26 Nov. Do not mention partner matching, forecast projections or purchase orders. Evidence: `hp_erp/Docs/agentic-crm/00-PROGRESS.md:39-49`.
- Price books and "CPQ price lists": removed; a sub-product holds its own price. Evidence: `g2gv0/lib/signals-nav.ts:75`.
- The Reports shell comment still says "Forecast Projections" and the pre-built list still has "Prospecting and ICP fit": both belong to removed modules. Evidence: `g2gv0/components/domain/crm/crm-reports-shell.tsx:8`, `hp_erp/app/Domain/Gtm/Reports/ReportService.php:39`.

## C. Nothing runs on a clock: never write "runs automatically", "every day", "scheduled"

| Claim to avoid | Why | Evidence |
|---|---|---|
| Scheduled signal research | Registered only when `SIGNALS_SCHEDULED_RESEARCH=true`; default false; research starts from the Generate Signals button | `hp_erp/routes/console.php:271-282`, `hp_erp/config/signals.php:276` |
| Automations firing by themselves | They start when the event runner (every 10 minutes) delivers an event; retries come from the 5-minute tick | `hp_erp/app/Domain/Gtm/Workflows/WorkflowHealth.php:12-30` |
| Timed connector syncs, scheduled reports e-mail, scheduled outreach sends, overdue-invoice and renewal sweeps | All need `php artisan schedule:run` every minute plus a queue worker on the `signals` queue | `hp_erp/Docs/agentic-crm/OPS-SCHEDULER.md:19-34`, `g2gv0/components/domain/reports/schedule-dialog.tsx:7` |
| Anything about the live clock | On 3 Nov nothing had ever run on a clock on live; no later proof exists. Dev: the newest row in `g2g_platform_task_runs` is 2026-09-24 (SELECT, dev) | `hp_erp/Docs/agentic-crm/OPS-SCHEDULER.md:23` |

## D. Sending

- The Outreach tab has a **Send now** button on an approved message. It works only when `GTM_OUTREACH_SENDING_ENABLED` is on; timed sends also need `GTM_OUTREACH_SCHEDULER_ENABLED`. The sheet says "draft, check, approve". Never write "nothing sends" or "sends automatically". Evidence: `g2gv0/components/domain/signals/outreach/messages-panel.tsx:420`, `hp_erp/config/gtm.php:29,39`, `hp_erp/app/Domain/Gtm/OutreachMailer.php:116-117`.
- The 27 Nov log says sending is enabled on dev for tenant 6 and that nothing was sent; the live setting is unknown. Evidence: `hp_erp/Docs/agentic-crm/00-PROGRESS.md:33`.
- CRM e-mail (Leads, Campaigns, Organizations, workflow "Email the quote"): with `CRM_EMAIL_SENDING_ENABLED` off (default) a send queues the message and delivers nothing. Evidence: `hp_erp/config/crm.php:19`, `g2gv0/components/domain/crm/send-campaign-dialog.tsx:124-127`.
- SMS cannot be sent from the Outreach tab (shown but off); there is no WhatsApp integration; do not name any messaging company. Evidence: `g2gv0/components/domain/signals/outreach/write-message-dialog.tsx:41`.
- Writing and submitting outreach drafts needs the GTM outreach add right, which is administrator-only while `GTM_USE_MENU_RIGHTS` is false. Evidence: `hp_erp/routes/api.php:3741`, `hp_erp/app/Support/ModuleGate.php:47`.

## E. AI claims that must stay narrow

| Do not claim | What is true | Evidence |
|---|---|---|
| "AI output is held for approval" for signal cards | The card text is saved at once with status Needs decision; the quote check is code, not AI | `hp_erp/app/Domain/Signals/Opportunities/OpportunityResearcher.php:72`, `g2gv0/lib/signals/signal-display.ts:76` |
| "The agent only suggests" | By default `add_note` and `add_task` apply at once, marked Agent; only joining two organisation records waits for a person; an administrator can change every level or stop the agent | `hp_erp/config/agent_actions.php:25-29` |
| More than three agent actions, an agent builder, triggers, budgets, "Settings > Agents" | Three fixed actions; agents start from a button; the builder slice is not started | `hp_erp/config/agent_actions.php:25-29`, `hp_erp/Docs/agentic-crm/FEATURE-LEDGER.md:19`, `hp_erp/Docs/agentic-crm/OPS-SCHEDULER.md:13` |
| Ask can act | Ask is read only (five fixed lookups, answers cite the rows shown); the chat button appears on CRM pages only (not on Signals or GTM pages) | `hp_erp/app/Domain/Ask/AskService.php:22`, `g2gv0/components/shell/gtg-app-shell.tsx:1309` |
| AI deal score changes the deal | It is stored as an estimate; the total is computed by rules; no deal field changes | `hp_erp/app/Domain/Gtm/DealAnalyzer.php:13` |
| Customer Success agent saves anything | Advice only; shown at once with an AI estimate tag | `hp_erp/app/Domain/Gtm/Agents/CustomerSuccessAgent.php:19` |
| Signal "grades" ready / verify / lead / reject | Stored on each signal but no screen shows them; the card shows hot / warm / watch, buying intent, evidence class and fit | `hp_erp/app/Domain/Signals/Market/SignalGrade.php:6`, `g2gv0/components/domain/signals/scholar-signals-view.tsx:527-540` |
| AI signal sources (scheduled AI tasks delivering signals) | Backend routes exist; no screen in the front end | `hp_erp/routes/api.php:3669,3783` |
| Lead reply classifier, suggested replies, meeting proposals | Exist as workflow steps fed by a signed inbound mail hook; the mail wiring was not checked | `hp_erp/app/Domain/Crm/Leads/LeadReplyAi.php:9`, `hp_erp/config/crm.php:26` |
| Which AI or search company is used | Never named; say "AI" or "an AI service" | brief |

## F. Numbers and tiles that must not appear

- Command Center "Average ICP fit" (AI estimate): no screen or route writes that score any more (only console imports); dev has 2 of 7 accounts scored. Evidence: `g2gv0/components/domain/gtm/command-center-view.tsx:129-134`; SELECT on dev `gtm_accounts`.
- Match scores ("N% fit") on signal cards, lead score points, health weights, fit weights, thresholds: all provisional or per-organisation rules. No figures in the sheets. Evidence: `hp_erp/config/intelligence.php:14`, `hp_erp/app/Domain/Gtm/Customers/CustomerHealth.php:22`.
- The Customer Success band is called **At risk** on screen; the checker bans that word, so sheets say "needs attention". Evidence: `g2gv0/components/domain/gtm/customers-view.tsx:74`.
- The Opportunity coach tab and its default label say **MEDDPICC**; the playbooks are BANT and MEDDICC, and with no choice the first methodology (BANT) is used. Sheets say "BANT and MEDDICC". Evidence: `g2gv0/components/domain/crm/opportunity-ai-coach-tab.tsx:198`, `hp_erp/app/Http/Controllers/Api/Gtm/DealController.php:518-531`.
- The Run health and cost dialog shows money; no money in sheets.

## G. Customer Success reads a flag a CRM win does not always set

The list holds only GTM accounts with stage `customer`. A won CRM opportunity sets it only when the GTM account is created at that moment; an existing account stays `target`. The 27 Nov log lists this as the owner's decision. Dev: 7 accounts, all `target`, 0 renewals, so the screen is empty on dev. Evidence: `hp_erp/app/Domain/Crm/Sales/OpportunityGtmSyncBridge.php:111`, `hp_erp/Docs/agentic-crm/00-PROGRESS.md:33`; SELECT on dev. Do not write "won deals appear as customers".

## H. Rights and who sees what (defaults while the two flags are false)

- Signals screens (Market Signals, Ingestion Engine, Outreach tab): view and decide = administrator, HR, manager; generate, add, ingest = administrator, HR. `SIGNALS_USE_MENU_RIGHTS` defaults false. Evidence: `hp_erp/app/Support/ModuleGate.php:61-66`, `hp_erp/config/signals.php:22`.
- GTM screens (Command Center, Playbooks, Customer Success, pre-built Reports): view = administrator, executive; any change = administrator. `GTM_USE_MENU_RIGHTS` defaults false. Evidence: `hp_erp/app/Support/ModuleGate.php:45-48`, `hp_erp/config/gtm.php:16`.
- Pre-built report export is administrator-only and audited. Evidence: `hp_erp/app/Http/Controllers/Api/Gtm/ReportController.php:61-71`.
- The Workflows page (Platform Services bar): an administrator writes, an executive reads; granting it to Sales and Marketing profiles is still an open item in the 26 Nov log. It is not a sidebar row of this module. Evidence: `g2gv0/app/platform-services/workflow/_components/automations/automations-tab.tsx:46`, `hp_erp/Docs/agentic-crm/00-PROGRESS.md:43`.
- The sheet says "Role-based access" and nothing about who gets what by default.

## I. Not built, not ready, or not proven

| Item | Evidence |
|---|---|
| Real sales deck upload to a Sales Kit (dev kit has 0 items); the live host body limit; upload progress bar; thumbnails for presentations, PDFs and videos; "feature this" control | `hp_erp/Docs/agentic-crm/00-PROGRESS.md:27`; SELECT on dev `g2g_product_kit_items` |
| "Zero security breach" for a never-expiring share link: not a promise anyone can make (dev probe: 47 attacks, nothing leaked; production checks still open) | `hp_erp/Docs/agentic-crm/00-PROGRESS.md:21` |
| Convert to opportunity on live (needs a database change that the 26 Nov log says live still lacked) | `hp_erp/Docs/agentic-crm/00-PROGRESS.md:49` |
| Contacts for outreach: found only by a web search that needs a search driver and a queue worker; dev reads "Needs details" for almost every company | `hp_erp/Docs/agentic-crm/00-PROGRESS.md:33` |
| Social channel connectors: need provider app credentials and provider-side approval; not tested here (web pages need no sign-in) | `hp_erp/Docs/product-driven-signals.md:73` |
| Saved views and CSV export for the new Outreach lists | `hp_erp/Docs/agentic-crm/00-PROGRESS.md:33` |
| PDF layout and tax or statutory wording for quotes and invoices; GST formats; payment gateway (payments are recorded by hand) | not opened; `hp_erp/routes/api.php:4288,4330` |
| Pages reachable by link but not in the menu: GTM Campaigns and segments (`/gtm/campaigns`), GTM Agents hub (`/gtm/agents`), GTM Deals page (`/gtm/deals`), Monitoring (`/gtm/monitoring`), the public web-to-lead form (settings live in Field settings) | `g2gv0/hooks/content-map-crm.ts:65,103,118`, `g2gv0/app/gtm/deals/page.tsx` |
| Insight strips on Market Signals, Opportunities and Invoices: detectors exist for them, but the strip is mounted only on the Command Center and Customer Success (and the GTM Deals page) | `g2gv0/components/domain/gtm/command-center-view.tsx:68`, `g2gv0/components/domain/gtm/customers-view.tsx:54` |

## J. Dev data is seeded

82 of 99 leads on dev tenant 6 have the source "Conference"; 18 of 20 opportunities have no linked GTM deal; organizations 23, orders 8, invoices 8, campaigns 3, workflows 15 draft / 7 active / 1 archived, runs 31, playbooks 17 (all platform). They show the screens work; they are never proof of customers or results. Evidence: SELECT-only queries on dev tenant 6.

## K. The G2G product on dev tenant 6 (report only; NOT an item of this family)

Product id 3 "G2G" (origin built-in, status active) has ten active sub-products, and the Product Portfolio lists all ten:

| Id | Key | Name | Readiness text stored on it | Ideal customer profile |
|---|---|---|---|---|
| 31 | G2G-01 | Competency Framework Studio | Built – no production client | none saved |
| 32 | G2G-02 | KASBA Capability Library | Built – no production client | none saved |
| 33 | G2G-03 | Capability Gap Assessment | Built – no production client | none saved |
| 34 | G2G-04 | Competency-linked Learning | In development | none saved |
| 35 | G2G-05 | Talent Management | Built – no production client | none saved |
| 36 | G2G-06 | HRIT / HRMS Core | Built – no production client | none saved |
| 37 | G2G-07 | Task Execution with ESO | In development | none saved |
| 38 | G2G-08 | Workforce AI Assistant & Agents | In development | none saved |
| 39 | G2G-09 | Hospital Capability Pack (ICU Staff Nurse) | Pilot planned | none saved |
| 40 | G2G-10 | G2G Education Pack | Proposal / concept | none saved |

Source: SELECT on dev `g2g_product_master` (ids 31-40, parent 3) and `g2g_product_offers` (G2G-01..10, `readiness_status`, `icp_config` empty). Tenant 1 holds a second copy (ids 6-15 under product 89); tenant 6 is the one asked about. The ten names match `hp_erp/config/portfolio_seed_data.json`.
What the Portfolio screen labels say (read in source): list columns Name, SKU, Price, Category, In stock, Sold in CRM, Readiness, Signals, ICP (the SKU, Price, Category, In stock and Sold in CRM columns only for a person with the Sell right); filters Product, Type, Sold in CRM, Readiness, Status, Page size; the Readiness column prints the stored text above; the ICP column prints In use, Draft, Archived, Built in or None yet; the product header offers "Add a sub-product to G2G"; the Product page tabs are Overview, Sub-products, Signals & ICP, Sales Kit (only with the Sales Kit view right), History. Evidence: `g2gv0/components/domain/portfolio/portfolio-list-table.tsx:169-177`, `g2gv0/components/domain/portfolio/portfolio-list-toolbar.tsx:43-50`, `g2gv0/lib/portfolio-list/model.ts:102-108`, `g2gv0/lib/portfolio/page-model.ts:19`.
Do not describe any of the ten as ready or sold: five say the work is unfinished, a pilot is still to come or it is only a concept; the other five say built with no production client.

## L. Contradictions with the older draft

- `g2g.internal.json` marks Signals, CRM and Product Master as INTERNAL ONLY, "do not use in brochures, decks or campaign cards until moved to customer development stage". The owner has now asked for this family in the deck: his decision, not mine.
- It lists price books and tickets under CRM and calls several parts PARTIAL; price books are removed, Support (tickets) is not part of this family, and the sheets describe only what works.
- It says nothing about Command Center, Playbooks, Workflows, the Sales Kit, the Outreach tab, the Run Log section or the agents: all taken from today's code.
