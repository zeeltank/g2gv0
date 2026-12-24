'use client'

import type { ReactNode } from 'react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Globe, Mail, Pencil, Phone, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { SectionCard, AccessDenied } from './components'
import { getAccess, roleLabel, type Role } from '@/lib/gtg-roles'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import {
  organizationService,
  type LaravelOrgDetail,
  type OrganizationIdentity,
} from '@/services/organization'
import { employeeRecordService, type DialCodeOption } from '@/services/organization/employee-record'
import {
  countryName,
  phoneDisplay,
  profileSavePayload,
  readAddress,
  readPhone,
  type ProfileAddressSource,
  type ProfileFormValues,
} from './organization-profile-model'
import { SisterCompanyCard } from './sister-company-card'
import { SisterCompanyDialog, type SisterRecord, type SisterSave } from './sister-company-dialog'

const LazyOrganizationInformationEditPanel = lazy(() =>
  import('@/domain/organization/organization-information-edit-panel').then((module) => ({
    default: module.OrganizationInformationEditPanel,
  })),
)

/**
 * The profile as the server sends it. The service's own type does not name `registered_address_parts` (the address in six parts) yet, so it is added here, locally.
 */
type OrgRecord = LaravelOrgDetail & ProfileAddressSource

/**
 * A label over its value. The label is written in sentence case in muted text: the shared `ReadField` draws every label in capitals with wide tracking, which this screen's
 * design rules do not allow, so the screen draws its own.
 */
function ViewReadField({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium text-foreground">{value || '—'}</dd>
    </div>
  )
}

/**
 * The organisation, from the organisation's own record. Nothing invented.
 *
 * ── WHAT THIS USED TO DO ────────────────────────────────────────────────────
 *
 * Every field fell back to the `ORG_PROFILE` fixture — "GapstoGrowth
 * Technologies", CIN-U72900KA2014PTC076543, a Bengaluru address, 1,284
 * employees — so a blank field rendered another company's data as though it
 * were this one's. It was per FIELD, which is the dangerous part: dev tenant
 * `xyz` has six fields filled and nine blank, so that screen showed its own
 * name and email beside a different company's registration number, industry,
 * address and headcount, with nothing to tell them apart.
 *
 * Blank now stays blank. `ViewReadField` renders an em dash for an empty value, and
 * the screen says plainly when the profile has not been filled in.
 *
 * `fax` and `founded` are gone entirely rather than blanked: `org_details` has
 * no such columns, so those two fields could ONLY ever have shown the fixture.
 *
 * ── THE ADDRESS AND THE PHONE ───────────────────────────────────────────────
 *
 * The address used to be cut at its commas and handed out BY POSITION (line 1, line 2,
 * city, state, postal code, country), so an address with no second line showed "Adajan
 * Patiya" as the City, "Surat" as the State and "Gujarat" as the Postal code. It is now
 * read from the six parts the server returns, and never cut here.
 *
 * The phone was `${country_code} ${mobile_no}`: a number that still carried its own
 * "+91" printed it twice, and an empty one printed "+91" alone. It is the code and the
 * digits now, and nothing at all when there are no digits.
 */
function mapOrgProfile(data?: OrgRecord, dials: readonly string[] = []) {
  const employeeCount = Number(data?.employee_count)

  return {
    name: data?.legal_name ?? '',
    code: data?.cin ?? '',
    registrationNumber: data?.cin ?? '',
    industry: data?.industry ?? '',
    /*
     * A REAL COLUMN NOW, not the constant 'Private Limited'.
     *
     * That constant rendered as a badge at the top of this page for every tenant
     * on the platform - twelve organisations all asserted to be Private Limited -
     * while the edit panel offered a dropdown whose value was discarded on save.
     * Blank means "not stated", which is honest; it does not mean Private Limited.
     */
    organizationType: data?.organization_type ?? '',
    udyamNumber: data?.udyam_registration_no ?? '',
    website: data?.website ?? '',
    email: data?.email ?? '',
    phone: phoneDisplay(data?.mobile_no, data?.country_code, dials),
    address: readAddress(data),
    totalEmployees: Number.isFinite(employeeCount) && employeeCount > 0 ? employeeCount : null,
  }
}

