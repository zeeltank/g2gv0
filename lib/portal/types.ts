/**
 * The portal API's answers, as written in hp_erp's docs/customer-portal/CONTRACT.md sections 5 and 6 and as
 * app/Domain/CustomerPortal there builds them.
 *
 * Numbers can arrive as strings (PHP decimals) and yes/no values as 0/1, so read amounts with Number()
 * and flags with `flag()` from ./format rather than trusting the JSON type.
 */

export type Id = string | number
export type Flag = boolean | number

export type ProductStatus = 'not_started' | 'in_progress' | 'on_hold' | 'live' | 'cancelled'
export type StepState = 'upcoming' | 'in_progress' | 'on_hold' | 'done'
export type TicketStatus = 'Open' | 'Wait For Response' | 'Closed'
export type TicketPriority = 'Normal' | 'High' | 'Urgent'

export interface Me {
  contact: { name: string; email: string | null; mobile: string | null }
  organization: { id: Id; name: string | null }
  supplier: { name: string }
  permissions: { billing: Flag; tickets: Flag }
}

export interface Progress {
  done: number
  total: number
  percent: number
}

export interface PortalUpdate {
  id: Id
  kind: 'update' | 'date_change'
  title: string
  body: string | null
  date: string | null
  productName: string | null
}

export interface ProductSummary {
  id: Id
  /** null when the catalogue entry behind it is gone: show it with productTitle() from ./product. */
  productName: string | null
  status: ProductStatus
  statusLabel: string
  purchasedOn: string | null
  startDate: string | null
  promisedDate: string | null
  targetDate: string | null
  wentLiveOn: string | null
  /** Sent only while the expected date is later than the promised one. */
  delayReason: string | null
  progress: Progress
  nextStep: { title: string; dueDate: string | null } | null
  /** How many visible steps wait for the customer. 0 = none. */
  waitingOnYou: number
  latestUpdate: { title: string; date: string | null } | null
}

export interface ProductStep {
  id: Id
  title: string
  note: string | null
  state: StepState
  /** The planned start, when the step has a window and not only a date. */
  startDate?: string | null
  dueDate: string | null
  doneOn: string | null
  needsYou: Flag
}

export interface ProductDetail extends ProductSummary {
  steps: ProductStep[]
  updates: PortalUpdate[]
}

export interface DashboardAction {
  type: 'step' | 'ticket' | 'invoice'
  title: string
  detail: string | null
  productId?: Id | null
  ticketId?: Id | null
  invoiceId?: Id | null
  dueDate?: string | null
}

export interface MoneyTotal {
  currency: string | null
  amount: number
}

export interface Dashboard {
  products: ProductSummary[]
  actions: DashboardAction[]
  openTickets: number
  unpaid: { count: number; totals: MoneyTotal[] } | null
  updates: PortalUpdate[]
}

export interface TicketSummary {
  id: Id
  number: Id
  subject: string
  status: TicketStatus
  statusLabel: string
  priority: TicketPriority
  productName: string | null
  createdAt: string | null
  updatedAt: string | null
  lastReplyAt: string | null
  needsYou: Flag
}

export interface PortalFile {
  id: Id
  name: string
  size: number
}

export interface TicketMessage {
  id: Id
  from: 'you' | 'colleague' | 'support'
  authorName: string | null
  body: string
  createdAt: string | null
  files: PortalFile[]
}

export interface TicketDetail extends TicketSummary {
  description: string | null
  files: PortalFile[]
  messages: TicketMessage[]
}

export interface LineItem {
  description: string
  quantity: number
  unitPrice: number
  discountPercent: number | null
  taxName: string | null
  taxPercent: number | null
  total: number
}

export interface DocumentLines {
  items: LineItem[]
  subtotal: number
  discountAmount: number
  taxTotal: number
  shipping: number
  adjustment: number
  terms: string | null
}

export interface Quote {
  id: Id
  number: string
  subject: string | null
  stage: string
  date: string | null
  validTill: string | null
  currency: string | null
  total: number
}

export type QuoteDetail = Quote & DocumentLines

export interface Invoice {
  id: Id
  number: string
  subject: string | null
  stage: string
  date: string | null
  dueDate: string | null
  currency: string | null
  total: number
  amountPaid: number
  balanceDue: number
  paymentStatus: 'Unpaid' | 'Partially Paid' | 'Paid'
  overdue: Flag
}

export type InvoiceDetail = Invoice & DocumentLines

export interface Faq {
  id: Id
  question: string
  answer: string
  category: string | null
  productName: string | null
}

export interface Activation {
  valid: Flag
  kind: 'invite' | 'reset' | string
  firstName: string | null
  supplierName: string | null
  loginHint: string | null
}

export interface LoginChoice {
  key: string
  supplierName: string
  organizationName: string
}

/** What sign-in, account choice and activation answer. The proxy removes the token before it gets here. */
export interface SignInAnswer {
  me?: Me
  expiresAt?: string
  chooseToken?: string
  choices?: LoginChoice[]
}
