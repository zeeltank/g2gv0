/**
 * The customer implementation and Customer Portal shapes the staff screens read (CONTRACT sections 4 and 7). Ids are strings; a date is YYYY-MM-DD; a stamp
 * the database made (`createdAt`, `publishedAt`) is `YYYY-MM-DD HH:mm:ss`, and the portal account's own stamps are ISO with an offset.
 */

export type CustomerProductStatus = 'not_started' | 'in_progress' | 'on_hold' | 'live' | 'cancelled'
export type ImplementationItemKind = 'step' | 'task' | 'action'
export type ImplementationItemState = 'upcoming' | 'in_progress' | 'on_hold' | 'done'
export type PortalAccountStatus = 'invited' | 'active' | 'suspended' | 'revoked'

export interface CustomerPagination {
  current_page: number
  last_page: number
  per_page: number
  total: number
}

export interface CustomerAnswer<T> {
  status: number
  message: string
  data: T
}

export interface ProgressCount {
  done: number
  total: number
  percent: number
}

/** A product one organisation bought, with how far setting it up has got. */
export interface CustomerProduct {
  id: string
  organizationId: string
  organizationName: string | null
  /** The master product id (Product Management), not the catalogue id. */
  productId: string
  productName: string | null
  status: CustomerProductStatus
  statusLabel: string
  ownerId: string | null
  ownerName: string | null
  purchasedOn: string | null
  startDate: string | null
  promisedDate: string | null
  targetDate: string | null
  delayReason: string | null
  wentLiveOn: string | null
  projectId: string | null
  projectName: string | null
  projectCode: string | null
  opportunityId: string | null
  opportunityName: string | null
  /** The steps the customer sees. */
  progress: ProgressCount
  /** The tasks of the linked project. */
  work: ProgressCount
  openTickets: number
  /** How many visible steps wait for the customer. */
  waitingOnCustomer: number
  overdue: boolean
  portalVisible: boolean
  notes: string | null
  createdAt: string | null
}

export interface ImplementationItem {
  id: string
  kind: ImplementationItemKind
  title: string
  customerLabel: string | null
  customerNote: string | null
  customerVisible: boolean
  needsCustomer: boolean
  state: ImplementationItemState
  /** `task`: the state follows the linked task and cannot be set here. */
  stateSource: 'task' | 'manual'
  taskId: string | null
  taskTitle: string | null
  assigneeName: string | null
  dueDate: string | null
  doneOn: string | null
  sortOrder: number
}

/** A note to the organisation (`customerProductId` null) or about one of its products. `publishedAt` null = a draft the customer does not see. */
export interface CustomerUpdate {
  id: string
  organizationId: string
  customerProductId: string | null
  kind: 'update' | 'date_change'
  title: string
  body: string
  publishedAt: string | null
  authorName: string | null
}

export interface CustomerProductDetail extends CustomerProduct {
  items: ImplementationItem[]
  updates: CustomerUpdate[]
}

export interface CustomerProductList {
  items: CustomerProduct[]
  pagination: CustomerPagination
}

export interface CustomerProductQuery {
  organizationId?: string
  productId?: string
  status?: CustomerProductStatus | ''
  search?: string
  page?: number
  perPage?: number
}

export interface CustomerProductChanges {
  status?: CustomerProductStatus
  ownerId?: string | null
  targetDate?: string | null
  delayReason?: string | null
  notes?: string | null
  portalVisible?: boolean
}

export interface ImplementationStepTemplate {
  title: string
  customerLabel: string | null
  customerVisible: boolean
  needsCustomer: boolean
  offsetDays: number | null
}

export interface ImplementationSteps {
  /** True: the product has no steps of its own, these are the standard ones. */
  isDefault: boolean
  steps: ImplementationStepTemplate[]
}

export interface StartImplementationPayload {
  startDate: string
  durationDays?: number
  ownerId: string
  steps?: ImplementationStepTemplate[]
  syear?: string
}

export interface ItemCreatePayload {
  title: string
  customerLabel?: string | null
  customerNote?: string | null
  customerVisible?: boolean
  needsCustomer?: boolean
  dueDate?: string | null
  taskId?: string
  createTask?: { assigneeId: string; dueDate: string }
}

export interface ItemChanges {
  title?: string
  customerLabel?: string | null
  customerNote?: string | null
  customerVisible?: boolean
  needsCustomer?: boolean
  state?: ImplementationItemState
  dueDate?: string | null
}

export interface UnlistedTask {
  id: string
  title: string
  assigneeName: string | null
  dueDate: string | null
  state: ImplementationItemState
}

/** What the customer is shown for one product (the "View as customer" answer). */
export interface CustomerViewStep {
  id: string
  title: string
  note: string | null
  state: ImplementationItemState
  startDate: string | null
  dueDate: string | null
  doneOn: string | null
  needsYou: boolean
}

export interface CustomerViewUpdate {
  id: string
  kind: 'update' | 'date_change'
  title: string
  body: string
  date: string | null
  productName: string | null
}

export interface CustomerView {
  id: string
  productName: string | null
  status: CustomerProductStatus
  statusLabel: string
  purchasedOn: string | null
  startDate: string | null
  promisedDate: string | null
  targetDate: string | null
  wentLiveOn: string | null
  delayReason: string | null
  progress: ProgressCount
  nextStep: { title: string; dueDate: string | null } | null
  waitingOnYou: number
  latestUpdate: { title: string; date: string | null } | null
  steps: CustomerViewStep[]
  updates: CustomerViewUpdate[]
}

export interface UpdatePayload {
  title: string
  body: string
  publish: boolean
  customerProductId?: string
}

export interface UpdateChanges {
  title?: string
  body?: string
  publish?: boolean
}

/** A delivery project linked to a product. `id` is the id of the link. */
export interface ProductProject {
  id: string
  projectId: string
  projectName: string
  projectCode: string | null
  status: string | null
  progress: number
  startDate: string | null
  dueDate: string | null
}

export interface ProjectProducts {
  products: { id: string; productId: string; productName: string | null }[]
  /** The customer implementation this project delivers, if it is one. */
  implementation: {
    customerProductId: string
    productName: string | null
    organizationId: string
    organizationName: string | null
  } | null
}

// ── portal access ────────────────────────────────────────────────────────────

export interface PortalAccount {
  status: PortalAccountStatus
  reason: string | null
  invitedAt: string | null
  activatedAt: string | null
  lastLoginAt: string | null
  permBilling: boolean
  permTickets: boolean
}

export interface PortalContact {
  contactId: string
  name: string
  email: string | null
  mobile: string | null
  isPrimary: boolean
  canInvite: boolean
  blockedReason: string | null
  account: PortalAccount | null
}

export interface PortalAccessOverview {
  emailAllowed: boolean
  portalUrlConfigured: boolean
  contacts: PortalContact[]
}

export interface PortalInvite {
  activationPath: string
  activationUrl: string | null
  emailed: boolean
  expiresAt: string | null
  kind: 'invite' | 'reset'
}

export interface PortalInviteResult {
  contactId: string
  name: string
  ok: boolean
  reason: string | null
  activationPath: string | null
  activationUrl: string | null
  emailed: boolean
}

// ── the customer of a task ───────────────────────────────────────────────────

export type TaskCustomerSource = 'implementation' | 'project' | 'ticket' | 'calendar' | 'manual'

export interface TaskCustomer {
  organizationId: string | null
  organizationName: string | null
  source: TaskCustomerSource | null
  /** False: the customer comes from the task's plan, project, ticket or event and is changed there. */
  editable: boolean
}
