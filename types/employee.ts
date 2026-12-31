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
  /** True for a person who has left (the list shows them only when asked to). */
  is_former?: boolean;
  /** The day they left (their last working day), "YYYY-MM-DD". */
  last_working_day?: string | null;
  /** The step of the grade ladder the person holds (a code) and its words ("G2"). Sent to HR and administrators only, and only when the organisation has a ladder. The words are NOT the `grade` a save sends (that is a code). */
  grade_code?: string | null;
  grade_words?: string | null;
}
