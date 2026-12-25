/**
 * The staff side of customer implementation and the Customer Portal (CONTRACT section 4): bought products and their steps, updates to the customer, the
 * steps and projects of a product, the customer of a task, and who of a company may sign in to the portal. One explicit function per endpoint, the same
 * style as services/crm/index.ts.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import type {
  CustomerAnswer,
  CustomerProductChanges,
  CustomerProductDetail,
  CustomerProductList,
  CustomerProductQuery,
  CustomerUpdate,
  CustomerView,
  ImplementationSteps,
  ImplementationStepTemplate,
  ItemChanges,
  ItemCreatePayload,
  PortalAccessOverview,
  PortalAccount,
  PortalInvite,
  PortalInviteResult,
  ProductProject,
  ProjectProducts,
  StartImplementationPayload,
  TaskCustomer,
  UnlistedTask,
  UpdateChanges,
  UpdatePayload,
} from '@/types/customer-products'

function baseParams(context: LaravelContext): Record<string, string> {
  return { token: context.token, sub_institute_id: context.subInstituteId }
}

type Detail = CustomerAnswer<CustomerProductDetail>

export const customerProductsService = {
  list: (context: LaravelContext, query: CustomerProductQuery = {}) =>
    apiClient.get<CustomerAnswer<CustomerProductList>>('/crm/customer-products', {
      ...baseParams(context),
      ...(query.organizationId ? { organizationId: query.organizationId } : {}),
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search ? { search: query.search } : {}),
      ...(query.page ? { page: String(query.page) } : {}),
      ...(query.perPage ? { per_page: String(query.perPage) } : {}),
    }),

  get: (context: LaravelContext, id: string) => apiClient.get<Detail>(`/crm/customer-products/${id}`, baseParams(context)),

  create: (context: LaravelContext, payload: { organizationId: string; productId: string; purchasedOn?: string; ownerId?: string }) =>
    apiClient.post<Detail>('/crm/customer-products', { ...payload, ...baseParams(context) }),

  update: (context: LaravelContext, id: string, changes: CustomerProductChanges) =>
    apiClient.patch<Detail>(`/crm/customer-products/${id}`, { ...changes, ...baseParams(context) }),

  remove: (context: LaravelContext, id: string) =>
    apiClient.delete<CustomerAnswer<unknown>>(`/crm/customer-products/${id}`, baseParams(context)),

  start: (context: LaravelContext, id: string, payload: StartImplementationPayload) =>
    apiClient.post<Detail>(`/crm/customer-products/${id}/start`, { ...payload, ...baseParams(context) }),

  addItem: (context: LaravelContext, id: string, payload: ItemCreatePayload) =>
    apiClient.post<Detail>(`/crm/customer-products/${id}/items`, { ...payload, ...baseParams(context) }),

  updateItem: (context: LaravelContext, itemId: string, changes: ItemChanges) =>
    apiClient.patch<Detail>(`/crm/implementation-items/${itemId}`, { ...changes, ...baseParams(context) }),

  removeItem: (context: LaravelContext, itemId: string) =>
    apiClient.delete<Detail>(`/crm/implementation-items/${itemId}`, baseParams(context)),

  unlistedTasks: (context: LaravelContext, id: string) =>
    apiClient.get<CustomerAnswer<UnlistedTask[]>>(`/crm/customer-products/${id}/unlisted-tasks`, baseParams(context)),

  customerView: (context: LaravelContext, id: string) =>
    apiClient.get<CustomerAnswer<CustomerView>>(`/crm/customer-products/${id}/customer-view`, baseParams(context)),

  updates: (context: LaravelContext, organizationId: string) =>
    apiClient.get<CustomerAnswer<CustomerUpdate[]>>(`/crm/organizations/${organizationId}/customer-updates`, baseParams(context)),

  createUpdate: (context: LaravelContext, organizationId: string, payload: UpdatePayload) =>
    apiClient.post<CustomerAnswer<CustomerUpdate>>(`/crm/organizations/${organizationId}/customer-updates`, { ...payload, ...baseParams(context) }),

  updateUpdate: (context: LaravelContext, id: string, changes: UpdateChanges) =>
    apiClient.patch<CustomerAnswer<CustomerUpdate>>(`/crm/customer-updates/${id}`, { ...changes, ...baseParams(context) }),

  removeUpdate: (context: LaravelContext, id: string) =>
    apiClient.delete<CustomerAnswer<CustomerUpdate>>(`/crm/customer-updates/${id}`, baseParams(context)),

  steps: (context: LaravelContext, productId: string) =>
    apiClient.get<CustomerAnswer<ImplementationSteps>>(`/crm/products/${productId}/implementation-steps`, baseParams(context)),

  saveSteps: (context: LaravelContext, productId: string, steps: ImplementationStepTemplate[]) =>
    apiClient.put<CustomerAnswer<ImplementationSteps>>(`/crm/products/${productId}/implementation-steps`, { steps, ...baseParams(context) }),

  productProjects: (context: LaravelContext, productId: string) =>
    apiClient.get<CustomerAnswer<ProductProject[]>>('/crm/product-projects', { ...baseParams(context), productId }),

  projectProducts: (context: LaravelContext, projectId: string) =>
    apiClient.get<CustomerAnswer<ProjectProducts>>('/crm/product-projects', { ...baseParams(context), projectId }),

  linkProject: (context: LaravelContext, productId: string, projectId: string) =>
    apiClient.post<CustomerAnswer<unknown>>('/crm/product-projects', { productId, projectId, ...baseParams(context) }),

  unlinkProject: (context: LaravelContext, linkId: string) =>
    apiClient.delete<CustomerAnswer<unknown>>(`/crm/product-projects/${linkId}`, baseParams(context)),

  taskCustomer: (context: LaravelContext, taskId: string) =>
    apiClient.get<CustomerAnswer<TaskCustomer>>('/crm/task-customer', { ...baseParams(context), taskId }),

  setTaskCustomer: (context: LaravelContext, taskId: string, organizationId: string | null) =>
    apiClient.put<CustomerAnswer<TaskCustomer>>('/crm/task-customer', { taskId, organizationId, ...baseParams(context) }),
}

export const portalAccessService = {
  overview: (context: LaravelContext, organizationId: string) =>
    apiClient.get<CustomerAnswer<PortalAccessOverview>>(`/crm/organizations/${organizationId}/portal-access`, baseParams(context)),

  invite: (context: LaravelContext, contactId: string, send: 'link' | 'email') =>
    apiClient.post<CustomerAnswer<PortalInvite>>(`/crm/contacts/${contactId}/portal-invite`, { send, ...baseParams(context) }),

  inviteAll: (context: LaravelContext, organizationId: string, send: 'link' | 'email') =>
    apiClient.post<CustomerAnswer<{ results: PortalInviteResult[] }>>(`/crm/organizations/${organizationId}/portal-invite-all`, { send, ...baseParams(context) }),

  permissions: (context: LaravelContext, contactId: string, changes: { permBilling?: boolean; permTickets?: boolean }) =>
    apiClient.patch<CustomerAnswer<PortalAccount>>(`/crm/contacts/${contactId}/portal-access`, { ...changes, ...baseParams(context) }),

  revoke: (context: LaravelContext, contactId: string) =>
    apiClient.delete<CustomerAnswer<unknown>>(`/crm/contacts/${contactId}/portal-access`, baseParams(context)),
}
