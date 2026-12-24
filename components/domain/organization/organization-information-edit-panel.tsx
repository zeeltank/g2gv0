'use client'

import type { ReactNode } from 'react'
import { Crop, Save, Upload, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ImageCropper } from '@/components/settings/image-cropper'
import { Badge } from '@/components/ui/badge'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { useCustomFields } from '@/lib/fields/use-custom-fields'
import type { CustomFieldsPayload } from '@/lib/fields/types'
import { placeOf, type GeoPlace } from '@/lib/geo/geo-model'
import {
  SectionCard,
  FormField,
  TextInput,
  SelectInput,
} from './components'
import {
  DEFAULT_DIAL_CODE,
  phoneProblem,
  postalCodeProblem,
  type DialChoice,
} from './organization-profile-model'
import { PhoneNumberField } from './phone-number-field'
import { RegisteredAddressFields } from './registered-address-fields'

type OrganizationData = {
  id?: number
  organizationName: string
  organizationCode: string
  organizationType: string
  businessType: string
  industryType: string
  establishedDate: string
  registrationNo: string
  gstNo: string
  panNo: string
  /** UDYAM-XX-00-0000000. A new column; nothing in either repo held this before. */
  udyamNumber: string
  website: string
  email: string
  /** The number WITHOUT its country code: digits only. The code is `phoneCountryCode`, so neither can end up inside the other. */
  phone: string
  /** The calling code ("+91"). A caller that does not know it gets India's. */
  phoneCountryCode?: string
  addressLine1: string
  addressLine2: string
  /** The two-letter code of the country ("IN"), or '' when none was ever recorded. */
  country: string
  state: string
  city: string
  postalCode: string
  brandName: string
  tagline: string
  brandDescription: string
  timeZone: string
  currency: string
  financialYear: string
  dateFormat: string
  language: string
  numberFormat: string
  workingDays: string[]
  status: 'Active' | 'Inactive' | 'Draft'
  /**
   * Counted from `org_details.employee_count`, or null when nobody has
   * recorded it. The panel rendered the literal string "Pending" here for
   * every organisation - see the note beside the field.
   */
  totalEmployees: number | null
}

interface OrganizationInformationEditPanelProps {
  data: OrganizationData
  /** Industries from `s_industries`, via the API. Empty until the fetch lands. */
  industries?: string[]
  /** Legal forms, from `OrganizationProfileController::ORGANISATION_TYPES`. */
  organisationTypes?: string[]
  /**
   * The logo already stored, so the editor shows what is there rather than a
   * monogram beside a button reading "Upload New Logo".
   *
   * Optional: a caller that does not know (or an organisation with no logo) gets
   * the monogram, which is the correct fallback either way.
   */
  storedLogoUrl?: string | null
  /**
   * The calling codes for the phone number, from the server, India first. Optional: without them (a slow or failed fetch) the code that is set stays the only choice,
   * so the box never opens empty and the number is never lost.
   */
  dialCodes?: DialChoice[]
  /** A Save is on its way: the button waits, so one press is one save. */
  saving?: boolean
  /** Why the last Save was refused, in the server's words. Shown beside the button, because the page behind this form is not on screen. */
  saveError?: string | null
  onCancel: () => void
  onSave: (data: OrganizationData & { phoneCountryCode: string; logoFile?: File; customFields?: CustomFieldsPayload }) => void
}

function ReadField({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium text-foreground">{value || '—'}</dd>
    </div>
  )
}