/**
 * Has anybody actually filled this profile in?
 *
 * Signup records a legal name, an email and a phone number and nothing else, so
 * "we have a row" is not the same as "the profile is set up". The identity
 * fields below are the ones a person has to enter deliberately.
 */
function isProfileIncomplete(org: ReturnType<typeof mapOrgProfile>) {
  return !org.registrationNumber || !org.industry || !org.address.line1
}

/** What a profile that is not complete still lacks, in the words of the form. */
function missingFrom(org: ReturnType<typeof mapOrgProfile>) {
  return [
    !org.registrationNumber ? 'registration number' : '',
    !org.industry ? 'industry' : '',
    !org.address.line1 ? 'registered address' : '',
  ].filter(Boolean)
}

/**
 * @param role Whose access to render as. OPTIONAL, and it must stay optional.
 *
 * ── WHY THIS DEFAULTS TO THE SIGNED-IN USER ─────────────────────────────────
 *
 * This was a REQUIRED prop, and the only caller that ever passed it was the
 * developer showcase page. The real mount — GtgAppShell, via the content map —
 * renders `<ContentComponent />` with no props at all, so `role` arrived
 * `undefined`, `getAccess()` fell through to its `?? 'none'` default, and this
 * screen returned "Access Restricted" to EVERY user including the
 * administrator. The same was true of DepartmentList.
 *
 * Nothing caught it: `use-content-map-utils.ts` types a lazy screen as
 * `ComponentType<any>`, which erases required props, so `tsc` and `next build`
 * both passed while two finished screens were unreachable in the browser.
 *
 * The role was available the whole time — `useAuth()` is called on the very
 * next line. It is read from there now, and the prop survives only so the
 * showcase can preview the screen as somebody else.
 */
