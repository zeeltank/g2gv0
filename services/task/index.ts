/**
 * Task Service
 * API calls for task management
 */

import { apiClient, webClient, buildApiUrl } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { linkIds } from '@/lib/task/project-link'
import type { SupportClaim, SupportQueue } from '@/lib/task/support-queue'
import type { TaskTemplatesData } from '@/lib/task/task-template'
import type { TimeEntriesData } from '@/lib/task/time-tracking'
import { ganttFeedQuery } from '@/lib/gantt/feed-query'
import type {
  GanttFeedParams,
  GanttFeedResponse,
  ScheduleBatchBody,
  ScheduleBatchResponse,
  ScheduleExpected,
  ScheduleVia,
} from '@/types/gantt'
import type {
  ApprovalOutcome,
  BacklogPayload,
  BacklogResponse,
  CalendarEntriesResponse,
  CalendarEvent,
  CalendarEventPayload,
  LinkedCalendarEventsResponse,
  AttendeesResponse,
  CalendarFeedsResponse,
  CalendarSharesResponse,
  IcsImportResult,
  DueRemindersResponse,
  ExtensionBulkResponse,
  ExtensionQueueParams,
  ExtensionQueueResponse,
  MyTask,
  ReminderResponse,
  ReminderSetting,
  RecurrenceResponse,
  RecurrenceSavedResponse,
  RecurrenceScope,
  MyTaskDetailResponse,
  MyTasksQuery,
  MyTasksResponse,
  ProjectOptions,
  ProjectPayload,
  ProjectRecord,
  ProjectStatus,
  TaskActivityItem,
  TaskPagination,
  TaskStatus,
  TaskSubtask,
  WorkspaceQuick,
  WorkspaceResponse,
  WorkspaceScope,
  WorkspaceSort,
  WorkspaceTask,
  DeadlineExtension,
  TaskAuditLog,
  PermissionAbility,
  IntegrationStatus,
  TaskStatusOption,
  TaskPriorityOption,
  ProductivityRow,
  DelayReport,
  DependenciesResponse,
  DependencyType, MilestonesResponse,
  LinkableTask,
  WorkstreamDetail,
  WorkstreamKind,
  WorkstreamLinkType,
  WorkstreamListResponse,
  WorkstreamOptions,
} from '@/types/task-management'

/**
 * The five per-record child types, as they appear in the URL.
 *
 * A union rather than a free string so a typo becomes a compile error instead of
 * a 404 at runtime — these all share one create/update/delete shape, which is
 * only safe if the segment cannot be mistyped.
 */
export type WorkstreamRecordKind = 'deliverables' | 'checkpoints' | 'kpis' | 'risks' | 'dependencies'

/**
 * What a workstream write sends.
 *
 * `kind` and `status` are REQUIRED, not optional. The server used to default
 * `kind` on update, which silently rewrote a GOVERNANCE workstream to DELIVERY
 * whenever a form omitted it; the server no longer does, and this type makes
 * sure a caller cannot reintroduce the same hole from the client side.
 */
/**
 * What a permanent delete of a project answers (`DELETE /task-management/projects/{id}`): the id, how many records of each kind went with the project, and how many of its tasks were kept. The tasks
 * are NOT deleted: they stay as ordinary tasks with no project (My Tasks, the Task Calendar).
 */
export interface ProjectDeleted {
  id: string | number
  deleted: Record<string, number>
  tasks_kept: number
}

export interface WorkstreamPayload {
  name: string
  kind: WorkstreamKind
  status: ProjectStatus
  code?: string | null
  purpose?: string | null
  core_question?: string | null
  owner_id?: string | null
  parent_id?: string | null
  start_date?: string | null
  due_date?: string | null
  sort_order?: number
}

export interface Project {
  id: string
  name: string
  description?: string
  status: 'planning' | 'active' | 'completed' | 'archived'
  startDate?: string
  dueDate?: string
}

export interface Task {
  id: string
  title: string
  description?: string
  projectId: string
  status: 'todo' | 'in_progress' | 'review' | 'done'
  priority: 'low' | 'medium' | 'high' | 'urgent'
  assigneeId?: string
  dueDate?: string
  dependencies: string[]
}

export interface JobRoleTask {
  id: string
  task_title: string
  task_description: string
}

export interface JobRoleTaskResponse {
  status: number
  message: string
  data?: JobRoleTask[]
}

export interface TaskDescriptionResponse {
  status: number
  message: string
  data?: { task_description: string }
}

/**
 * What My Tasks asks for. The same as `MyTasksQuery` except the priority is a name, not one of three words: the organisation's list is Urgent, High, Medium, Low and whatever it
 * adds, and the server says which are legal.
 */
export type MyTasksFilter = Omit<MyTasksQuery, 'priority'> & { priority?: string }

/**
 * The due time the server would give a task of one priority made now (`GET /task-management/sla-default`): the working hours the organisation wrote for that priority, counted by the
 * server's own clock (weekly offs, holidays and half days included). When the priority has no clock, `hours`, `due_date` and `time_end` are all null. Nothing here is worked out on
 * the screen: this is only what the server said.
 */
export interface SlaDefault {
  hours: number | null
  /** `Y-m-d`. */
  due_date: string | null
  /** `HH:MM`. */
  time_end: string | null
  /** Whose rule gave the hours: the organisation, a department, a category, the person, a custom priority's own hours, or the starting rule. */
  source: 'organisation' | 'department' | 'category' | 'employee' | 'custom' | 'default'
}

export interface LegacyTaskCreatePayload {
  title: string
  description: string
  assigneeIds: string[]
  observerId: string
  /** The name of one of the organisation's priorities (Urgent, High, Medium, Low, or a custom one): the server checks it against the set it offers. */
  priority: string
  repeatDays: string
  dueDate: string
  /** When the work is meant to start, and the time-of-day window - all
   *  optional, same as the calendar's own quick-add path. */
  plannedStartDate?: string
  timeStart?: string
  timeEnd?: string
  skillIds: string[]
  skillNames: string[]
  kra: string
  kpa: string
  observationPoint: string
  attachment?: File | null
  departmentId?: string
  /**
   * The `s_user_jobrole_task.id` this task was assigned FROM, when it came from
   * the job-role catalogue rather than being typed by hand.
   *
   * THIS IS WHAT CONNECTS AN ASSIGNED TASK TO ITS WRITTEN PROCEDURE. `eso` is
   * keyed on the same id, so without it the employee's task detail can never
   * find the ESO.
   *
   * The server can also derive it by matching the title text, but that only
   * works when the title is unique across job roles — measured on live, exactly
   * one match resolved 6 of 612 tenant-6 tasks, and titles shared by four roles
   * (a shared catalogue is the norm) resolve to nothing at all. The wizard knows
   * which row the user actually clicked; sending it removes the guess.
   *
   * Omitted for a hand-typed title, which legitimately has no job-role task.
   */
  jobRoleTaskId?: string
  /** Stable per submission attempt; a repeat replays instead of duplicating. */
  idempotencyKey?: string
}

/** The audit filter set, shared so the screen and its CSV cannot drift apart. */
function auditLogParams(
  context: LaravelContext,
  params: { taskId?: string; actorId?: string; departmentId?: string; projectId?: string; event?: string; from?: string; to?: string },
): Record<string, string> {
  return {
    token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    ...(params.taskId ? { task_id: params.taskId } : {}),
    ...(params.actorId ? { actor_id: params.actorId } : {}),
    ...(params.departmentId ? { department_id: params.departmentId } : {}),
    ...(params.projectId ? { project_id: params.projectId } : {}),
    ...(params.event ? { event: params.event } : {}),
    ...(params.from ? { from: params.from } : {}),
    ...(params.to ? { to: params.to } : {}),
  }
}

/** The queue's query string, from the camelCase params the screen holds. Empty values are left out. */
function extensionQueueQuery(context: LaravelContext, p: ExtensionQueueParams): Record<string, string> {
  const query: Record<string, string> = {
    token: context.token, sub_institute_id: String(context.subInstituteId), syear: String(context.syear),
  }
  const set = (key: string, value: string | number | boolean | undefined) => {
    if (value === undefined || value === '' || value === false) return
    query[key] = value === true ? '1' : String(value)
  }
  set('view', p.view); set('status', p.status); set('requester_id', p.requesterId); set('decided_by', p.decidedBy)
  set('department_id', p.departmentId); set('project_id', p.projectId); set('priority', p.priority)
  set('requested_from', p.requestedFrom); set('requested_to', p.requestedTo)
  set('decided_from', p.decidedFrom); set('decided_to', p.decidedTo)
  set('min_days', p.minDays); set('max_days', p.maxDays)
  set('overdue_at_request', p.overdueAtRequest); set('repeat', p.repeat)
  set('q', p.q); set('sort', p.sort); set('page', p.page); set('per_page', p.perPage); set('include_filters', p.includeFilters)
  return query
}

