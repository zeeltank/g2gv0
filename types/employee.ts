/**
 * The employee as the directory list and the detail drawer use it.
 *
 * Two kinds of field live here on purpose:
 *
 *   - display strings (`full_name`, `department_name`, `jobRole`, `status`)
 *     which the table renders directly, and
 *   - the real foreign keys (`department_id`, `jobrole_id`, `user_profile_id`)
 *     which the drawer needs in order to save anything.
 *
 * The ids used to be absent entirely, which is why the filters compared
 * department names as strings and why the drawer could not pre-select the
 * employee's own department in a picker.
 */
export interface Employee {
  id: number | string;
  full_name: string;
  email: string;
  mobile: string;
  department_name: string;
  jobRole: string;
  designation: string;
  address: string;
  image: string;
  occupation: string;
  /** Display form: 'Active' | 'Inactive'. See `status_code` for the stored value. */
  status: string;
  lastActivity: string;
  join_Date: string;
  profile_name: string;
  skills: any[]; // Array of skill objects

  /** The stored tbluser.status - 1 active, 0 suspended. */
  status_code: number;
  department_id: number | null;
  jobrole_id: number | null;
  user_profile_id: number | null;
  employee_no: string | null;
  reporting_manager_id?: number | null;
  shift_id?: number | null;
  shift_name?: string | null;
  /** The center this person works at; null until one is assigned. */
  location_id?: number | null;
  location_name?: string | null;
  /** The days this person does not work each week, as three-letter names in week order (["Sat","Sun"]); null when the server cannot say. */
  weekly_off?: string[] | null;
  /** True when this person has no schedule, so Sunday is counted for them by default, the way payroll counts it. */
  weekly_off_is_default?: boolean;
  /** True for an ex-employee of either kind: deactivated, or their last working day has passed (the list shows them on the Ex-employees tab). */
  is_former?: boolean;
  /** The day they left (their last working day), "YYYY-MM-DD"; null for a person who was deactivated and has no leaving date. */
  last_working_day?: string | null;
  /** `left`: the last working day has passed. `inactive`: deactivated, no leaving date passed. Only on ex-employees; absent on an older server. */
  former_reason?: string | null;
  /** `login_off`: cannot sign in. `payslips_only`: can still open their own payslips and documents. Only on ex-employees; absent on an older server. */
  access?: string | null;
  /** With `payslips_only`: the last day they can sign in, "YYYY-MM-DD". */
  access_until?: string | null;
  /** What the exit case says, as stored (resignation, voluntary, involuntary, termination, retirement...). */
  exit_type?: string | null;
  /** The person's open or closed exit case (not a withdrawn one). */
  exit_case_id?: number | null;
}