export function OrganizationInformation({ role }: { role?: Role }) {
  const { user } = useAuth()
  // An explicit prop wins (the showcase previews other roles); otherwise this is
  // the signed-in person, which is what every real mount means.
  const effectiveRole = role ?? user?.role
  const access = effectiveRole ? getAccess('organization-information', effectiveRole) : 'none'
  const [editing, setEditing] = useState(false)
  const [orgData, setOrgData] = useState<OrgRecord>()
  /**
   * The organisation's identity, from `school_setup` rather than `org_details`.
   *
   * Separate state from `orgData` because the two have different lifetimes: every
   * tenant has an identity, and only four of twelve live organisations have a
   * statutory record. Folding them together would make "no CIN yet" look like
   * "no organisation".
   */
  const [identity, setIdentity] = useState<OrganizationIdentity>()
  /** Set when the stored logo will not load, so the monogram takes over. */
  const [logoBroken, setLogoBroken] = useState(false)
  /*
   * The dropdown options, from the server rather than hardcoded in this file.
   *
   * Industries come from `s_industries` via an endpoint that has existed the
   * whole time with no caller; the legal forms come back with the profile
   * itself. Both default to empty and the edit panel prepends whatever is
   * currently stored, so a slow or failed fetch narrows the choice rather than
   * losing the value.
   */
  const [industries, setIndustries] = useState<string[]>([])
  const [organisationTypes, setOrganisationTypes] = useState<string[]>([])
  /** The calling codes for the phone number, India first. Empty until they arrive, or when they cannot be read: the code that is stored stays the only choice then. */
  const [dialCodes, setDialCodes] = useState<DialCodeOption[]>([])
  /** The sister company dialog: closed (null), adding (`sister: null`) or changing one of them. */
  const [sisterDialog, setSisterDialog] = useState<{ sister: SisterRecord | null } | null>(null)
  const [sisterBusy, setSisterBusy] = useState(false)
  /** Why the last save in the dialog was refused, in the server's words. */
  const [sisterError, setSisterError] = useState<string | null>(null)
  /** What the last add, change or removal said. It is drawn inside the Sister companies card, where the person is looking, and not at the top of a long page. */
  const [sisterNotice, setSisterNotice] = useState<{ refused: boolean; text: string } | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [notice, setNotice] = useState('')
  /** A profile Save that is on its way, and why the last one was refused (the edit form shows it beside its Save button). */
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const context = useMemo(() => getLaravelContext(user), [user])
  const { confirm, confirmDialog } = useConfirm()

  const loadOrganization = useCallback((activeRef: { active: boolean }) => {
    setIsLoading(true)
    organizationService.getOrganizationProfile(context)
      .then((response) => {
        if (!activeRef.active) return

        setOrgData(response.org_data?.[0])
        setIdentity(response.identity)
        setOrganisationTypes(response.organisation_types ?? [])

        /*
         * The industry taxonomy, fetched once. Failures are swallowed to an empty
         * list on purpose: the edit panel prepends whatever is currently stored,
         * so a failed fetch narrows the dropdown to the present value rather than
         * blocking the screen or losing it.
         */
        organizationService
          .getIndustries(context)
          .then((industryResponse) => {
            if (!activeRef.active) return

            setIndustries(
              (industryResponse.data ?? [])
                .map((row) => (row.industries ?? '').trim())
                .filter(Boolean)
                .sort((a, b) => a.localeCompare(b)),
            )
          })
          .catch(() => {})
        // The calling codes, fetched once and left empty on a failure for the same reason.
        employeeRecordService
          .options(context)
          .then((optionsResponse) => {
            if (!activeRef.active) return

            setDialCodes(Array.isArray(optionsResponse.data?.dial_codes) ? optionsResponse.data.dial_codes : [])
          })
          .catch(() => {})
        // A newly loaded logo deserves a fresh attempt; without this, one failed
        // load would keep the monogram for the rest of the session.
        setLogoBroken(false)
      })
      .catch((error: Error) => {
        if (activeRef.active) setNotice(error.message)
      })
      .finally(() => {
        if (activeRef.active) setIsLoading(false)
      })
  }, [context])

  useEffect(() => {
    const activeRef = { active: true }
    queueMicrotask(() => loadOrganization(activeRef))
    return () => {
      activeRef.active = false
    }
  }, [loadOrganization])

  if (access === 'none') {
    return <AccessDenied role={effectiveRole ? roleLabel(effectiveRole) : ''} />
  }

  const dialValues = dialCodes.map((row) => row.dial_code)
  const org = mapOrgProfile(orgData, dialValues)
  const phone = readPhone(orgData?.mobile_no, orgData?.country_code, dialValues)
  const editData = {
    id: orgData?.id,
    organizationName: org.name,
    organizationCode: org.code,
    organizationType: org.organizationType,
    businessType: '',
    industryType: org.industry,
    // establishedDate stays '' and is no longer read: org_details has no
    // founded column, so the panel's "Founded" field could only ever show
    // 'Pending'. The field was removed rather than left blank.
    establishedDate: '',
    registrationNo: org.registrationNumber,
    gstNo: orgData?.gstin ?? '',
    panNo: orgData?.pan ?? '',
    udyamNumber: orgData?.udyam_registration_no ?? '',
    website: org.website,
    email: org.email,
    // The number WITHOUT its code, and the code on its own: the form shows them in two boxes.
    phone: phone.number,
    phoneCountryCode: phone.dial,
    addressLine1: org.address.line1,
    addressLine2: org.address.line2,
    country: org.address.countryCode,
    state: org.address.state,
    city: org.address.city,
    postalCode: org.address.postalCode,
    brandName: org.name,
    tagline: '',
    brandDescription: '',
    timeZone: '',
    currency: '',
    financialYear: '',
    dateFormat: '',
    language: '',
    numberFormat: '',
    workingDays: (orgData?.work_week ?? '').split(',').filter(Boolean),
    status: 'Active' as const,
    // The panel rendered the literal string "Pending" here while this value was
    // already sitting two lines up, mapped and ready.
    totalEmployees: org.totalEmployees,
  }

  /** Read the profile again, so the screen shows what the server holds (including the sister companies it lists). */
  async function reloadProfile() {
    const refreshed = await organizationService.getOrganizationProfile(context)
    setOrgData(refreshed.org_data?.[0])
    setIdentity(refreshed.identity)
    setLogoBroken(false)
  }

  /**
   * Save the profile. The request is built by `profileSavePayload`: the six address parts, the number and its code, and NO list of sister companies. A sister company is added,
   * changed and removed on its own, one at a time (below), so nothing here can replace them or erase what a card does not show.
   */
  async function saveOrganization(data: ProfileFormValues) {
    setSaving(true)
    setSaveError(null)
    try {
      await organizationService.saveOrganizationProfile(context, profileSavePayload(data))
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'The profile could not be saved.')
      setSaving(false)
      return
    }
    try {
      await reloadProfile()
      setNotice('Profile saved.')
    } catch {
      setNotice('Profile saved. It could not be read again: reload the page to see it.')
    }
    setSaving(false)
    setEditing(false)
  }

  /**
   * What an add, a change or a removal says once the server has answered: the list is read again, so a card is what the server holds and not what this screen guessed.
   * A list that cannot be read again is said so, and the screen keeps the old one.
   */
  async function sisterDone(text: string) {
    try {
      await reloadProfile()
      setSisterNotice({ refused: false, text })
    } catch {
      setSisterNotice({ refused: false, text: `${text} The list could not be read again: reload the page to see it.` })
    }
  }

  /** Add one sister company, or save the changes to the one the dialog was opened on. The dialog stays open, with the reason, when the server refuses. */
  const saveSister: SisterSave = async (input, logo) => {
    const target = sisterDialog?.sister ?? null
    setSisterBusy(true)
    setSisterError(null)
    try {
      if (target) {
        await employeeRecordService.sisterCompanies.update(context, Number(target.id), input, { logo: logo.file, removeLogo: logo.remove })
      } else {
        await employeeRecordService.sisterCompanies.add(context, input, logo.file)
      }
    } catch (error) {
      setSisterError(error instanceof Error ? error.message : 'The sister company could not be saved.')
      setSisterBusy(false)
      return
    }
    setSisterDialog(null)
    setSisterBusy(false)
    await sisterDone(`${input.legal_name} ${target ? 'saved' : 'added'}.`)
  }

  /** Ask once, then remove. When the server refuses (something still refers to the company) its sentence, which names what, is shown in the card. */
  async function removeSister(sister: SisterRecord) {
    const name = (sister.legal_name ?? '').trim() || 'this sister company'
    const sure = await confirm({
      title: `Remove ${name}?`,
      description: 'It will no longer be listed as a sister company. This cannot be undone.',
      confirmLabel: 'Remove',
    })
    if (!sure) return

    setSisterNotice(null)
    try {
      await employeeRecordService.sisterCompanies.remove(context, Number(sister.id))
    } catch (error) {
      setSisterNotice({ refused: true, text: error instanceof Error ? error.message : `${name} could not be removed.` })
      return
    }
    await sisterDone(`${name} removed.`)
  }

  if (editing) {
    return (
      <Suspense fallback={<div className="h-[960px] rounded-2xl bg-muted/30" />}>
        {/*
          `storedLogoUrl` reads `identity` directly rather than the view's
          `logoUrl`: that one is suppressed by `logoBroken`, which describes the
          image on the page behind this panel and says nothing about what the
          editor should show.
        */}
        <LazyOrganizationInformationEditPanel
          data={editData}
          industries={industries}
          organisationTypes={organisationTypes}
          storedLogoUrl={identity?.logo_url ?? null}
          dialCodes={dialCodes}
          saving={saving}
          saveError={saveError}
          onCancel={() => {
            setSaveError(null)
            setEditing(false)
          }}
          onSave={saveOrganization}
        />
      </Suspense>
    )
  }

  const canEdit = access === 'full'
  /** A sister company hangs off the profile's own record, so there is nothing to add one to until the profile has been saved once. */
  const canAddSister = canEdit && Boolean(orgData?.id)
  /*
   * `identity` comes from `school_setup`, which has a row for every tenant, and
   * falls back to `org_details.logo` server-side. Reading it from `org_details`
   * here instead would show nothing for the eight of twelve live organisations
   * that have no statutory record yet.
   */
  const logoUrl = logoBroken ? null : (identity?.logo_url ?? null)

  const sisters: SisterRecord[] = orgData?.sistersOrg ?? orgData?.sisters_org ?? []
  // Up to three initials from the organisation's own name.
  const initials = org.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')
  const missing = missingFrom(org)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {org.organizationType && <Badge variant="outline">{org.organizationType}</Badge>}
          {access === 'view' && <Badge variant="outline">View only</Badge>}
        </div>
        {canEdit && (
          <Button onClick={() => setEditing(true)}>
            <Pencil className="size-4" aria-hidden="true" />
            Edit information
          </Button>
        )}
      </div>
      {(isLoading || notice) && (
        <div role="status" className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
          {isLoading ? 'Loading profile…' : notice}
        </div>
      )}

      {/*
        * ── SAY WHEN THE PROFILE IS NOT SET UP ──────────────────────────────
        *
        * There was no such state, because there could not be: every blank field
        * was filled from a fixture, so an untouched profile looked complete and
        * belonged to somebody else. Now that blanks stay blank, the screen has
        * to say what the blanks mean - in one line, with the one thing to do.
        */}
      {!isLoading && isProfileIncomplete(org) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/5 px-4 py-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium text-foreground">The profile is not complete</span>
            <span className="text-xs text-muted-foreground">Still missing: {missing.join(', ')}.</span>
          </div>
          {canEdit && (
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="size-4" aria-hidden="true" />
              Complete the profile
            </Button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <SectionCard title="Company logo" className="lg:col-span-1">
          <div className="flex flex-col items-center gap-4">
            {/*
              ══════════════════════════════════════════════════════════════════
              THE LOGO, WHICH WAS UPLOADED AND THEN NEVER SHOWN
              ══════════════════════════════════════════════════════════════════

              This card was titled "Company Logo" and rendered a monogram — no
              `<img>` anywhere on the screen. An organisation could upload its logo,
              the file reached the object store, the filename was written to two
              database columns, and the only place it was ever read was a PDF
              certificate. So every customer saw a coloured square of initials on a
              card promising their logo.

              The monogram is still the fallback, and a good one: it is derived from
              the organisation's OWN name, so it is never another company's mark.
              (It used to be the literal string "GTG" for all twelve tenants.)
            */}
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={`${org.name} logo`}
                className="size-28 rounded-2xl bg-card object-contain shadow-md"
                /*
                 * A broken URL falls back to the monogram rather than leaving the
                 * browser's broken-image icon on a customer's profile page. The
                 * file lives on an object store this app does not control, so a
                 * missing object is a real possibility, not a hypothetical.
                 */
                onError={() => setLogoBroken(true)}
              />
            ) : (
              <div
                className="flex size-28 items-center justify-center rounded-2xl bg-primary text-3xl font-semibold text-primary-foreground shadow-md"
                aria-hidden="true"
              >
                {initials || '—'}
              </div>
            )}
            <div className="flex w-full flex-col gap-3 pt-2">
              {/*
                * "Founded" is gone. org_details has no such column, so that
                * field could only ever have shown the fixture's date.
                */}
              {/*
                COUNTED BY THE SERVER, not read from a typed band.
                `identity.employee_count` is the same definition four other
                controllers use - active, not deleted - so this agrees with the
                dashboard instead of contradicting it.
              */}
              <ViewReadField
                label="Total employees"
                value={
                  identity?.employee_count === undefined || identity?.employee_count === null
                    ? ''
                    : identity.employee_count.toLocaleString()
                }
              />
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="Company details"
          description="Core registration and identity information."
          className="lg:col-span-2"
        >
          <dl className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
            <ViewReadField label="Company name" value={org.name} />
            {/*
              "Company Code" is gone, and that is a fix rather than a removal.
              It and "Registration Number" were BOTH bound to `org_details.cin`,
              so the screen showed one value under two labels and editing either
              overwrote the other. CIN is the registration number; there was never
              a second thing to show.
            */}
            <ViewReadField label="Registration number (CIN)" value={org.registrationNumber} />
            {/*
              GSTIN and PAN were stored, validated and round-tripped through the
              edit panel - and rendered NOWHERE. An organisation could not see its
              own tax numbers on its own profile.
            */}
            <ViewReadField label="GSTIN" value={orgData?.gstin ?? ''} />
            <ViewReadField label="PAN" value={orgData?.pan ?? ''} />
            <ViewReadField label="Udyam registration" value={orgData?.udyam_registration_no ?? ''} />
            <ViewReadField label="Industry" value={org.industry} />
            <ViewReadField label="Organization type" value={org.organizationType} />
            <ViewReadField
              label="Website"
              value={
                org.website ? (
                  <span className="inline-flex items-center gap-1.5 text-primary">
                    <Globe className="size-3.5" aria-hidden="true" />
                    {org.website}
                  </span>
                ) : (
                  ''
                )
              }
            />
          </dl>
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="Contact information">
          <dl className="flex flex-col gap-5">
            {/* An empty value is a dash, not an icon standing next to nothing. */}
            <ViewReadField
              label="Email address"
              value={
                org.email ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    {org.email}
                  </span>
                ) : (
                  ''
                )
              }
            />
            <ViewReadField
              label="Phone number"
              value={
                org.phone ? (
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Phone className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    {org.phone}
                  </span>
                ) : (
                  ''
                )
              }
            />
          </dl>
        </SectionCard>

        <SectionCard title="Registered address">
          {/* The six parts, each in its own place: nothing is cut out of one text, so nothing can land in the wrong box. */}
          <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <ViewReadField label="Address line 1" value={org.address.line1} />
            </div>
            <div className="sm:col-span-2">
              <ViewReadField label="Address line 2" value={org.address.line2} />
            </div>
            <ViewReadField label="Country" value={countryName(org.address.countryCode)} />
            <ViewReadField label="State" value={org.address.state} />
            <ViewReadField label="City" value={org.address.city} />
            <ViewReadField label="Postal code" value={org.address.postalCode} />
          </dl>
        </SectionCard>
      </div>

      <SectionCard
        title="Sister companies"
        description="Subsidiaries and branches linked to this organization."
        actions={
          canAddSister ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSisterError(null)
                setSisterDialog({ sister: null })
              }}
            >
              <Plus aria-hidden="true" />
              Add sister company
            </Button>
          ) : undefined
        }
      >
        {sisterNotice && (
          <p
            role={sisterNotice.refused ? 'alert' : 'status'}
            className={`mb-4 rounded-lg border bg-card px-4 py-3 text-sm text-foreground ${sisterNotice.refused ? 'border-destructive/40' : 'border-border'}`}
          >
            {sisterNotice.text}
          </p>
        )}
        {/*
          * ── REAL SUBSIDIARIES ONLY ──────────────────────────────────────────
          *
          * This fell back to the SISTER_COMPANIES fixture — three invented
          * subsidiaries — so an organisation with none appeared to own three.
          * Every card below is a row the server holds, and each is added,
          * changed and removed on its own: the profile Save carries no list of
          * them, and a change to one cannot touch another.
          */}
        {sisters.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-surface-muted px-4 py-6 text-center text-sm text-muted-foreground">
            {isLoading
              ? 'Loading sister companies…'
              : canEdit && !orgData?.id
                ? 'Save the profile first, then add sister companies.'
                : 'No sister companies yet.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sisters.map((sister) => (
              <SisterCompanyCard
                key={sister.id}
                sister={sister}
                canEdit={canEdit}
                onEdit={() => {
                  setSisterError(null)
                  setSisterDialog({ sister })
                }}
                onRemove={() => void removeSister(sister)}
              />
            ))}
          </div>
        )}
      </SectionCard>

      {canEdit && sisterDialog && (
        <SisterCompanyDialog
          // A fresh form for each company the dialog is opened on, never the last one's.
          key={sisterDialog.sister?.id ?? 'new'}
          sister={sisterDialog.sister}
          saving={sisterBusy}
          error={sisterError}
          onCancel={() => setSisterDialog(null)}
          onSave={saveSister}
        />
      )}
      {confirmDialog}
    </div>
  )
}
