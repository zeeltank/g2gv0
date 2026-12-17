'use client'

import { CenterDepartmentFields, type CenterOption } from '../center-department-fields';
import React, { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { DatePicker } from '@/components/ui/date-picker';
import { toDateOnly, fromDateOnly } from '@/lib/date-only';
import { Select } from '@/components/ui/select';
import { RadioGroup, Radio } from '@/components/ui/radio-group';
import {
  AttendanceGrid,
  emptySchedule,
  scheduleFromEmployee,
} from '@/domain/organization/employee-directory-parts/attendance-grid';
import type { ScheduleEntry } from '@/services/organization/employee-directory';
import { User, MapPin, Building2, Clock, Wallet, AlertCircle, Loader2, SlidersHorizontal } from "lucide-react";
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section';
import { ManageFieldsLink } from '@/components/domain/fields/manage-fields-link';
import { useCustomFields } from '@/lib/fields/use-custom-fields';
import { validateAnswers } from '@/lib/fields/validate';
import { EMPLOYEE_NO_HELP_EDIT, EXPERIENCE_HELP, experienceError, experienceForSave, joinedDateHint } from '@/lib/organization/employee-record-fields';

interface PersonalInfoTabProps {
  employee: any;
  departments: any[];
  jobRoles: any[];
  userProfiles?: any[];
  employeesList?: any[];
  /** Active shifts from Shift Master, for the Shift picker. */
  shifts?: { id: number; name: string; start_time: string; end_time: string }[];
  /** Active centers of this institute (Centers screen). Empty hides the Center picker. */
  locations?: CenterOption[];
  onSave: (data: any) => Promise<void> | void;
}

/**
 * Which part of this sheet shows the organisation's own questions placed in each of the six places Field settings offers for an employee (`config/fields.php` > tbluser > sections).
 *
 * The Add wizard has six steps; this sheet has its own parts, and it keeps job role, employee number and joined date under Personal Details, so Employment maps there. Reporting & bank
 * maps to Reporting. Anything placed nowhere in particular is Additional Details, a part that exists only when something is placed there.
 */
const PART_OF_PLACE: Record<string, string> = {
  personal: 'personal',
  employment: 'personal',
  address: 'address',
  reporting_bank: 'reporting',
  attendance: 'attendance',
  additional: 'custom',
};

const partOf = (place: string | null | undefined): string => PART_OF_PLACE[place ?? 'additional'] ?? 'custom';

/** The code the server stores for a status (`1` active, `0` not), from whatever the screen holds: the code itself, or the word the Directory shows. */
function statusCode(value: unknown): string {
  const text = String(value ?? '1').trim().toLowerCase();
  return text === '0' || text === 'inactive' || text === 'disabled' ? '0' : '1';
}

export function PersonalInfoTab({ employee, departments, jobRoles, userProfiles = [], employeesList = [], shifts = [], locations = [], onSave }: PersonalInfoTabProps) {
  const [activeSection, setActiveSection] = useState('personal');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    name_suffix: '',
    first_name: '',
    middle_name: '',
    last_name: '',
    email: '',
    mobile: '',
    birthdate: '',
    gender: 'M',
    // The three facts the Employee Profile card reads from the Directory (QF13).
    employee_no: '',
    joined_date: '',
    total_experience: '',
    location_id: '',
    department_id: '',
    allocated_standards: '',
    user_profile_id: '',
    status: '1',
    address: '',
    address_2: '',
    city: '',
    state: '',
    pincode: '',
    reporting_manager_id: '',
    reporting_method: '',
    shift_id: '',
    bank_name: '',
    branch_name: '',
    account_no: '',
    ifsc_code: '',
    amount: '',
    transfer_type: '',
  });

  // The working week, hydrated from the employee's own columns below.
  const [schedule, setSchedule] = useState<ScheduleEntry[]>(emptySchedule());
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (employee) {
      const nameParts = (employee.full_name || '').split(' ');
      setFormData({
        name_suffix: employee.name_suffix || '',
        first_name: employee.first_name || nameParts[0] || '',
        middle_name: employee.middle_name || '',
        last_name: employee.last_name || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : ''),
        email: employee.email || '',
        mobile: employee.mobile || '',
        // A birthdate is three numbers, not an instant. The old
        // new Date(...).toISOString() round-trip shifted it by a day in any
        // negative-offset timezone - on a person's identity record.
        birthdate: toDateOnly(employee.birthdate),
        gender: employee.gender || 'M',
        employee_no: employee.employee_no || '',
        joined_date: toDateOnly(employee.joined_date),
        total_experience: employee.total_experience != null ? String(employee.total_experience) : '',
        location_id: String(employee.location_id || ''),
        department_id: String(employee.department_id || ''),
        allocated_standards: String(employee.allocated_standards || employee.jobrole_id || ''),
        user_profile_id: String(employee.user_profile_id || ''),
        // The Directory shows the word ("Active" / "Inactive") but the server takes the code, `0` or `1` (`in:0,1`): sending the word back refused EVERY save from this sheet
        // unless the person happened to touch the Status box (found 15 Dec 2026, while proving custom fields on Edit Employee).
        status: statusCode(employee.status),
        address: employee.address || '',
        address_2: employee.address_2 || '',
        city: employee.city || '',
        state: employee.state || '',
        pincode: employee.pincode || '',
        reporting_manager_id: String(employee.reporting_manager_id || ''),
        // `employee_name` was in this object and posted on every save, but no
        // input rendered it and tbluser has no such column - it was a dead key.
        reporting_method: employee.reporting_method || '',
        shift_id: String(employee.shift_id || ''),
        bank_name: employee.bank_name || '',
        branch_name: employee.branch_name || '',
        account_no: employee.account_no || employee.account || '',
        ifsc_code: employee.ifsc_code || employee.ifsc || '',
        amount: employee.amount || '',
        transfer_type: employee.transfer_type || '',
      });
      setSchedule(scheduleFromEmployee(employee));
    }
  }, [employee]);

  const handleChange = (field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  /*
   * The organisation's own questions about this employee (Platform Services > Field settings). They are loaded here, with the stored answers, and drawn on the part of this sheet their
   * place maps to (`partOf`), so one "Save changes" writes the profile and these together, in one request. Only the answers that were CHANGED are sent: an untouched answer is never
   * rewritten, and one this person may not see is never blanked.
   */
  const employeeId = Number(employee?.id ?? 0);
  const custom = useCustomFields({ entity: 'tbluser', surface: 'edit', recordId: employeeId > 0 ? employeeId : null, enabled: employeeId > 0 });
  // The questions of one part of this sheet, drawn where they were placed (nothing at all when there are none).
  const questionsOf = (part: string) => (
    <CustomFieldsSection
      entity="tbluser"
      surface="edit"
      recordId={employeeId}
      fields={custom.fields.filter((field) => partOf(field.section) === part)}
      values={custom.values}
      onChange={custom.setValues}
      errors={custom.errors}
      title={null}
    />
  );

  const sections = [
    { id: 'personal', label: 'Personal Details', icon: User },
    { id: 'address', label: 'Address', icon: MapPin },
    { id: 'reporting', label: 'Reporting', icon: Building2 },
    // Only when this organisation has actually placed something there. A permanent tab
    // over an empty panel would be clutter on every employee record in the
    // product, since most tenants define none.
    ...(custom.fields.some((field) => partOf(field.section) === 'custom')
      ? [{ id: 'custom', label: 'Additional Details', icon: SlidersHorizontal }]
      : []),
    { id: 'attendance', label: 'Attendance', icon: Clock },
    { id: 'deposit', label: 'Direct Deposit', icon: Wallet },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');
    // Optional, but when something is typed it must be a plain number of years (the server's own rule), so say so here instead of after a round trip.
    const experienceProblem = experienceError(formData.total_experience);
    if (experienceProblem) {
      setActiveSection('personal');
      setSaveError(experienceProblem);
      return;
    }
    // The organisation's own questions are checked here first, with the same rules the server applies, and the sheet goes to the part that holds the first one that is wrong.
    if (!custom.validate()) {
      const wrong = Object.keys(validateAnswers(custom.fields, custom.payload, 'edit').errors).map(Number);
      const first = custom.fields.find((field) => wrong.includes(field.id));
      if (first) setActiveSection(partOf(first.section));
      setSaveError('Some custom fields need attention.');
      return;
    }
    setIsSubmitting(true);
    try {
      // The center is sent ONLY when the person changed it. This form always carries the whole record, and a center this screen could not read (an older
      // backend, a row loaded before centers) must never be saved back as "no center".
      const { location_id: chosenCenter, total_experience: typedExperience, ...rest } = formData;
      // Experience is sent only when it was loaded or typed: this form carries the whole record, so a box that is empty merely because nothing was loaded must not erase the stored value.
      const experience = experienceForSave(employee?.total_experience, typedExperience);
      const centerChanged = chosenCenter !== String(employee?.location_id || '');
      // The organisation's own fields travel WITH the profile: the server checks every answer before the employee is touched (a refused answer means nothing is saved) and stores them
      // with it, in one request. An answer that is what is already stored is set aside there, so the whole map can be sent.
      const answers = employeeId > 0 && Object.keys(custom.payload).length > 0 ? { custom_fields: custom.payload } : {};
      await onSave({ ...rest, ...(experience !== undefined ? { total_experience: experience } : {}), ...(centerChanged ? { location_id: chosenCenter } : {}), schedule, ...answers });

    } catch (cause) {
      /*
       * A failed save has to LOOK failed.
       *
       * There was no catch here at all, only a finally, so when the endpoint
       * returned 405 - which it did on every single save, because the client
       * posted to a route that does not exist - the rejection became an
       * unhandled promise, the spinner stopped, and the button went back to
       * "Save Changes" exactly as if it had worked.
       */
      // A refusal of one of the organisation's own fields comes back as `custom_fields.<id>`: put each sentence beside its field and open the part of this sheet the first one is on.
      const applied = custom.applyServerErrors(cause instanceof Error ? cause : null);
      const first = applied.first !== null ? custom.fields.find((field) => field.id === applied.first) : undefined;
      if (first) setActiveSection(partOf(first.section));
      setSaveError(cause instanceof Error ? cause.message : 'Could not save the changes.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col md:flex-row gap-6 h-full relative animate-in fade-in slide-in-from-right-4 duration-500">
      {/* Sidebar navigation for sub-sections */}
      <div className="w-full md:w-48 shrink-0 flex flex-row md:flex-col gap-2 overflow-x-auto pb-2 border-b md:border-b-0 md:border-r border-border/50 pr-4">
        {sections.map((sec) => {
          const Icon = sec.icon;
          const isActive = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveSection(sec.id)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-all whitespace-nowrap cursor-pointer ${
                isActive 
                  ? 'bg-primary text-primary-foreground font-medium shadow-sm' 
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <Icon className="w-4 h-4" />
              {sec.label}
            </button>
          );
        })}
      </div>

      {/* Main Form Content */}
      <div className="flex-1 overflow-y-auto pr-2 pb-20">
        <form onSubmit={handleSubmit} className="space-y-6">
          {custom.canManage ? <ManageFieldsLink entity="tbluser" surface="edit" /> : null}

          {activeSection === 'personal' && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-foreground border-b pb-2">Personal Information</h3>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label>Suffix</Label>
                  <Select 
                    aria-label="Suffix"
                    value={formData.name_suffix}
                    onChange={(val) => handleChange('name_suffix', val)}
                    options={[{label: 'Mr.', value: 'Mr.'}, {label: 'Mrs.', value: 'Mrs.'}, {label: 'Ms.', value: 'Ms.'}, {label: 'Dr.', value: 'Dr.'}]} 
                    placeholder="Select" 
                  />
                </div>
                <div className="space-y-2">
                  <Label>First Name</Label>
                  <Input value={formData.first_name} onChange={(e) => handleChange('first_name', e.target.value)} placeholder="First Name" required />
                </div>
                <div className="space-y-2">
                  <Label>Middle Name</Label>
                  <Input value={formData.middle_name} onChange={(e) => handleChange('middle_name', e.target.value)} placeholder="Middle Name" />
                </div>
                
                <div className="space-y-2">
                  <Label>Last Name</Label>
                  <Input value={formData.last_name} onChange={(e) => handleChange('last_name', e.target.value)} placeholder="Last Name" required />
                </div>
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input type="email" value={formData.email} onChange={(e) => handleChange('email', e.target.value)} placeholder="Email Address" required />
                </div>
                
                <div className="space-y-2">
                  <Label>Birthdate</Label>
                  <DatePicker 
                    value={fromDateOnly(formData.birthdate)}
                    onChange={(d) => handleChange('birthdate', toDateOnly(d))}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Mobile</Label>
                  <Input type="tel" value={formData.mobile} onChange={(e) => handleChange('mobile', e.target.value)} placeholder="Mobile Number" />
                </div>

                <CenterDepartmentFields
                  locations={locations}
                  departments={(departments ?? []).map((d: any) => ({
                    id: Number(d.id || d),
                    name: d.department || d.name || String(d),
                    location_id: d.location_id ?? null,
                  }))}
                  center={formData.location_id}
                  department={formData.department_id}
                  onCenterChange={(val) => handleChange('location_id', val)}
                  onDepartmentChange={(val) => handleChange('department_id', val)}
                  allowNoCenter
                />

                <div className="space-y-2">
                  <Label>Job Role</Label>
                  <Select 
                    aria-label="Job Role"
                    value={formData.allocated_standards}
                    onChange={(val) => handleChange('allocated_standards', val)}
                    placeholder="Select Job Role"
                    options={jobRoles?.map((r: any) => ({
                      label: r.jobrole || r.name || String(r), 
                      value: String(r.id || r)
                    })) || []} 
                  />
                </div>

                <div className="space-y-2">
                  <Label>Employee Number</Label>
                  <Input value={formData.employee_no} onChange={(e) => handleChange('employee_no', e.target.value)} placeholder="e.g. EMP014" />
                  <p className="text-xs text-muted-foreground">{EMPLOYEE_NO_HELP_EDIT}</p>
                </div>

                <div className="space-y-2">
                  <Label>Joined Date</Label>
                  <DatePicker
                    value={fromDateOnly(formData.joined_date)}
                    onChange={(d) => handleChange('joined_date', toDateOnly(d))}
                  />
                  {joinedDateHint(formData.joined_date) && <p className="text-xs text-muted-foreground">{joinedDateHint(formData.joined_date)}</p>}
                </div>

                <div className="space-y-2">
                  <Label>Experience (years)</Label>
                  <Input
                    value={formData.total_experience}
                    inputMode="decimal"
                    onChange={(e) => handleChange('total_experience', e.target.value)}
                    placeholder="e.g. 5 or 2.5"
                    aria-invalid={Boolean(experienceError(formData.total_experience))}
                  />
                  <p className={experienceError(formData.total_experience) ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>{experienceError(formData.total_experience) ?? EXPERIENCE_HELP}</p>
                </div>

                <div className="space-y-2">
                  <Label>Gender</Label>
                  <RadioGroup 
                    className="flex flex-row gap-4 h-10 items-center" 
                    value={formData.gender === 'F' ? 'F' : 'M'}
                    onValueChange={(val) => handleChange('gender', val)}
                  >
                    <Radio value="M" label="Male" />
                    <Radio value="F" label="Female" />
                  </RadioGroup>
                </div>

                <div className="space-y-2">
                  <Label>User Profile Role</Label>
                  <Select 
                    aria-label="User Profile Role"
                    value={formData.user_profile_id}
                    onChange={(val) => handleChange('user_profile_id', val)}
                    placeholder="Select User Profile" 
                    options={userProfiles?.map((p: any) => ({
                      label: p.name || String(p),
                      value: String(p.id || p)
                    })) || []} 
                  />
                </div>

                <div className="space-y-2">
                  <Label>Status</Label>
                  <Select 
                    aria-label="Status"
                    placeholder="Status"
                    value={formData.status === '1' || formData.status === 'Active' ? '1' : '0'}
                    onChange={(val) => handleChange('status', val)}
                    options={[
                      {label: "Active", value: "1"},
                      {label: "Inactive", value: "0"}
                    ]}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Shift</Label>
                  <Select
                    aria-label="Shift"
                    placeholder="Select Shift"
                    value={formData.shift_id}
                    onChange={(val) => handleChange('shift_id', val)}
                    options={[
                      { label: 'No shift', value: '' },
                      ...shifts.map((s: any) => ({
                        label: `${s.name} (${s.start_time}–${s.end_time})`,
                        value: String(s.id),
                      })),
                      // A shift since set to Inactive is not in the picker list, but
                      // the employee is still on it. Without this the select would show
                      // empty and saving would quietly clear it.
                      ...(formData.shift_id && !shifts.some((s) => String(s.id) === formData.shift_id)
                        ? [{ label: `${employee?.shift_name || 'Current shift'} (inactive)`, value: formData.shift_id }]
                        : []),
                    ]}
                  />
                </div>
              </div>
              {questionsOf('personal')}
            </div>
          )}

          {activeSection === 'address' && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-foreground border-b pb-2">Address Details</h3>
              <div className="grid grid-cols-1 gap-4">
                <div className="space-y-2">
                  <Label>Street Address</Label>
                  <Input value={formData.address} onChange={(e) => handleChange('address', e.target.value)} placeholder="123 Main St" />
                </div>
                <div className="space-y-2">
                  <Label>Address Line 2</Label>
                  <Input value={formData.address_2} onChange={(e) => handleChange('address_2', e.target.value)} placeholder="Apt, Suite, Bldg" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label>City</Label>
                    <Input value={formData.city} onChange={(e) => handleChange('city', e.target.value)} placeholder="City" />
                  </div>
                  <div className="space-y-2">
                    <Label>State</Label>
                    <Input value={formData.state} onChange={(e) => handleChange('state', e.target.value)} placeholder="State" />
                  </div>
                  <div className="space-y-2">
                    <Label>Pincode</Label>
                    <Input value={formData.pincode} onChange={(e) => handleChange('pincode', e.target.value)} placeholder="Pincode" />
                  </div>
                </div>
              </div>
              {questionsOf('address')}
            </div>
          )}

          {activeSection === 'reporting' && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-foreground border-b pb-2">Reporting Structure</h3>
              <p className="text-sm text-muted-foreground">Assign managers and reporting methods here.</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  {/*
                    * Writes `reporting_manager_id`, not `supervisor_opt`.
                    * This picker always sent a real user id and it landed in a
                    * VARCHAR whose data is the string "Subordinate" - while leave
                    * approvals, approval routing and the reporting_coverage gate
                    * all read reporting_manager_id, which nothing wrote.
                    */}
                  <Label>Reporting Manager</Label>
                  <Select 
                    aria-label="Reporting Manager"
                    value={formData.reporting_manager_id}
                    onChange={(val) => handleChange('reporting_manager_id', val)}
                    placeholder="Select Manager" 
                    options={employeesList?.map((emp: any) => ({
                      label: `${emp.first_name || ''} ${emp.last_name || ''}`.trim() || emp.full_name || emp.user_name || String(emp.id),
                      value: String(emp.id)
                    })) || []} 
                  />
                </div>
                <div className="space-y-2 col-span-full">
                  <Label>Reporting Method</Label>
                  <Input value={formData.reporting_method} onChange={(e) => handleChange('reporting_method', e.target.value)} placeholder="Reporting Method (e.g., Direct, Matrix)" />
                </div>
              </div>
              {questionsOf('reporting')}
            </div>
          )}

          {/*
            Questions placed under "Additional details" in Field settings. The answers are held by the hook above, not by this part, so what was typed here is kept when another part is opened
            and opened again; this part exists in the list only when something is placed here.
          */}
          {activeSection === 'custom' && (
            <div className="space-y-4">
              <h3 className="border-b pb-2 text-lg font-semibold text-foreground">Additional Details</h3>
              {questionsOf('custom')}
            </div>
          )}

          {activeSection === 'attendance' && (
            <div className="space-y-4">
              <h3 className="border-b pb-2 text-lg font-semibold text-foreground">Attendance &amp; Schedule</h3>
              {/*
                * The employee's real week, read from and written to their own
                * monday..sunday and <day>_in_date/_out_date columns.
                *
                * What was here before was painted: six checkboxes with
                * `defaultChecked` for Mon-Fri and five TimePickers hardcoded to
                * 09:00/18:00, none of them bound to formData and none of them
                * saved. Every employee therefore appeared to work Mon-Fri
                * 09:00-18:00 - including the 202 people whose Saturday hours
                * differ, and anyone whose real start time is 08:00 or 10:30.
                */}
              <AttendanceGrid value={schedule} onChange={setSchedule} />
              {questionsOf('attendance')}
            </div>
          )}

          {activeSection === 'deposit' && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-foreground border-b pb-2">Direct Deposit</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Bank Name</Label>
                  <Input value={formData.bank_name} onChange={(e) => handleChange('bank_name', e.target.value)} placeholder="Bank Name" />
                </div>
                <div className="space-y-2">
                  <Label>Branch Name</Label>
                  <Input value={formData.branch_name} onChange={(e) => handleChange('branch_name', e.target.value)} placeholder="Branch Name" />
                </div>
                <div className="space-y-2">
                  <Label>Account Number</Label>
                  <Input value={formData.account_no} onChange={(e) => handleChange('account_no', e.target.value)} placeholder="Account No" />
                </div>
                <div className="space-y-2">
                  <Label>IFSC Code</Label>
                  <Input value={formData.ifsc_code} onChange={(e) => handleChange('ifsc_code', e.target.value)} placeholder="IFSC Code" />
                </div>
                <div className="space-y-2">
                  <Label>Amount</Label>
                  <Input type="number" value={formData.amount} onChange={(e) => handleChange('amount', e.target.value)} placeholder="0.00" />
                </div>
                <div className="space-y-2">
                  <Label>Transfer Type</Label>
                  <Select 
                    aria-label="Transfer Type"
                    value={formData.transfer_type}
                    onChange={(val) => handleChange('transfer_type', val)}
                    placeholder="Select Type"
                    options={[
                      {label: "Fixed Amount", value: "Fixed"},
                      {label: "Percentage", value: "Percentage"}
                    ]} 
                  />
                </div>
              </div>
            </div>
          )}

          {saveError && (
            <p className="mt-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              {saveError}
            </p>
          )}

          {/* Action Footer */}
          <div className="pt-6 border-t flex items-center justify-between z-10">
            <p className="text-xs text-muted-foreground hidden sm:flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 text-primary" /> Review all details carefully before saving changes.
            </p>
            <div className="flex gap-3 w-full sm:w-auto">
              <Button type="submit" disabled={isSubmitting} className="flex-1 sm:flex-none">
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  'Save Changes'
                )}
              </Button>
            </div>
          </div>

        </form>
      </div>
    </div>
  );
}