export const taskService = {
  // Projects
  getProjects: () => apiClient.get<Project[]>('/projects'),
  getProject: (id: string) => apiClient.get<Project>(`/projects/${id}`),
  createProject: (data: Partial<Project>) => apiClient.post<Project>('/projects', data),
  updateProject: (id: string, data: Partial<Project>) => 
    apiClient.patch<Project>(`/projects/${id}`, data),
  deleteProject: (id: string) => apiClient.delete<void>(`/projects/${id}`),

  // Tasks
  getTasks: (projectId?: string) => 
    apiClient.get<Task[]>('/tasks', projectId ? { projectId } : undefined),
  getTask: (id: string) => apiClient.get<Task>(`/tasks/${id}`),
  createTask: (data: Partial<Task>) => apiClient.post<Task>('/tasks', data),
  updateTask: (id: string, data: Partial<Task>) => 
    apiClient.patch<Task>(`/tasks/${id}`, data),
  deleteTask: (id: string) => apiClient.delete<void>(`/tasks/${id}`),
  assignTask: (taskId: string, userId: string) => 
    apiClient.post<Task>(`/tasks/${taskId}/assign`, { userId }),

  // Task Management > My Tasks (Laravel's additive, token-scoped API)
  getMyTasks: (context: LaravelContext, query: MyTasksFilter = {}) =>
    apiClient.get<MyTasksResponse>('/task-management/my-tasks', {
      token: context.token,
      sub_institute_id: context.subInstituteId,
      syear: context.syear,
      ...(query.group ? { group: query.group } : {}),
      ...(query.search ? { search: query.search } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      // Only work finished on or after this day: what the "Finished this month" card counts (CONTRACT C10.8).
      ...(query.completedSince ? { completed_since: query.completedSince } : {}),
      page: String(query.page ?? 1),
      per_page: String(query.perPage ?? 20),
    }),
  /**
   * The employee's own "jot this down" create path - title + an optional
   * date, nothing else, always self-assigned. Deliberately not
   * `createLegacyTask`'s shape (department/job-role/skills/KRA/KPA/observer)
   * - that form is an assigner assigning work to someone else.
   */
  quickAddMyTask: (context: LaravelContext, title: string, dueDate?: string, extra?: {
    description?: string; time_start?: string; time_end?: string; status?: string; priority?: string; remarks?: string
    /**
     * The project the task belongs to, written WITH the task in one transaction (see `quickAddProjectFields`). A refusal (403 / 422)
     * creates nothing, so the caller keeps the form and shows the server's sentence; there is no second request to lose.
     */
    project_id?: number; workstream_id?: number | null
  }) =>
    apiClient.post<{ status: 1; message: string; data: { id: string; project_id?: number | null; workstream_id?: number | null } }>('/task-management/my-tasks/quick', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
      title, ...(dueDate ? { due_date: dueDate } : {}), ...extra,
    }),
  /**
   * Put the caller's OWN task in a project, or (project null) take it out. This is what an Employee can do: `POST /projects/{id}/tasks` needs the
   * project-management role and answers 403 to a project's own manager, which is why the Calendar's second request used to fail. Refusals come
   * back as 403 / 404 / 422 `{status: 0, message}` and surface as an ApiError carrying that message; the caller shows it, never a success.
   * `linkIds` throws on an id that is not a number instead of sending it as null, which would unlink.
   */
  linkMyTaskToProject: (context: LaravelContext, taskId: string, projectId: string | number | null, workstreamId?: string | number | null) =>
    apiClient.put<{ status: 1; message: string; data: { task_id: number; project_id: number | null; workstream_id: number | null } }>(
      `/task-management/my-tasks/${taskId}/project`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, ...linkIds(projectId, workstreamId) },
    ),
  /**
   * Unassigned, not-closed support tickets of this organisation, newest first. `enabled: false` (switch off, or no Support tables) means the
   * panel renders nothing. Any signed-in user who can open My Tasks may read it; it is not Support's own right.
   */
  getSupportQueue: (context: LaravelContext, params: { page?: number; perPage?: number } = {}) =>
    apiClient.get<{ status: 1; message?: string; data: SupportQueue }>('/task-management/support-queue', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
      page: String(params.page ?? 1), per_page: String(params.perPage ?? 5),
    }),
  /**
   * Pick a ticket up. There is no person parameter: the caller is the claimer, so this cannot assign anyone else. The server writes the claim
   * and the linked task in one transaction; 409 means someone got it first (or it is closed), 404 it is gone, 503 the switch is off.
   */
  claimSupportTicket: (context: LaravelContext, ticketId: number | string) =>
    apiClient.post<{ status: 1; message: string; data: SupportClaim }>(`/task-management/support-queue/${ticketId}/claim`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  /* ── Calendar: tasks + events + milestones + checkpoints, merged ──── */

  /** Everything date-bearing in one range. See CalendarEntry's own docblock. */
  getCalendarEntries: (context: LaravelContext, params: { from: string; to: string }) =>
    apiClient.get<CalendarEntriesResponse>('/task-management/calendar', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
      from: params.from, to: params.to,
    }),
  /**
   * One record's own feed (Activities/Calendar gap) — every Event linked to
   * this Lead/Contact/Organization/Opportunity/Ticket (or any future
   * linked_type), without pulling a whole date-range feed. Backs
   * CrmScheduleTab.
   */
  getLinkedCalendarEvents: (context: LaravelContext, linkedType: string, linkedId: string) =>
    apiClient.get<LinkedCalendarEventsResponse>(`/task-management/calendar/events/linked/${linkedType}/${linkedId}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  createCalendarEvent: (context: LaravelContext, payload: CalendarEventPayload) =>
    apiClient.post<{ status: 1; message: string; data: { id: string } }>('/task-management/calendar/events', {
      ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  getCalendarEvent: (context: LaravelContext, id: string) =>
    apiClient.get<{ status: 1; message: string; data: CalendarEvent }>(`/task-management/calendar/events/${id}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  updateCalendarEvent: (context: LaravelContext, id: string, payload: Partial<CalendarEventPayload>) =>
    apiClient.put<{ status: 1; message: string; data: CalendarEvent }>(`/task-management/calendar/events/${id}`, {
      ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  /** Drag-reschedule: only the two timestamps move. */
  rescheduleCalendarEvent: (context: LaravelContext, id: string, startAt: string, endAt: string) =>
    apiClient.patch<{ status: 1; message: string }>(`/task-management/calendar/events/${id}/reschedule`, {
      start_at: startAt, end_at: endAt,
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  /**
   * Privileged-only server-side, even for your own event - see
   * CalendarController's docblock. `scope` defaults to 'all' (the whole
   * event, today's behaviour); pass 'this'/'this_and_future' when the event
   * is part of a recurring series and the caller resolved a scope choice.
   */
  deleteCalendarEvent: (context: LaravelContext, id: string, scope: RecurrenceScope = 'all') =>
    apiClient.delete<{ status: 1; message: string; data: { deleted_count: number } }>(`/task-management/calendar/events/${id}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, scope,
    }),

  /* ── Recurrence (Phase 2): daily/weekly/monthly, eagerly materialized ── */

  getTaskRecurrence: (context: LaravelContext, taskId: string) =>
    apiClient.get<RecurrenceResponse>(`/task-management/workspace/${taskId}/recurrence`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  upsertTaskRecurrence: (context: LaravelContext, taskId: string, rule: { frequency: string; interval?: number; until?: string | null }) =>
    apiClient.put<RecurrenceSavedResponse>(`/task-management/workspace/${taskId}/recurrence`, {
      ...rule, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  /** Always 'all' server-side - there is no partial "stop repeating from here" without a delete. */
  deleteTaskRecurrence: (context: LaravelContext, taskId: string) =>
    apiClient.delete<{ status: 1; message: string; data: { deleted_count: number } }>(`/task-management/workspace/${taskId}/recurrence`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  getEventRecurrence: (context: LaravelContext, eventId: string) =>
    apiClient.get<RecurrenceResponse>(`/task-management/calendar/events/${eventId}/recurrence`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  upsertEventRecurrence: (context: LaravelContext, eventId: string, rule: { frequency: string; interval?: number; until?: string | null }) =>
    apiClient.put<RecurrenceSavedResponse>(`/task-management/calendar/events/${eventId}/recurrence`, {
      ...rule, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  deleteEventRecurrence: (context: LaravelContext, eventId: string) =>
    apiClient.delete<{ status: 1; message: string; data: { deleted_count: number } }>(`/task-management/calendar/events/${eventId}/recurrence`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  /* ── Reminders (Phase 3) ──────────────────────────────────────────── */

  getTaskReminder: (context: LaravelContext, taskId: string) =>
    apiClient.get<ReminderResponse>(`/task-management/workspace/${taskId}/reminder`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  upsertTaskReminder: (context: LaravelContext, taskId: string, minutesBefore: number) =>
    apiClient.put<{ status: 1; message: string; data: { reminder: ReminderSetting } }>(`/task-management/workspace/${taskId}/reminder`, {
      minutes_before: minutesBefore, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  deleteTaskReminder: (context: LaravelContext, taskId: string) =>
    apiClient.delete<{ status: 1; message: string }>(`/task-management/workspace/${taskId}/reminder`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  getEventReminder: (context: LaravelContext, eventId: string) =>
    apiClient.get<ReminderResponse>(`/task-management/calendar/events/${eventId}/reminder`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  upsertEventReminder: (context: LaravelContext, eventId: string, minutesBefore: number) =>
    apiClient.put<{ status: 1; message: string; data: { reminder: ReminderSetting } }>(`/task-management/calendar/events/${eventId}/reminder`, {
      minutes_before: minutesBefore, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  deleteEventReminder: (context: LaravelContext, eventId: string) =>
    apiClient.delete<{ status: 1; message: string }>(`/task-management/calendar/events/${eventId}/reminder`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  /** The polling surface behind useTaskReminders - everything due right now. */
  getDueReminders: (context: LaravelContext) =>
    apiClient.get<DueRemindersResponse>('/task-management/calendar/reminders/due', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  markReminderSeen: (context: LaravelContext, deliveryId: string) =>
    apiClient.patch<{ status: 1; message: string }>(`/task-management/calendar/reminders/${deliveryId}/seen`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  snoozeReminder: (context: LaravelContext, deliveryId: string, minutes: number) =>
    apiClient.patch<{ status: 1; message: string }>(`/task-management/calendar/reminders/${deliveryId}/snooze`, {
      minutes, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  /* ── Sharing & visibility (Phase 4) ──────────────────────────────── */

  /** Whom I've granted access to — outgoing. */
  getCalendarShares: (context: LaravelContext) =>
    apiClient.get<CalendarSharesResponse>('/task-management/calendar/shares', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  /** `viewerUserId: 0` shares with everyone in the tenant. */
  createCalendarShare: (context: LaravelContext, viewerUserId: string, canEdit = false, color?: string | null) =>
    apiClient.post<{ status: 1; message: string }>('/task-management/calendar/shares', {
      viewer_user_id: viewerUserId, can_edit: canEdit, color: color ?? undefined,
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  deleteCalendarShare: (context: LaravelContext, shareId: string) =>
    apiClient.delete<{ status: 1; message: string }>(`/task-management/calendar/shares/${shareId}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  /** Whose calendars I may overlay — incoming, for the feed toggle panel. */
  getCalendarFeeds: (context: LaravelContext) =>
    apiClient.get<CalendarFeedsResponse>('/task-management/calendar/feeds', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  updateTaskVisibility: (context: LaravelContext, taskId: string, visibility: 'PUBLIC' | 'PRIVATE') =>
    apiClient.patch<{ status: 1; message: string; data: { visibility: string } }>(`/task-management/workspace/${taskId}/visibility`, {
      visibility, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  /* ── iCalendar + attendees (Phase 5) ─────────────────────────────── */

  /** A download href, not a fetch — same pattern as auditLogsExportUrl. */
  eventIcsUrl: (context: LaravelContext, eventId: string) =>
    buildApiUrl(`/task-management/calendar/events/${eventId}/ics`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  calendarExportIcsUrl: (context: LaravelContext, from: string, to: string) =>
    buildApiUrl('/task-management/calendar/export.ics', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, from, to,
    }),
  importIcs: (context: LaravelContext, file: File) => {
    const body = new FormData()
    body.append('file', file)
    body.append('token', context.token)
    body.append('sub_institute_id', context.subInstituteId)
    body.append('syear', context.syear)
    return apiClient.postForm<{ status: 1; message: string; data: IcsImportResult }>('/task-management/calendar/import', body)
  },
  getEventAttendees: (context: LaravelContext, eventId: string) =>
    apiClient.get<AttendeesResponse>(`/task-management/calendar/events/${eventId}/attendees`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  /** Exactly one of userId/externalEmail - the server rejects both absent. */
  inviteAttendee: (context: LaravelContext, eventId: string, userId?: string, externalEmail?: string) =>
    apiClient.post<{ status: 1; message: string; data: { attendee_id: string } }>(`/task-management/calendar/events/${eventId}/attendees`, {
      ...(userId ? { user_id: userId } : {}), ...(externalEmail ? { external_email: externalEmail } : {}),
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  removeAttendee: (context: LaravelContext, eventId: string, attendeeId: string) =>
    apiClient.delete<{ status: 1; message: string }>(`/task-management/calendar/events/${eventId}/attendees/${attendeeId}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  /**
   * Scope-aware task delete over the MODERN endpoint
   * (`/task-management/legacy-tasks/{id}`), not the old `/task/{id}` web
   * route `deleteLegacyTask` below still uses. Same migration
   * `updateLegacyTask` already made for edits (observer silently not saved,
   * every edit stamping approval) - the old delete route has no scope
   * concept at all and cannot gain one without becoming this.
   */
  deleteModernTask: (context: LaravelContext, id: string, scope: RecurrenceScope = 'all') =>
    apiClient.delete<{ status: 1; message: string; data: { deleted_count: number } }>(`/task-management/legacy-tasks/${id}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, scope,
    }),

  /**
   * Deadline extensions for one task. The executor requests more time from
   * the task drawer; the owner decides on the same surface. Approval moves
   * the task's due date server-side.
   */
  getDeadlineExtensions: (context: LaravelContext, taskId: string) =>
    apiClient.get<{ status: 1; message: string; data: { extensions: DeadlineExtension[] } }>(
      '/task-management/deadline-extensions',
      {
        token: context.token,
        sub_institute_id: context.subInstituteId,
        syear: context.syear,
        task_id: taskId,
      },
    ),
  requestDeadlineExtension: (context: LaravelContext, payload: { taskId: string; requestedDate: string; reason: string }) =>
    apiClient.post<{ status: 1; message: string; data: { id: string } }>('/task-management/deadline-extensions', {
      token: context.token,
      sub_institute_id: context.subInstituteId,
      syear: context.syear,
      task_id: payload.taskId,
      requested_date: payload.requestedDate,
      reason: payload.reason,
    }),
  /** The organisation-wide queue: paginated, filtered, scoped by role, with its headline numbers. */
  getExtensionQueue: (context: LaravelContext, params: ExtensionQueueParams = {}) =>
    apiClient.get<ExtensionQueueResponse>('/task-management/deadline-extensions/queue', extensionQueueQuery(context, params)),
  /** The same rows as the queue, as a CSV download (a link the browser follows). */
  extensionQueueExportUrl: (context: LaravelContext, params: ExtensionQueueParams = {}) =>
    buildApiUrl('/task-management/deadline-extensions/queue/export', extensionQueueQuery(context, { ...params, page: undefined, perPage: undefined })),
  /** Each request is authorised and reported on its own; the count in the message is what actually changed. */
  bulkDecideExtensions: (context: LaravelContext, ids: string[], decision: 'approve' | 'reject', remarks = '') =>
    apiClient.post<ExtensionBulkResponse>('/task-management/deadline-extensions/bulk-decision', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, ids: ids.map(Number), decision, remarks,
    }),
  /** The requester takes a pending request back. */
  withdrawDeadlineExtension: (context: LaravelContext, id: string, remarks = '') =>
    apiClient.patch<{ status: 1; message: string }>(`/task-management/deadline-extensions/${id}/withdraw`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, remarks,
    }),
  decideDeadlineExtension: (context: LaravelContext, id: string, decision: 'approve' | 'reject', remarks = '') =>
    apiClient.patch<{ status: 1; message: string }>(`/task-management/deadline-extensions/${id}/decision`, {
      token: context.token,
      sub_institute_id: context.subInstituteId,
      syear: context.syear,
      decision,
      remarks,
    }),
  /** The audit trail, for Administration > Audit Logs. */
  /**
   * The audit trail, for Administration > Audit Logs.
   *
   * `actorId` was validated and applied server-side all along and simply never
   * offered here; `departmentId` and `projectId` are new. All four are sent only
   * when set, so an unfiltered call is byte-identical to what it was.
   */
  getAuditLogs: (
    context: LaravelContext,
    params: { taskId?: string; actorId?: string; departmentId?: string; projectId?: string; event?: string; from?: string; to?: string; page?: number } = {},
  ) =>
    apiClient.get<{ status: 1; message: string; data: { logs: TaskAuditLog[]; pagination: TaskPagination } }>(
      '/task-management/audit-logs',
      { ...auditLogParams(context, params), page: String(params.page ?? 1) },
    ),
  /**
   * CSV export href - a download, so it has to be a URL, not a fetch.
   *
   * IT TAKES THE SAME FILTERS AS THE SCREEN. It used to send only the tenant, so
   * "Export CSV" dumped the entire trail no matter what was filtered on screen —
   * a file that silently disagrees with the page that produced it.
   */
  auditLogsExportUrl: (
    context: LaravelContext,
    params: { taskId?: string; actorId?: string; departmentId?: string; projectId?: string; event?: string; from?: string; to?: string } = {},
  ) => buildApiUrl('/task-management/audit-logs/export', auditLogParams(context, params)),
  /** The permission matrix exactly as the middleware enforces it. */
  getPermissionsMatrix: (context: LaravelContext) =>
    apiClient.get<{ status: 1; message: string; data: { profiles: string[]; abilities: PermissionAbility[]; note: string } }>(
      '/task-management/permissions',
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  /** Which integrations are configured - never their keys. */
  getIntegrations: (context: LaravelContext) =>
    apiClient.get<{ status: 1; message: string; data: { integrations: IntegrationStatus[] } }>(
      '/task-management/integrations',
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  /* Tenant status/priority vocabularies - Administration screens manage the
     custom entries; system rows are constants the API refuses to change. */
  getStatusOptions: (context: LaravelContext) =>
    apiClient.get<{ status: 1; message: string; data: { statuses: TaskStatusOption[]; categories: TaskStatus[] } }>(
      '/task-management/statuses',
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  createStatusOption: (context: LaravelContext, payload: { name: string; category: TaskStatus; color?: string; sort_order?: number }) =>
    apiClient.post<{ status: 1; message: string; data: { id: string } }>('/task-management/statuses', {
      ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  updateStatusOption: (context: LaravelContext, id: string, payload: { name: string; category: TaskStatus; color?: string; sort_order?: number; active?: boolean }) =>
    apiClient.put<{ status: 1; message: string }>(`/task-management/statuses/${id}`, {
      ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  deleteStatusOption: (context: LaravelContext, id: string) =>
    apiClient.delete<{ status: 1; message: string }>(`/task-management/statuses/${id}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  getPriorityOptions: (context: LaravelContext) =>
    apiClient.get<{ status: 1; message: string; data: { priorities: TaskPriorityOption[] } }>(
      '/task-management/priorities',
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  /**
   * The due date and time the server would fill in for a task of this priority, for this assignee, made now (or at `from`, `Y-m-d H:i`). 422 for a priority or assignee it does not
   * know, 404 for an assignee of another organisation.
   */
  getSlaDefault: (context: LaravelContext, params: { priority: string; assigneeId?: string; from?: string }) =>
    apiClient.get<{ status: 1; message: string; data: SlaDefault }>('/task-management/sla-default', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
      priority: params.priority,
      ...(params.assigneeId ? { assignee_id: params.assigneeId } : {}),
      ...(params.from ? { from: params.from } : {}),
    }),
  createPriorityOption: (context: LaravelContext, payload: { name: string; sort_order?: number; sla_hours?: number; color?: string }) =>
    apiClient.post<{ status: 1; message: string; data: { id: string } }>('/task-management/priorities', {
      ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  /** Omitting `color` clears it on update - matches the status equivalent's own established behaviour, not independently "fixed" here. */
  updatePriorityOption: (context: LaravelContext, id: string, payload: { name: string; sort_order?: number; sla_hours?: number; active?: boolean; color?: string }) =>
    apiClient.put<{ status: 1; message: string }>(`/task-management/priorities/${id}`, {
      ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  deletePriorityOption: (context: LaravelContext, id: string) =>
    apiClient.delete<{ status: 1; message: string }>(`/task-management/priorities/${id}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  /* Org-wide reports - the new home of the old task-analysis screen. */
  getProductivityReport: (context: LaravelContext) =>
    apiClient.get<{ status: 1; message: string; data: { rows: ProductivityRow[] } }>(
      '/task-management/reports/productivity',
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  getDelaysReport: (context: LaravelContext) =>
    apiClient.get<{ status: 1; message: string; data: DelayReport }>(
      '/task-management/reports/delays',
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),

  /**
   * The Task Management -> LMS hand-off: tasks rejected in review, mapped
   * through their required skills to recommended courses. The endpoint has
   * existed since the old frontend; this is its first consumer here.
   */
  getRejectedTaskLearning: (context: LaravelContext, userId?: string) =>
    apiClient.get<{ status: number; message: string; data?: unknown }>(
      '/user-rejected-tasks-courses',
      {
        token: context.token,
        sub_institute_id: context.subInstituteId,
        user_id: userId ?? context.userId,
        type: 'API',
      },
    ),
  getMyTask: (context: LaravelContext, id: string) =>
    apiClient.get<MyTaskDetailResponse>(`/task-management/my-tasks/${id}`, {
      token: context.token,
      sub_institute_id: context.subInstituteId,
      syear: context.syear,
    }),
  updateMyTaskStatus: (
    context: LaravelContext,
    id: string,
    /** A system category or a tenant's custom status label; the API resolves both. */
    status: string,
    remarks: string,
  ) =>
    apiClient.patch<{
      status: 1; message: string
      data: Pick<MyTask, 'id' | 'status' | 'status_label' | 'remarks'>
      /** e.g. `predecessor_open`: finished while a task it depends on is not. The save still went through. */
      warnings?: Array<{ code: string; message: string; task_id?: string | number }>
    }>(
      `/task-management/my-tasks/${id}/status`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, status, remarks },
    ),

  /** A task's history - audit events and comments merged, newest first. */
  getTaskActivity: (context: LaravelContext, id: string) =>
    apiClient.get<{ status: 1; message: string; data: { activity: TaskActivityItem[] } }>(
      `/task-management/workspace/${id}/activity`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  getTaskSubtasks: (context: LaravelContext, id: string) =>
    apiClient.get<{ status: 1; message: string; data: { subtasks: TaskSubtask[]; done: number; total: number } }>(
      `/task-management/workspace/${id}/subtasks`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  addTaskSubtask: (context: LaravelContext, id: string, title: string) =>
    apiClient.post<{ status: 1; message: string; data: { id: string } }>(
      `/task-management/workspace/${id}/subtasks`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, title },
    ),
  toggleTaskSubtask: (context: LaravelContext, id: string, subtaskId: string) =>
    apiClient.patch<{ status: 1; message: string; data: { id: string; is_done: boolean } }>(
      `/task-management/workspace/${id}/subtasks/${subtaskId}`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  deleteTaskSubtask: (context: LaravelContext, id: string, subtaskId: string) =>
    apiClient.delete<{ status: 1; message: string }>(
      `/task-management/workspace/${id}/subtasks/${subtaskId}`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),

  /* ── Time tracking (Chain C2 / W8): the timers of a task. Start and stop are the assignee's (an administrator may too); the list is for the people who may open the task ── */
  getTaskTimeEntries: (context: LaravelContext, id: string) =>
    apiClient.get<{ status: 1; message: string; data: TimeEntriesData }>(
      `/task-management/workspace/${id}/time-entries`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  startTaskTimer: (context: LaravelContext, id: string) =>
    apiClient.post<{ status: 1; message: string; data: { id: string; started_at: string | null } }>(
      `/task-management/workspace/${id}/time-entries/start`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  stopTaskTimer: (context: LaravelContext, id: string) =>
    apiClient.post<{ status: 1; message: string; data: { id: string; minutes: number } }>(
      `/task-management/workspace/${id}/time-entries/stop`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),

  /* ── Task templates (Chain C2 / W9): saved fields the Assign Task form fills in. Saving is any task creator's; deleting is a manager's or an administrator's ── */
  getTaskTemplates: (context: LaravelContext) =>
    apiClient.get<{ status: 1; message: string; data: TaskTemplatesData }>(
      '/task-management/templates',
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  saveTaskTemplate: (context: LaravelContext, name: string, payload: object) =>
    apiClient.post<{ status: 1; message: string; data: { id: string } }>(
      '/task-management/templates',
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, name, payload },
    ),
  deleteTaskTemplate: (context: LaravelContext, id: string) =>
    apiClient.delete<{ status: 1; message: string }>(
      `/task-management/templates/${id}`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),

  getWorkspace: (context: LaravelContext, params: {
    // `status`/`priority` are plain strings: a tenant's custom option is a
    // label, not one of the four system categories.
    scope?: WorkspaceScope; search?: string; status?: string; priority?: string
    projectId?: string; assigneeId?: string; from?: string; to?: string; page?: number; perPage?: number
    /** One of the one-click filters; its count is in the summary. */
    quick?: WorkspaceQuick
    sort?: WorkspaceSort
    /** `ongoing` lists only the standing responsibilities (no date window needed), `action` everything else; left out, both (CONTRACT C10.2). */
    kind?: 'ongoing' | 'action'
    /** The department of the assignee (or the department a department-only task is filed under). */
    departmentId?: string
    /** `approvals` adds `summary.approvals`, the three Approvals sub-tab counts under the same employee / department / search filters. */
    with?: 'approvals'
  } = {}) =>
    apiClient.get<WorkspaceResponse>('/task-management/workspace', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
      scope: params.scope ?? 'all', ...(params.search ? { search: params.search } : {}),
      ...(params.quick ? { quick: params.quick } : {}), ...(params.sort ? { sort: params.sort } : {}),
      ...(params.kind ? { kind: params.kind } : {}),
      ...(params.status ? { status: params.status } : {}), ...(params.priority ? { priority: params.priority } : {}),
      ...(params.projectId ? { project_id: params.projectId } : {}),
      ...(params.assigneeId ? { assignee_id: params.assigneeId } : {}),
      ...(params.departmentId ? { department_id: params.departmentId } : {}),
      ...(params.with ? { with: params.with } : {}),
      ...(params.from ? { from: params.from } : {}), ...(params.to ? { to: params.to } : {}),
      page: String(params.page ?? 1), per_page: String(params.perPage ?? 50),
    }),
  getWorkspaceTask: (context: LaravelContext, id: string) =>
    apiClient.get<{ status: 1; message: string; data: WorkspaceTask }>(`/task-management/workspace/${id}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  updateWorkspaceTask: (context: LaravelContext, id: string, payload: {
    title: string; description?: string; assignee_id: string; owner_id: string
    status: TaskStatus; priority: string; due_date?: string; remarks?: string
  }) => apiClient.put<{ status: 1; message: string; data: WorkspaceTask }>(`/task-management/workspace/${id}`, {
    ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
  }),
  /**
   * Move a task's dates without touching the rest of it. Only the keys sent
   * are changed, which is what lets the Calendar reschedule by due date alone.
   */
  updateTaskSchedule: (context: LaravelContext, id: string, payload: {
    planned_start_date?: string; due_date?: string
    time_start?: string | null; time_end?: string | null
    estimated_hours?: number; remaining_hours?: number
    /** The Gantt sends these two (CONTRACT D5); the Calendar sends neither. `expected` is what the sender last saw stored, compared on the date values: a mismatch answers 409. */
    expected?: ScheduleExpected
    /** Who asked, for the audit text. When it is present the server insists on strict yyyy-MM-dd dates. */
    via?: ScheduleVia
  }) => apiClient.put<{
    status: 1; message: string
    data: { schedule: { task_id: string; planned_start_date: string | null; due_date: string | null
      time_start: string | null; time_end: string | null
      estimated_hours: number | null; actual_hours: number | null; remaining_hours: number | null } }
  }>(`/task-management/workspace/${id}/schedule`, {
    ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
  }),
  /**
   * The Gantt feed: one query plan for any scope (CONTRACT D7). Parameters are the contract's, written by `ganttFeedQuery`.
   * `lib/gantt/model.ts` (`normalizeFeed`) is what turns the answer into rows; it never trusts the shape it is given.
   */
  getGanttFeed: (context: LaravelContext, params: GanttFeedParams = {}) =>
    apiClient.get<GanttFeedResponse>('/task-management/gantt', ganttFeedQuery(context, params)),
  /**
   * Several date moves in ONE transaction, all or nothing (CONTRACT D5, DT-16): what "Move dependents" sends.
   * `apiClient` keeps only the message of a refusal. A screen that needs the per-task reasons or a 409's current dates calls `scheduleBatch` and `scheduleTask` in
   * `services/task/schedule`, which return the answer as a value.
   */
  batchSchedule: (context: LaravelContext, body: ScheduleBatchBody) =>
    apiClient.post<ScheduleBatchResponse>('/task-management/schedule/batch', {
      ...body, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  archiveWorkspaceTask: (context: LaravelContext, id: string) =>
    apiClient.delete<{ status: 1; message: string }>(`/task-management/workspace/${id}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  /** `data` is the outcome and the row re-read after the write; an older back end answers without it, so it is optional. */
  decideWorkspaceTask: (context: LaravelContext, id: string, decision: 'approve' | 'reject', remarks = '') =>
    apiClient.patch<{ status: 1; message: string; data?: { outcome: ApprovalOutcome; task: WorkspaceTask } }>(`/task-management/workspace/${id}/approval`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, decision, remarks,
    }),
  /** Approve only, 1 to 50 ids, no remarks. One answer per id, so a batch can legally mix tasks the caller may and may not decide. */
  bulkApproveTasks: (context: LaravelContext, taskIds: string[]) =>
    apiClient.post<{ status: 1; message: string; data: {
      results: Array<{ task_id: string; ok: boolean; outcome: 'approved' | 'step_recorded' | 'already_approved' | 'failed'; reason: string | null; task?: WorkspaceTask }>
      summary: { succeeded: number; failed: number }
    } }>('/task-management/workspace/bulk/approve', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, task_ids: taskIds,
    }),
  /** Clones the task into a fresh PENDING one due today + the caller's follow_up_days preference. */
  createFollowUpTask: (context: LaravelContext, id: string) =>
    apiClient.post<{ status: 1; message: string; data: { id: string; task_title: string; due_date: string } }>(
      `/task-management/workspace/${id}/follow-up`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  /** Per-task result, since one batch can legally mix tasks the caller may and may not act on. */
  bulkReassignTasks: (context: LaravelContext, taskIds: string[], assigneeId: string) =>
    apiClient.post<{ status: 1; message: string; data: {
      results: Array<{ task_id: string; ok: boolean; reason: string | null }>
      summary: { succeeded: number; failed: number }
    } }>('/task-management/workspace/bulk/reassign', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
      task_ids: taskIds, assignee_id: assigneeId,
    }),
  bulkDeleteTasks: (context: LaravelContext, taskIds: string[]) =>
    apiClient.deleteWithBody<{ status: 1; message: string; data: {
      results: Array<{ task_id: string; ok: boolean; reason: string | null }>
      summary: { succeeded: number; failed: number }
    } }>('/task-management/workspace/bulk', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, task_ids: taskIds,
    }),
  addWorkspaceComment: (context: LaravelContext, id: string, content: string) =>
    apiClient.post<{ status: 1; message: string; data: { id: string } }>(`/task-management/workspace/${id}/comments`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, content,
    }),
  getWorkspaceWorkload: (context: LaravelContext) =>
    apiClient.get<{ status: 1; message: string; data: Array<{ id: string; name: string; active_tasks: number; overdue_tasks: number }> }>(
      '/task-management/workspace/workload',
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  getDependencies: (
    context: LaravelContext,
    params: { projectId?: string; assigneeId?: string; departmentId?: string; status?: TaskStatus } = {},
  ) =>
    apiClient.get<DependenciesResponse>('/task-management/dependencies', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
      ...(params.projectId ? { project_id: params.projectId } : {}),
      ...(params.assigneeId ? { assignee_id: params.assigneeId } : {}),
      ...(params.departmentId ? { department_id: params.departmentId } : {}),
      ...(params.status ? { status: params.status } : {}),
    }),
  createDependency: (context: LaravelContext, payload: {
    predecessor_task_id: string; successor_task_id: string; dependency_type: DependencyType; lag_days: number; notes?: string; project_id?: string; workstream_id?: string
  }) => apiClient.post<{ status: 1; message: string; data: { id: string } }>('/task-management/dependencies', {
    ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
  }),
  updateDependency: (context: LaravelContext, id: string, payload: {
    predecessor_task_id: string; successor_task_id: string; dependency_type: DependencyType; lag_days: number; notes?: string; project_id?: string; workstream_id?: string
  }) => apiClient.put<{ status: 1; message: string }>(`/task-management/dependencies/${id}`, {
    ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
  }),
  deleteDependency: (context: LaravelContext, id: string) =>
    apiClient.delete<{ status: 1; message: string }>(`/task-management/dependencies/${id}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  /**
   * Replace a saved task's attachment.
   *
   * Versioned, not overwriting: the endpoint keeps the previous file as an
   * earlier version, so an edit that swaps the attachment never destroys what
   * was there before.
   */
  /**
   * A URL for the task's attachment, at a specific version.
   *
   * The version comes from `attachment.download_version` on the task payload —
   * the download route is keyed by version, and there is no "latest" alias.
   */
  taskAttachmentDownloadUrl: (context: LaravelContext, taskId: string, version: number) =>
    buildApiUrl(`/task-management/workspace/${taskId}/attachments/${version}`, {
      token: context.token,
      sub_institute_id: String(context.subInstituteId),
      syear: String(context.syear),
      user_id: String(context.userId),
    }),

  replaceTaskAttachment: (context: LaravelContext, taskId: string, file: File) => {
    const body = new FormData()
    body.append('token', context.token)
    body.append('sub_institute_id', String(context.subInstituteId))
    body.append('syear', String(context.syear))
    body.append('user_id', String(context.userId))
    body.append('file', file)
    return apiClient.postForm<{ status: 1; message: string }>(
      `/task-management/workspace/${taskId}/attachments`, body,
    )
  },
  /**
   * KEPT AS A DERIVED WRAPPER, deliberately.
   *
   * This pulls the whole project record to obtain a list of names, which is
   * wasteful — but `dependencies-view.tsx` calls it in two places and the
   * project detail still embeds workstreams, so it keeps working untouched.
   * New screens use `getProjectWorkstreams` below, which is one request and
   * carries health, links and the roll-up with it.
   */
  getWorkstreams: (context: LaravelContext, projectId: string) =>
    taskService.getProjectRecord(context, projectId).then((response) => ({
      ...response,
      data: response.data.workstreams ?? [],
    })),

  /* ---------------------------------------------------------------- *
   * WORKSTREAM 360
   *
   * Context is inlined as the same three keys the rest of this file uses.
   * NOT `withLaravelParams` — that sends nine keys the task-management
   * controllers do not expect, and only services/task/documents.ts wants it.
   * ---------------------------------------------------------------- */

  /** The whole graph in one request: workstreams + health + links + summary. */
  getProjectWorkstreams: (context: LaravelContext, projectId: string) =>
    apiClient.get<WorkstreamListResponse>(`/task-management/projects/${projectId}/workstreams`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  /** All nine fields of one workstream — the 360 view is not nine round trips. */
  getWorkstream: (context: LaravelContext, workstreamId: string) =>
    apiClient.get<{ status: 1; message: string; data: WorkstreamDetail }>(
      `/task-management/workstreams/${workstreamId}`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),

  /**
   * Candidates for the Link task picker.
   *
   * Each says whether it is already on another project, so the dialog can show
   * "already in PRJ-00003" instead of silently creating a second link.
   */
  getLinkableTasks: (context: LaravelContext, projectId: string, search?: string) =>
    apiClient.get<{ status: 1; message: string; data: { tasks: LinkableTask[]; capped: boolean } }>(
      `/task-management/projects/${projectId}/linkable-tasks`,
      {
        token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
        ...(search ? { search } : {}),
      },
    ),

  // ── backlog ────────────────────────────────────────────────────────
  /**
   * `projectId` has three meanings, deliberately kept distinct:
   *   undefined  everything, including unfiled — the dashboard's view
   *   'none'     only items not filed under any project
   *   an id      only that project's items — the project tab's view
   */
  getBacklog: (context: LaravelContext, projectId?: string, filters: { status?: string; type?: string } = {}) =>
    apiClient.get<BacklogResponse>('/task-management/backlog', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
      ...(projectId ? { project_id: projectId } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.type ? { type: filters.type } : {}),
    }),

  createBacklogItem: (context: LaravelContext, payload: BacklogPayload) =>
    apiClient.post<{ status: 1; message: string; data: { id: string } }>('/task-management/backlog', {
      ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  updateBacklogItem: (context: LaravelContext, id: string, payload: BacklogPayload) =>
    apiClient.put<{ status: 1; message: string }>(`/task-management/backlog/${id}`, {
      ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  deleteBacklogItem: (context: LaravelContext, id: string) =>
    apiClient.delete<{ status: 1; message: string }>(`/task-management/backlog/${id}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  /** Move one item. The server writes ONE row — see the rank docblock. */
  rankBacklogItem: (context: LaravelContext, id: string, between: { before_id?: string | null; after_id?: string | null }) =>
    apiClient.patch<{ status: 1; message: string }>(`/task-management/backlog/${id}/rank`, {
      ...between, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  /** Record which task this item became, after the assign drawer creates it. */
  assignBacklogItem: (context: LaravelContext, id: string, taskId: string) =>
    apiClient.patch<{ status: 1; message: string }>(`/task-management/backlog/${id}/assign`, {
      task_id: taskId, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  /** Server-owned vocabularies. A client that hardcodes these drifts silently. */
  getWorkstreamOptions: (context: LaravelContext) =>
    apiClient.get<{ status: 1; message: string; data: WorkstreamOptions }>(
      '/task-management/workstreams/options',
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),

  createProjectWorkstream: (context: LaravelContext, projectId: string, payload: WorkstreamPayload) =>
    apiClient.post<{ status: 1; message: string; data: { id: string } }>(
      `/task-management/projects/${projectId}/workstreams`,
      { ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),

  /**
   * ⚠ ALWAYS SEND `kind`. The server no longer defaults it on update — it used
   * to, and an update that omitted it rewrote GOVERNANCE to DELIVERY silently.
   * The type makes it required for exactly that reason.
   */
  updateProjectWorkstream: (context: LaravelContext, projectId: string, workstreamId: string, payload: WorkstreamPayload) =>
    apiClient.put<{ status: 1; message: string; data: { id: string } }>(
      `/task-management/projects/${projectId}/workstreams/${workstreamId}`,
      { ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),

  deleteProjectWorkstream: (context: LaravelContext, projectId: string, workstreamId: string) =>
    apiClient.delete<{ status: 1; message: string }>(
      `/task-management/projects/${projectId}/workstreams/${workstreamId}`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),

  // ── the graph ──────────────────────────────────────────────────────
  createWorkstreamLink: (context: LaravelContext, projectId: string, payload: {
    predecessor_workstream_id: string; successor_workstream_id: string
    link_type: WorkstreamLinkType; label?: string; note?: string
  }) => apiClient.post<{ status: 1; message: string; data: { id: string } }>(
    `/task-management/projects/${projectId}/workstream-links`,
    { ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
  ),

  deleteWorkstreamLink: (context: LaravelContext, linkId: string) =>
    apiClient.delete<{ status: 1; message: string }>(`/task-management/workstream-links/${linkId}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  // ── list-replace records: authored as a list, saved as a list ──────
  saveWorkstreamMembers: (context: LaravelContext, workstreamId: string, members: Array<{ user_id: string; role?: string; lane?: string | null }>) =>
    apiClient.put<{ status: 1; message: string }>(`/task-management/workstreams/${workstreamId}/members`, {
      members, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  /** Scoped to ONE kind, so saving responsibilities cannot wipe the scope lists. */
  saveWorkstreamStatements: (context: LaravelContext, workstreamId: string, kind: string, statements: string[]) =>
    apiClient.put<{ status: 1; message: string }>(`/task-management/workstreams/${workstreamId}/statements`, {
      kind, statements, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  // ── per-record: each carries its own status, owner and dates ───────
  createWorkstreamRecord: (context: LaravelContext, workstreamId: string, kind: WorkstreamRecordKind, payload: Record<string, unknown>) =>
    apiClient.post<{ status: 1; message: string; data: { id: string } }>(
      `/task-management/workstreams/${workstreamId}/${kind}`,
      { ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),

  updateWorkstreamRecord: (context: LaravelContext, workstreamId: string, kind: WorkstreamRecordKind, recordId: string, payload: Record<string, unknown>) =>
    apiClient.put<{ status: 1; message: string; data: { id: string } }>(
      `/task-management/workstreams/${workstreamId}/${kind}/${recordId}`,
      { ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),

  deleteWorkstreamRecord: (context: LaravelContext, workstreamId: string, kind: WorkstreamRecordKind, recordId: string) =>
    apiClient.delete<{ status: 1; message: string }>(
      `/task-management/workstreams/${workstreamId}/${kind}/${recordId}`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),

  /**
   * Recording a reading is a different act from redefining what is measured, so
   * it is its own call. Clearing the value returns the KPI to UNMEASURED.
   */
  recordKpiMeasurement: (context: LaravelContext, workstreamId: string, kpiId: string, payload: { current_value: string | null; measured_at?: string; status?: string }) =>
    apiClient.patch<{ status: 1; message: string }>(
      `/task-management/workstreams/${workstreamId}/kpis/${kpiId}/measurement`,
      { ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  /**
   * Milestones on their own. They used to arrive only inside getDependencies,
   * so the milestone tab could not refresh without refetching the whole graph.
   */
  getMilestones: (context: LaravelContext, params: { projectId?: string } = {}) =>
    apiClient.get<MilestonesResponse>('/task-management/milestones', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
      ...(params.projectId ? { project_id: params.projectId } : {}),
    }),
  createMilestone: (context: LaravelContext, payload: {
    project_id: string; workstream_id?: string; name: string; description?: string
    target_date: string; status: 'UPCOMING' | 'AT RISK' | 'COMPLETED'
  }) => apiClient.post<{ status: 1; message: string; data: { id: string } }>('/task-management/milestones', {
    ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
  }),
  updateMilestone: (context: LaravelContext, id: string, payload: {
    project_id: string; workstream_id?: string; name: string; description?: string
    target_date: string; status: 'UPCOMING' | 'AT RISK' | 'COMPLETED'
  }) => apiClient.put<{ status: 1; message: string }>(`/task-management/milestones/${id}`, {
    ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
  }),
  deleteMilestone: (context: LaravelContext, id: string) =>
    apiClient.delete<{ status: 1; message: string }>(`/task-management/milestones/${id}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),

  getProjectOptions: (context: LaravelContext) =>
    apiClient.get<{ status: 1; message: string; data: ProjectOptions }>('/task-management/projects/options', {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  // `perPage` exists for callers that need the whole list at once, such as a
  // project picker, rather than the 12-per-page project board.
  getProjectRecords: (context: LaravelContext, params: { search?: string; status?: ProjectStatus; page?: number; perPage?: number; includeArchived?: boolean } = {}) =>
    apiClient.get<{ status: 1; message: string; data: { projects: ProjectRecord[]; pagination: TaskPagination } }>(
      '/task-management/projects',
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
        ...(params.search ? { search: params.search } : {}), ...(params.status ? { status: params.status } : {}),
        ...(params.includeArchived ? { include_archived: '1' } : {}),
        page: String(params.page ?? 1), per_page: String(params.perPage ?? 12) },
    ),
  getProjectRecord: (context: LaravelContext, id: string) =>
    apiClient.get<{ status: 1; message: string; data: ProjectRecord }>(`/task-management/projects/${id}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  createProjectRecord: (context: LaravelContext, payload: ProjectPayload) =>
    apiClient.post<{ status: 1; message: string; data: ProjectRecord }>('/task-management/projects', {
      ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  updateProjectRecord: (context: LaravelContext, id: string, payload: ProjectPayload) =>
    apiClient.put<{ status: 1; message: string; data: ProjectRecord }>(`/task-management/projects/${id}`, {
      ...payload, token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  archiveProjectRecord: (context: LaravelContext, id: string) =>
    apiClient.patch<{ status: 1; message: string }>(`/task-management/projects/${id}/archive`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  /**
   * Delete a project for good. NOT `deleteProject` below (that one is the older generic /projects route): this is the Task Management route, tenant and school-year scoped, gated like archive
   * (`project.manage`, and the project's own manager, sponsor or creator, or a privileged role). One transaction on the server; its tasks stay without a project. 404 for another tenant's id, 403 without the right,
   * and the server's own sentence for anything else.
   */
  deleteProjectRecord: (context: LaravelContext, id: string) =>
    apiClient.delete<{ status: 1; message: string; data: ProjectDeleted }>(`/task-management/projects/${id}`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
    }),
  syncProjectMembers: (context: LaravelContext, id: string, memberIds: string[]) =>
    apiClient.put<{ status: 1; message: string; data: ProjectRecord['members'] }>(`/task-management/projects/${id}/members`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, member_ids: memberIds,
    }),
  syncProjectTasks: (context: LaravelContext, id: string, taskIds: string[]) =>
    apiClient.put<{ status: 1; message: string }>(`/task-management/projects/${id}/tasks`, {
      token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear, task_ids: taskIds,
    }),
  /**
   * Link one task to a project, optionally inside a workstream.
   *
   * Unlike syncProjectTasks this leaves the project's other tasks alone, which
   * is what lets a freshly created task join a project without the caller
   * having to resend every existing task id.
   */
  attachTaskToProject: (context: LaravelContext, projectId: string, taskId: string, workstreamId?: string) =>
    apiClient.post<{ status: 1; message: string; data: { project_id: string; task_id: string; workstream_id: string | null } }>(
      `/task-management/projects/${projectId}/tasks`,
      {
        token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
        task_id: taskId, ...(workstreamId ? { workstream_id: workstreamId } : {}),
      },
    ),
  /**
   * Unlink ONE task from a project.
   *
   * `attachTaskToProject` only moves a task WITHIN a project — its server-side
   * lookup is scoped to that project, and the link table is many-to-many. So
   * attaching to a second project leaves the first link and the task belongs to
   * both, which the workspace list then hides by taking MIN(project_id).
   *
   * Detaching the old link is what turns "attach" into "move". `syncTasks`
   * could do it, but it replaces a project's ENTIRE task list, so it would
   * unlink whatever a concurrent editor just added.
   *
   * Idempotent: unlinking a task that is not linked returns 200 with removed 0.
   */
  detachTaskFromProject: (context: LaravelContext, projectId: string, taskId: string) =>
    apiClient.delete<{ status: 1; message: string; data: { project_id: string; task_id: string; removed: number } }>(
      `/task-management/projects/${projectId}/tasks/${taskId}`,
      { token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear },
    ),
  /*
   * `createWorkstream` / `updateWorkstream` / `deleteWorkstream` lived here —
   * the old drawer's three-field writers, hitting the SAME three endpoints as
   * `createProjectWorkstream` / `updateProjectWorkstream` /
   * `deleteProjectWorkstream` above but with a payload that could not carry
   * kind, code, parent or the core question.
   *
   * Two callable writers for one endpoint is two answers to the question "what
   * does saving a workstream send?", and the thinner one silently demotes a
   * GOVERNANCE workstream by omitting `kind`. They had zero callers, so they
   * are gone rather than deprecated.
   */
  getAssignmentDirectory: (context: LaravelContext) =>
    webClient.get<{ data?: Record<string, Array<{
      id: number | string
      jobrole: string
      department_id: number | string
      employees?: Array<{ id: number | string; first_name: string; middle_name?: string; last_name?: string }>
    }>> }>('/api/jobroles-by-department', { sub_institute_id: context.subInstituteId }),
  getAssignmentUsers: (context: LaravelContext) =>
    webClient.get<Array<{
      id: number | string
      first_name: string
      middle_name?: string
      last_name?: string
      department_id?: number | string
      jobtitle_id?: number | string
      allocated_standards?: number | string
    }>>('/table_data', {
      table: 'tbluser',
      'filters[status]': '1',
      'filters[sub_institute_id]': context.subInstituteId,
      token: context.token,
    }),
  getJobRoleEmployees: (context: LaravelContext, jobRoleId: string, orgType: string) =>
    webClient.get<{ searchData?: Array<{
      id: number | string
      first_name: string
      middle_name?: string
      last_name?: string
      department_id?: number | string
    }> | Record<string, {
      id: number | string
      first_name: string
      middle_name?: string
      last_name?: string
      department_id?: number | string
    }> }>('/search_data', {
      type: 'API',
      token: context.token,
      sub_institute_id: context.subInstituteId,
      org_type: orgType,
      searchType: 'jobrole_emp',
      searchWord: jobRoleId,
    }),
  getSupervisor: (context: LaravelContext, userId: string) =>
    webClient.get<{ status_code: number; message: string; data?: { id: number | string; name: string } }>(
      '/getSupervisor', { user_id: userId, sub_institute_id: context.subInstituteId },
    ),
  getUserSkills: (context: LaravelContext, userId: string) =>
    apiClient.get<{ data?: Array<{ id?: number; skill_id?: number; name?: string; skill?: string; skill_name?: string }> }>(
      `/user-skills/${userId}`, { token: context.token, sub_institute_id: context.subInstituteId, type: 'API' },
    ),
  createLegacyTask: (context: LaravelContext, payload: LegacyTaskCreatePayload) => {
    const body = new FormData()
    const allocatedTo = payload.assigneeIds.length
      ? payload.assigneeIds.join(',')
      : (payload.departmentId ?? '')
    body.append('TASK_ALLOCATED_TO', allocatedTo)
    body.append('task_title', payload.title)
    body.append('task_description', payload.description)
    body.append('skill_id', payload.skillIds.join(','))
    body.append('skills', payload.skillNames.join(','))
    body.append('manageby', payload.observerId)
    body.append('observation_point', payload.observationPoint)
    body.append('KRA', payload.kra)
    body.append('KPA', payload.kpa)
    body.append('selType', payload.priority)
    body.append('repeat_days', payload.repeatDays)
    body.append('repeat_until', payload.dueDate)
    // Mass-assigned straight through (taskController::store() builds its
    // insert from `$request->except([...exclusions])`, an EXCLUSION list,
    // into a $guarded = [] model) - these must be the real `task` column
    // names, lowercase, not the UPPERCASE legacy field names above.
    if (payload.plannedStartDate) body.append('planned_start_date', payload.plannedStartDate)
    if (payload.timeStart) body.append('time_start', payload.timeStart)
    if (payload.timeEnd) body.append('time_end', payload.timeEnd)
    if (payload.attachment) body.append('TASK_ATTACHMENT', payload.attachment)
    // The catalogue row this task came from. Sent only when there is one, because
    // insertTaskWithReference falls back to resolving it from the title when the
    // key is ABSENT - and an empty string is not absent.
    if (payload.jobRoleTaskId) body.append('jobrole_task_id', payload.jobRoleTaskId)
    // Retrying this create - a second click, a browser retry after a slow
    // response - replays the first attempt rather than duplicating the task.
    if (payload.idempotencyKey) body.append('idempotency_key', payload.idempotencyKey)
    const query = new URLSearchParams({
      type: 'API',
      token: context.token,
      sub_institute_id: context.subInstituteId,
      syear: context.syear,
      user_id: context.userId,
      formType: 'multiUser',
    }).toString()
    return webClient.postForm<{
      status_code?: string | number
      message: string
      task_id?: string | number
      taskId?: string | number
      id?: string | number
      /** Every row this submit created - a recurring task yields one per date. */
      task_ids?: Array<string | number>
      replayed?: boolean
      data?: { task_id?: string | number; taskId?: string | number; id?: string | number }
    }>(`/task?${query}`, body)
  },
  /**
   * Edit a task — the full assign-form field set.
   *
   * ── WHY THIS MOVED OFF THE WEB ROUTE ───────────────────────────────────
   *
   * It used to PUT the legacy web route `/task/{id}`. That path has two faults
   * an edit form cannot live with:
   *
   *   THE OBSERVER IS NEVER SAVED. `manageby` is stripped from the request and
   *   `task_allocated` is never assigned, so changing the observer did nothing.
   *
   *   EVERY EDIT STAMPS APPROVAL. It sets `approved_by` and `approved_on` on
   *   each update, so fixing a typo silently marked the task approved by
   *   whoever typed it.
   *
   * `PUT /task-management/legacy-tasks/{id}` does neither, writes the observer
   * as `task_allocated`, is tenant-scoped, permission-gated (`task.update`) and
   * audited.
   *
   * ⚠ IT IS A FULL REPLACE. Every nullable field omitted is written as NULL,
   * and an absent `owner_id` silently reassigns ownership to the caller. That
   * is safe here ONLY because the edit form renders and sends all of these —
   * do not call this with a partial payload.
   */
  updateLegacyTask: (context: LaravelContext, id: string, payload: {
    title: string
    description?: string
    assigneeId: string
    /** The observer. Stored as `task_allocated`. */
    observerId?: string
    priority?: string
    dueDate?: string
    plannedStartDate?: string
    timeStart?: string
    timeEnd?: string
    kra?: string
    kpa?: string
    skillNames?: string
    skillIds?: string
    observationPoint?: string
  }) =>
    apiClient.put<{ status?: number | string; message: string; data?: { id: string } }>(
      `/task-management/legacy-tasks/${id}`,
      {
        token: context.token, sub_institute_id: context.subInstituteId, syear: context.syear,
        title: payload.title,
        description: payload.description ?? '',
        assignee_id: payload.assigneeId,
        ...(payload.observerId ? { owner_id: payload.observerId } : {}),
        ...(payload.priority ? { priority: payload.priority } : {}),
        ...(payload.dueDate ? { due_date: payload.dueDate } : {}),
        // Omitting these when falsy is deliberate, not an oversight - a
        // missing key and an explicit null reach the backend identically
        // (Request::input() returns null either way), so clearing the start
        // date/time on an existing task is exactly "don't send it".
        ...(payload.plannedStartDate ? { planned_start_date: payload.plannedStartDate } : {}),
        ...(payload.timeStart ? { time_start: payload.timeStart } : {}),
        ...(payload.timeEnd ? { time_end: payload.timeEnd } : {}),
        kra: payload.kra ?? '',
        kpa: payload.kpa ?? '',
        required_skills: payload.skillNames ?? '',
        skill_id: payload.skillIds ?? '',
        observation_point: payload.observationPoint ?? '',
      },
    ),
  deleteLegacyTask: (context: LaravelContext, id: string) =>
    webClient.delete<{ status?: string | number; status_code?: string | number; message: string }>(`/task/${id}`, {
      type: 'API', token: context.token, sub_institute_id: context.subInstituteId,
      syear: context.syear, user_id: context.userId,
    }),
  getEmployeeTaskSuggestions: (context: LaravelContext, userId: string) =>
    apiClient.get<{
      status_code: number
      message: string
      data?: Array<{
        task_id: number | string
        task_title: string
        status?: string
        first_name?: string
        last_name?: string
        user_role?: string
      }>
    }>('/get-employee-tasks', {
      // The route requires a token now: it used to be unauthenticated, so any
      // caller could read any employee's tasks in any organisation. The tenant
      // is derived server-side from this token; sub_institute_id is still sent
      // because other callers of this endpoint pass it, but it is ignored.
      token: context.token,
      user_id: userId, sub_institute_id: context.subInstituteId,
    }),
  getJobRoleTaskSuggestions: (
    context: LaravelContext,
    userId: string,
    orgType: string,
  ) =>
    webClient.get<{ jobroleTasks?: Array<{ task?: string; task_title?: string }> }>(
      `/user/add_user/${userId}/edit`,
      {
        type: 'API',
        token: context.token,
        sub_institute_id: context.subInstituteId,
        org_type: orgType,
        syear: context.syear,
      },
    ),
  /**
   * The catalogue tasks defined for one job role.
   *
   * Keyed by role NAME, not id: s_user_jobrole_task.jobrole stores the role's
   * name ("Human Resources Specialists"), so matching it against the numeric
   * id the dropdown carries never found anything.
   */
  getJobRoleTasks: async (context: LaravelContext, jobRoleName: string) => {
    // Same authenticated /table_data call the rest of this service makes.
    // This used to fetch a hardcoded hp.triz.co.in with an `api_key` param:
    // /table_data accepts no such param - it wants a session or a Sanctum
    // token - so the request 401'd, and on a dev machine it was asking
    // production for the answer anyway.
    const payload = await webClient.get<unknown>('/table_data', {
      table: 's_user_jobrole_task',
      // Filtered server-side. Fetching the tenant's whole catalogue to keep a
      // handful of rows meant thousands of records over the wire per dropdown.
      'filters[jobrole]': jobRoleName,
      token: context.token,
    })

    // /table_data answers with a bare array on success and an object on
    // refusal, so anything that is not an array means "no rows for you".
    const records: Array<Record<string, unknown>> = Array.isArray(payload) ? payload : []

    const data = records
      .filter((record) => record.task != null)
      .map((record) => ({
        id: String(record.id ?? ''),
        task_title: String(record.task ?? ''),
        task_description: '',
      }))

    return {
      status: 200,
      message: 'OK',
      data,
    } as JobRoleTaskResponse
  },
  getTaskDescription: (context: LaravelContext, taskTitle: string) =>
    apiClient.get<TaskDescriptionResponse>('/jobrole-task-description', {
      token: context.token,
      sub_institute_id: context.subInstituteId,
      syear: context.syear,
      taskTitle,
    }),
  uploadBulkTasks: (context: LaravelContext, file: File) => {
    const body = new FormData()
    body.append('csv_file', file)
    body.append('type', 'API')
    body.append('token', context.token)
    body.append('sub_institute_id', context.subInstituteId)
    body.append('syear', context.syear)
    body.append('user_id', context.userId)
    body.append('formType', 'BulkTask')
    return apiClient.postForm<{
      status_code: string | number
      message: string
      imported?: number
      skipped_count?: number
      skipped_details?: Array<{
        row?: number
        task_title?: string
        assigned_to?: string
        department?: string
        job_role?: string
        reason?: string
      }>
    }>('/bulk-task/import', body)
  },
  generateTaskDetails: (prompt: string) =>
    webClient.post<Array<{
      task_description?: string
      repeat_once_in_every?: string
      repeat_until_date?: string
      observation_point?: string
      kras?: string
      kpis?: string
      task_type?: string
      skill_required?: string[]
    }>>('/gemini_chat', { prompt }),
}