export function OrganizationInformationEditPanel({
  data,
  industries,
  organisationTypes,
  storedLogoUrl,
  dialCodes,
  saving = false,
  saveError = null,
  onCancel,
  onSave,
}: OrganizationInformationEditPanelProps) {
  const [org, setOrg] = useState(data)
  /** State and City with the ids the lists know them by. The words are mirrored into `org.state` and `org.city`, which is what Save sends. */
  const [place, setPlace] = useState<GeoPlace>(() => placeOf({ state: data.state, city: data.city }))
  const [dial, setDial] = useState(data.phoneCountryCode || DEFAULT_DIAL_CODE)
  /** Set by a Save that was refused, so the reasons stay beside the boxes until they are fixed. */
  const [tried, setTried] = useState(false)
  const custom = useCustomFields({
    entity: 'org_details',
    surface: data.id ? 'edit' : 'create',
    recordId: data.id ?? null,
    enabled: true,
  })

  /*
   * THE STORED VALUE IS ALWAYS AN OPTION, even when it is not in the list.
   *
   * `school_setup.institute_type` is free text and has collected values the
   * taxonomy does not contain - one live organisation holds the literal string
   * "50". Offering only the canonical list would mean opening the editor to fix
   * an address and silently changing the industry to whatever sorts first.
   *
   * So: the current value first when it is not already present, then the real
   * list. Nothing is lost by opening a form.
   */
  const toOptions = (values: string[], current: string) => {
    const seen = values.filter(Boolean)
    const list = current && !seen.includes(current) ? [current, ...seen] : seen

    return list.map((value) => ({ value, label: value }))
  }

  const industryOptions = toOptions(industries ?? [], org.industryType)
  const organisationTypeOptions = toOptions(organisationTypes ?? [], org.organizationType)

  /*
   * ═══════════════════════════════════════════════════════════════════════════
   * THE LOGO UPLOAD SHOWED YOU NOTHING
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * `setLogoFile(event.target.files?.[0])` was the whole of it. The file was
   * stored and correctly sent - `saveOrganizationProfile` builds a FormData, so
   * the upload itself worked - but the monogram stayed on screen either way. You
   * picked a logo, the square kept showing your initials, and you found out what
   * had actually been stored on the next page load.
   *
   * Nothing told you whether the right file had been chosen, and nothing let you
   * decide which part of a wide logo would survive being put in a square. The
   * cropper answers both: a preview that is exactly what will be saved, and
   * control over the framing.
   *
   * `logoFile` is now the CROPPED file. `pending` is the one waiting to be framed.
   */
  const [logoFile, setLogoFile] = useState<File>()
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const [pendingLogo, setPendingLogo] = useState<File | null>(null)
  /** As picked, so "Reposition" reframes at full resolution instead of recropping a crop. */
  const [originalLogo, setOriginalLogo] = useState<File | null>(null)
  const [logoError, setLogoError] = useState<string | null>(null)

  // Without this every logo somebody previews leaks for the life of the tab.
  useEffect(() => {
    if (!logoPreview) return

    return () => URL.revokeObjectURL(logoPreview)
  }, [logoPreview])

  /*
   * The organisation's OWN initials, from the name being edited - so it updates
   * as you type, and it is never somebody else's brand.
   *
   * Falls back to the organisation code, then to a dash. It never falls back to
   * a company name, because the whole bug was a company name standing in for
   * every customer's.
   */
  const monogram =
    org.organizationName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 3)
      .map((word) => word[0])
      .join('')
      .toUpperCase() || org.organizationCode.slice(0, 3).toUpperCase() || '—'

  function updateField<K extends keyof OrganizationData>(field: K, value: OrganizationData[K]) {
    setOrg((current) => ({ ...current, [field]: value }))
  }

  /** Why each box that has a rule cannot be kept; empty when it can. */
  const postalError = tried ? postalCodeProblem(org.postalCode, org.country) : null
  const phoneError = tried ? phoneProblem(org.phone) : null

  /**
   * ONE Save. There used to be two - "Save Draft" and "Save & Publish" - and both ran this same function: nothing was ever kept as a draft, so the first only promised
   * something the product does not do.
   */
  function save() {
    setTried(true)
    // Both are run, so the person sees every reason at once and not one per press.
    const customOk = custom.validate()
    if (postalCodeProblem(org.postalCode, org.country) !== null || phoneProblem(org.phone) !== null || !customOk) return

    onSave({ ...org, state: place.state, city: place.city, phoneCountryCode: dial, logoFile, customFields: custom.payload })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Badge variant="outline">Editing organization</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={onCancel} disabled={saving}>
            <X className="size-4" aria-hidden="true" />
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            <Save className="size-4" aria-hidden="true" />
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
      {saveError && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-card px-4 py-3 text-sm text-foreground">
          {saveError}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <SectionCard title="Company logo" className="lg:col-span-1">
          <div className="flex flex-col items-center gap-4">
            {/*
              * WAS THE LITERAL STRING "GTG".
              *
              * Every organisation on the platform saw GapstoGrowth's initials
              * as its own logo placeholder - on the screen whose entire job is
              * recording who the customer is.
              */}
            {/*
              THE PICKED LOGO, not the monogram, once one has been chosen.
              The monogram is the placeholder for "no logo", and it was being
              shown as the answer to "which logo did I just pick".
            */}
            {logoPreview ? (
              <img
                src={logoPreview}
                alt=""
                className="size-28 rounded-2xl border border-border object-cover shadow-md"
              />
            ) : storedLogoUrl ? (
              /*
               * THE LOGO ALREADY SAVED, which this panel never showed.
               *
               * Opening the editor rendered the monogram whether or not a logo was
               * stored, so somebody editing their address had no way to tell
               * whether a logo existed - and "Upload New Logo" beside a monogram
               * reads as "there is none". Three states now, in order of what the
               * person most recently expressed: the file they just picked, the file
               * that is saved, then the fallback.
               */
              <img
                src={storedLogoUrl}
                alt=""
                className="size-28 rounded-2xl border border-border bg-card object-contain shadow-md"
              />
            ) : (
              <div
                className="flex size-28 items-center justify-center rounded-2xl bg-primary text-3xl font-semibold text-primary-foreground shadow-md"
                aria-hidden="true"
              >
                {monogram}
              </div>
            )}
            {/* A label drawn as a button: the file box inside it is the one control, so there is one tab stop and Enter or Space opens the picker. */}
            <Button
              asChild
              variant="outline"
              className="relative w-full overflow-hidden has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50"
            >
              <label>
                <Upload aria-hidden="true" />
                Upload new logo
                <input
                  type="file"
                  /*
                   * The server's list, not `image/*`. The old value offered every
                   * format the operating system can produce against a backend that
                   * accepts four, so the most likely file on a phone - an iPhone's
                   * HEIC - was one that could not be stored.
                   */
                  accept="image/jpeg,image/png,image/gif,image/webp,.jpg,.jpeg,.png,.gif,.webp"
                  aria-label="Upload organization logo"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null
                    // So picking the same file twice in a row still fires onChange.
                    event.target.value = ''

                    if (!file) return

                    const ALLOWED = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']

                    if (!ALLOWED.includes(file.type)) {
                      setLogoError('That kind of image cannot be used. JPG, PNG, GIF or WEBP.')
                      return
                    }

                    // Generous: what gets uploaded is the cropper's small export,
                    // so the only thing this guards is the memory cost of decoding.
                    if (file.size > 25 * 1024 * 1024) {
                      setLogoError(
                        `That image is ${(file.size / 1024 / 1024).toFixed(0)}MB, which is too large to open here.`,
                      )
                      return
                    }

                    setLogoError(null)
                    setPendingLogo(file)
                  }}
                />
              </label>
            </Button>

            {logoFile && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full"
                onClick={() => setPendingLogo(originalLogo ?? logoFile)}
              >
                <Crop aria-hidden="true" />
                Reposition
              </Button>
            )}

            {logoError && (
              <p role="alert" className="w-full text-xs text-destructive">
                {logoError}
              </p>
            )}

            {logoFile && !logoError && (
              <p className="w-full text-xs text-muted-foreground">
                {logoFile.name} — saved when you press Save.
              </p>
            )}

            {/*
              THE CROPPER. `shape="rounded"` because that is how the logo is shown
              here and on the read view - a circular frame would promise a crop
              the product does not apply.

              Keyed on the file so a second pick opens centred rather than at the
              previous logo's framing.
            */}
            {pendingLogo && (
              <ImageCropper
                key={`${pendingLogo.name}-${pendingLogo.size}-${pendingLogo.lastModified}`}
                file={pendingLogo}
                shape="rounded"
                /*
                 * OPENS SHOWING THE WHOLE LOGO.
                 *
                 * A photo of a person should fill a round frame, so the cropper
                 * defaults to `cover`. A logo is the opposite: a wordmark opened
                 * at cover shows its middle letters and nothing else, and a logo
                 * that has been cropped is not the logo any more.
                 */
                initialFit="contain"
                title="Position the logo"
                onCancel={() => setPendingLogo(null)}
                onApply={({ file, preview }) => {
                  setOriginalLogo(pendingLogo)
                  setLogoFile(file)
                  setLogoPreview(preview)
                  setPendingLogo(null)
                }}
              />
            )}
            {/*
              * "Founded" IS GONE, and "Total Employees" IS REAL.
              *
              * Founded was `org.establishedDate || 'Pending'` against a field
              * this screen always passes as '' - `org_details` has no founded
              * column, so it could only ever read "Pending". It is removed for
              * the same reason `fax` and `founded` were removed from the read
              * view: a field that can never hold anything is not a blank field,
              * it is a promise the schema cannot keep.
              *
              * Total Employees was the LITERAL STRING "Pending" - not a
              * fallback, not a null check, just the word - while the parent
              * already had the number.
              */}
            <div className="flex w-full flex-col gap-3 pt-2">
              <ReadField
                label="Total employees"
                value={
                  org.totalEmployees !== null
                    ? org.totalEmployees.toLocaleString()
                    : 'Not recorded yet'
                }
              />
            </div>
          </div>
        </SectionCard>

        {/*
          * THREE BOXES ARE GONE BECAUSE NOTHING KEPT WHAT WAS TYPED IN THEM.
          *
          * "Company code" was the same column as the registration number (the read view dropped it for that reason) and counted only when the registration number was empty;
          * "Company description" and "Alternate phone" had no column to be written to, so a person could type, press Save and find them blank on the next visit.
          */}
        <SectionCard
          title="Company details"
          description="Core registration and identity information."
          className="lg:col-span-2"
        >
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <FormField label="Company name" htmlFor="cn" required>
              <TextInput id="cn" value={org.organizationName} onChange={(event) => updateField('organizationName', event.target.value)} />
            </FormField>
            <FormField label="Registration number" htmlFor="rn">
              <TextInput id="rn" value={org.registrationNo} onChange={(event) => updateField('registrationNo', event.target.value)} />
            </FormField>
            <FormField label="Industry" htmlFor="ind">
              <SelectInput
                id="ind"
                value={org.industryType}
                onChange={(value) => updateField('industryType', value)}
                /*
                 * FROM THE DATABASE, not three hardcoded strings.
                 *
                 * This offered Manufacturing / Healthcare / Finance, with the
                 * stored value injected as a fourth so it survived a save. Meanwhile
                 * `s_industries` has existed all along - 43 industries, a global
                 * taxonomy, served by a live token-authenticated `GET /industries` -
                 * and no frontend code had ever called it.
                 */
                options={industryOptions}
              />
            </FormField>
            <FormField label="Organization type" htmlFor="ot">
              <SelectInput
                id="ot"
                value={org.organizationType}
                onChange={(value) => updateField('organizationType', value)}
                /*
                 * Also from the server. These four were hardcoded AND the chosen
                 * value was thrown away on save - there was no column to write it
                 * to until now, so every organisation rendered "Private Limited"
                 * whatever was picked.
                 */
                options={organisationTypeOptions}
              />
            </FormField>
            <FormField label="Website" htmlFor="web">
              <TextInput id="web" value={org.website} onChange={(event) => updateField('website', event.target.value)} />
            </FormField>
          </div>
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="Contact information">
          <div className="grid grid-cols-1 gap-5">
            <FormField label="Email address" htmlFor="em">
              <TextInput id="em" type="email" value={org.email} onChange={(event) => updateField('email', event.target.value)} />
            </FormField>
            {/* The number and its country code are two boxes, so the code is never typed twice or kept inside the number. */}
            <PhoneNumberField
              id="ph"
              dial={dial}
              number={org.phone}
              dialCodes={dialCodes ?? []}
              onChange={(next) => {
                setDial(next.dial)
                updateField('phone', next.number)
              }}
              error={phoneError}
            />
          </div>
        </SectionCard>

        <SectionCard title="Registered address">
          <RegisteredAddressFields
            value={{ line1: org.addressLine1, line2: org.addressLine2, countryCode: org.country, postalCode: org.postalCode, place }}
            onChange={(next) => {
              setPlace(next.place)
              setOrg((current) => ({
                ...current,
                addressLine1: next.line1,
                addressLine2: next.line2,
                country: next.countryCode,
                postalCode: next.postalCode,
                state: next.place.state,
                city: next.place.city,
              }))
            }}
            postalError={postalError}
          />
        </SectionCard>
      </div>

      <CustomFieldsSection
        entity="org_details"
        surface={data.id ? 'edit' : 'create'}
        recordId={data.id ?? null}
        fields={custom.fields}
        values={custom.values}
        onChange={custom.setValues}
        errors={custom.errors}
      />

      {/*
        * ── TWO DECORATIVE BLOCKS REMOVED ─────────────────────────────────────
        *
        * This edit form ended with a "Sister Companies" grid built from the
        * SISTER_COMPANIES fixture and an "Organization Structure Preview"
        * built from the literal list ['Engineering', 'Human Resources',
        * 'Sales & Marketing', 'Finance'].
        *
        * Neither was editable — they were read-only decoration on a form,
        * showing three subsidiaries and four departments that belong to no
        * customer. Somebody editing their real organisation profile saw
        * another company's structure underneath it.
        *
        * The real subsidiaries are on the view screen, where each one is added,
        * changed and removed on its own: this form's Save sends no list of them.
        * The real departments are under the Structure tab.
        */}
    </div>
  )
}
