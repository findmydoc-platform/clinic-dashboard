"use client"

import { CircleAlert } from "lucide-react"
import { useCallback, useId, useRef, useState, type ReactNode } from "react"
import type { EditorDepartureRequest } from "@/lib/editor-departure"
import { usePairChange } from "../../hooks/usePairChange"
import type { ChangePair } from "../../model/doctor-treatment-contract"
import { PairChangeReview } from "../molecules/PairChangeReview"
import { TreatmentDisclosure } from "../molecules/TreatmentDisclosure"
import { revealOfferDetailError, TreatmentOfferFields } from "../molecules/TreatmentOfferFields"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Modal } from "@/components/ui/modal"
import { Select } from "@/components/ui/select"
import type {
  ClinicTreatmentFormInput,
  ClinicTreatmentOffering,
  MasterTreatment,
} from "../../model/clinic-treatment"
import { isValidClinicTreatmentPrice } from "../../model/clinic-treatments"
import type { DoctorProfile } from "../../model/doctor-profile"
import {
  offerDetailFields,
  offerDetailLabels,
  offerDetailsDraft,
  offerDetailsDraftText,
  parseOfferDetails,
} from "../../model/offer-details"

type TreatmentDialogProps = Readonly<{
  assignedDoctors?: readonly DoctorProfile[]
  contextNavigation?: ReactNode
  availableTreatments: readonly MasterTreatment[]
  initialTreatment?: ClinicTreatmentOffering
  isBusy: boolean
  isReadOnly: boolean
  message?: string
  navigationNotice?: string
  onNavigationRequestChange?: (request: EditorDepartureRequest | null) => void
  onPairApplied?: () => void
  onChangePair?: ChangePair
  onOpenChange: (open: boolean) => void
  onSave: (input: ClinicTreatmentFormInput) => Promise<boolean>
  onTreatmentMissing?: () => void
  open: boolean
}>

export function TreatmentDialog({
  assignedDoctors,
  availableTreatments,
  contextNavigation,
  initialTreatment,
  isBusy: saving,
  isReadOnly,
  message,
  navigationNotice,
  onNavigationRequestChange,
  onPairApplied,
  onChangePair,
  onOpenChange,
  onSave,
  onTreatmentMissing,
  open,
}: TreatmentDialogProps) {
  const id = useId()
  const fields = useRef<HTMLDivElement>(null)
  const pair = usePairChange(onChangePair)
  const isBusy = saving || pair.isBusy
  const pendingNavigation = useRef<{ continuation: () => void; onCancel?: () => void } | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [busyNotice, setBusyNotice] = useState("")
  const [treatmentId, setTreatmentId] = useState(initialTreatment?.treatment.id ?? "")
  const [price, setPrice] = useState(initialTreatment ? String(initialTreatment.price) : "")
  const [priceTouched, setPriceTouched] = useState(false)
  const priceControl = useRef<HTMLInputElement>(null)
  const activationControl = useRef<HTMLInputElement>(null)
  const [active, setActive] = useState(initialTreatment?.active ?? false)
  const initialDetails = offerDetailsDraft(initialTreatment?.offerDetails)
  const initialDetailsText = offerDetailsDraftText(initialDetails)
  const [details, setDetails] = useState(initialDetails)
  const detailsText = offerDetailsDraftText(details)
  const [baseline, setBaseline] = useState(initialTreatment)
  const [conflicts, setConflicts] = useState<string[]>([])
  if (initialTreatment && baseline?.revision !== initialTreatment.revision) {
    const changed: string[] = []
    const before = offerDetailsDraftText(offerDetailsDraft(baseline?.offerDetails))
    let merged = details
    for (const key of offerDetailFields) {
      if (detailsText[key] === before[key]) merged = { ...merged, [key]: initialDetails[key] }
      else if (before[key] !== initialDetailsText[key] && detailsText[key] !== initialDetailsText[key])
        changed.push(offerDetailLabels[key])
    }
    const latestPrice = String(initialTreatment.price)
    if (price === String(baseline?.price ?? "")) setPrice(latestPrice)
    else if (initialTreatment.price !== baseline?.price && price !== latestPrice)
      changed.push("Price estimate (EUR)")
    if (active === (baseline?.active ?? false)) setActive(initialTreatment.active)
    setDetails(merged)
    setBaseline(initialTreatment)
    setConflicts(changed)
  }
  const detailsChanged = offerDetailFields.some((key) => detailsText[key] !== initialDetailsText[key])
  const { result: parsedDetails, errors: detailErrors } = parseOfferDetails(details)
  const isCreating = !initialTreatment
  const parsedPrice = Number(price)
  const selectedMasterTreatment =
    initialTreatment?.treatment ?? availableTreatments.find((treatment) => treatment.id === treatmentId)
  const hasChanged =
    isCreating ||
    price !== String(initialTreatment.price) ||
    active !== initialTreatment.active ||
    detailsChanged
  const priceError =
    !priceTouched || isReadOnly
      ? undefined
      : !price.trim()
        ? "A price estimate is required."
        : !isValidClinicTreatmentPrice(parsedPrice)
          ? "Enter a non-negative EUR price with at most two decimal places."
          : undefined
  const missingAssignment = active && !initialTreatment?.active && assignedDoctors?.length === 0
  const activeDoctorCount = assignedDoctors?.filter((doctor) => doctor.active).length
  const offerStatus =
    active === initialTreatment?.active
      ? active
        ? "Offer active"
        : "Offer inactive"
      : active
        ? "Active after saving"
        : "Inactive after saving"
  const deactivating = initialTreatment?.active && !active
  const hasCombinedDeactivation = deactivating && (detailsChanged || price !== String(initialTreatment.price))
  const canSave = Boolean(
    !hasCombinedDeactivation &&
    !missingAssignment &&
    treatmentId &&
    price.trim() &&
    isValidClinicTreatmentPrice(parsedPrice) &&
    parsedDetails.success &&
    hasChanged &&
    !isBusy,
  )
  const firstDetailError = detailErrors[0]
  const errorCount = isReadOnly
    ? 0
    : Number(Boolean(priceError)) + Number(missingAssignment) + detailErrors.length

  function jumpToFirstError() {
    const target = priceError
      ? priceControl.current
      : missingAssignment
        ? activationControl.current
        : firstDetailError
          ? revealOfferDetailError(fields.current, id, firstDetailError)
          : undefined
    if (!target) return

    const errorId = target.getAttribute("aria-errormessage") ?? target.getAttribute("aria-describedby")
    const error = errorId ? fields.current?.querySelector(`#${CSS.escape(errorId)}`) : undefined
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: "nearest", inline: "nearest" })
    error?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }

  const save = async (afterSave: () => void) => {
    if (!canSave || !parsedDetails.success) return
    if (deactivating) {
      await pair.submit({
        change: {
          kind: "deactivateOffer",
          offeringId: initialTreatment.id,
          expectedRevision: initialTreatment.revision,
        },
        description: `Deactivate ${initialTreatment.treatment.name}?`,
        onApplied: () => {
          afterSave()
          onPairApplied?.()
        },
        onCancel: () => {
          setActive(true)
          cancelDeparture()
        },
      })
      return
    }
    const saved = await onSave({
      active,
      ...(detailsChanged ? { offerDetails: parsedDetails.data } : {}),
      price: parsedPrice,
      treatmentId,
    })
    if (saved) afterSave()
  }

  const openSupport = () =>
    requestNavigation(() => {
      onOpenChange(false)
      onTreatmentMissing?.()
    })

  const dirty = !isReadOnly && hasChanged && Boolean(treatmentId || price || active || detailsChanged)
  const requestNavigation = useCallback<EditorDepartureRequest>(
    (continuation, onCancel, intent) => {
      if (intent === "access-loss") {
        if (dirty || isBusy)
          return {
            draft: { treatmentId, price, active, offerDetails: offerDetailsDraftText(details) },
            discard: () => onOpenChange(false),
          }
        return
      }
      if (isBusy) {
        setBusyNotice("Wait for the current treatment save before continuing.")
        onCancel?.()
        return
      }
      if (dirty) {
        pendingNavigation.current?.onCancel?.()
        pendingNavigation.current = { continuation, onCancel }
        setLeaving(true)
      } else {
        onOpenChange(false)
        continuation()
      }
    },
    [active, details, dirty, isBusy, onOpenChange, price, treatmentId],
  )
  const protectTreatmentEditor = useCallback(
    (dialog: HTMLDialogElement | null) => {
      if (!dialog || !open) return
      onNavigationRequestChange?.(requestNavigation)
      const protect = (event: BeforeUnloadEvent) => {
        event.preventDefault()
      }
      if (dirty) window.addEventListener("beforeunload", protect)
      return () => {
        if (dirty) window.removeEventListener("beforeunload", protect)
        onNavigationRequestChange?.(null)
      }
    },
    [open, dirty, onNavigationRequestChange, requestNavigation],
  )
  const cancelDeparture = () => {
    const pending = pendingNavigation.current
    pendingNavigation.current = null
    setLeaving(false)
    pending?.onCancel?.()
  }
  const continueDeparture = () => {
    const pending = pendingNavigation.current
    pendingNavigation.current = null
    setLeaving(false)
    onOpenChange(false)
    pending?.continuation()
  }
  const requestClose = () => requestNavigation(() => onOpenChange(false))

  return (
    <>
      <Modal
        contentClassName="px-4 py-4 sm:px-6 sm:py-5 [@media(max-height:360px)]:overflow-visible"
        dialogRef={protectTreatmentEditor}
        headerMeta={contextNavigation}
        description={
          initialTreatment?.treatment.name ?? "Choose a treatment and enter your clinic's estimate."
        }
        footer={
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
            {hasCombinedDeactivation || (isCreating && onTreatmentMissing) || errorCount > 0 ? (
              <div className="grid justify-items-start gap-1">
                {hasCombinedDeactivation ? (
                  <p role="alert" className="text-sm">
                    Turn activation back on and save your edits before deactivating this offer.
                  </p>
                ) : null}
                {isCreating && onTreatmentMissing ? (
                  <Button
                    className="justify-start px-0 text-[var(--primary)] enabled:hover:bg-transparent enabled:hover:text-[var(--primary-hover)]"
                    onClick={openSupport}
                    variant="ghost"
                  >
                    Treatment missing?
                  </Button>
                ) : null}
                {errorCount > 0 ? (
                  <Button
                    className="justify-start px-2 text-[var(--destructive)]"
                    disabled={isBusy}
                    onClick={jumpToFirstError}
                    variant="ghost"
                  >
                    <CircleAlert aria-hidden="true" className="size-4" />
                    {errorCount === 1
                      ? "Go to first error (1 field)"
                      : `Go to first error (${errorCount} fields)`}
                  </Button>
                ) : null}
              </div>
            ) : null}
            <div className="flex shrink-0 flex-wrap justify-end gap-2 sm:ml-auto">
              <Button disabled={isBusy} onClick={requestClose} variant={isReadOnly ? "outline" : "ghost"}>
                {isReadOnly ? "Done" : "Cancel"}
              </Button>
              {!isReadOnly ? (
                <Button disabled={!canSave} onClick={() => void save(() => onOpenChange(false))}>
                  {isBusy ? "Saving…" : initialTreatment ? "Save changes" : "Add treatment"}
                </Button>
              ) : null}
            </div>
          </div>
        }
        footerClassName="bg-[var(--background)] px-4 py-2 sm:px-6 sm:py-3 [@media(max-height:360px)]:sticky [@media(max-height:360px)]:bottom-0"
        onOpenChange={(next) => {
          if (!next) requestClose()
        }}
        open={open}
        panelClassName="max-w-[740px] max-sm:h-dvh max-sm:max-h-dvh max-sm:w-full max-sm:rounded-none max-sm:border-none [@media(max-height:360px)]:open:block! [@media(max-height:360px)]:overflow-y-auto [@media(max-height:360px)]:scroll-pb-28"
        title={isReadOnly ? "Treatment details" : initialTreatment ? "Edit treatment" : "Add treatment"}
      >
        <div className="grid gap-3" ref={fields}>
          {busyNotice ? (
            <p role="alert" className="text-sm font-bold text-[var(--destructive)]">
              {busyNotice}
            </p>
          ) : null}
          {navigationNotice ? (
            <p className="mb-3 text-sm font-bold text-[var(--destructive)]" role="alert">
              {navigationNotice}
            </p>
          ) : null}
          {conflicts.length ? (
            <p role="alert" className="text-sm font-bold text-[var(--destructive)]">
              Another editor also changed {conflicts.join(", ")}. Saving will replace their values with yours.
            </p>
          ) : null}
          {message ? (
            <p className="text-sm font-bold text-[var(--destructive)]" role="alert">
              {message}
            </p>
          ) : null}
          {isCreating ? (
            <Field
              description="Treatment names and descriptions are maintained centrally by findmydoc."
              isRequired
              label="Treatment"
            >
              {(controlProps) => (
                <Select
                  {...controlProps}
                  disabled={isReadOnly || isBusy}
                  onValueChange={setTreatmentId}
                  value={treatmentId}
                >
                  <option value="">Select a treatment…</option>
                  {availableTreatments.map((treatment) => (
                    <option key={treatment.id} value={treatment.id}>
                      {treatment.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
          {selectedMasterTreatment ? (
            <TreatmentDisclosure label="Catalogue description" secondary>
              <p className="text-sm leading-6 whitespace-pre-line">
                {selectedMasterTreatment.descriptionText || "No description available."}
              </p>
              <p className="text-sm">Managed by findmydoc</p>
            </TreatmentDisclosure>
          ) : null}
          <div className="grid items-start gap-3 md:grid-cols-2 md:gap-8">
            <Field
              description="Non-binding estimate for a typical case."
              error={priceError}
              isRequired={!isReadOnly}
              label="Price estimate (EUR)"
            >
              {(controlProps) => (
                <Input
                  {...controlProps}
                  className="scroll-m-2"
                  disabled={isBusy}
                  inputMode="decimal"
                  min="0"
                  onBlur={() => setPriceTouched(true)}
                  onValueChange={
                    isReadOnly
                      ? undefined
                      : (value) => {
                          setPriceTouched(true)
                          setPrice(value)
                        }
                  }
                  placeholder="250.00"
                  readOnly={isReadOnly}
                  ref={priceControl}
                  step="0.01"
                  type="number"
                  value={price}
                />
              )}
            </Field>
            <section aria-labelledby={`${id}-visibility`} className="grid gap-2">
              <h3 className="text-sm font-bold text-[var(--secondary)]" id={`${id}-visibility`}>
                Visibility
              </h3>
              {isCreating ? (
                <p className="text-sm">
                  New treatments start inactive. Assign this offer in a doctor’s profile before activating it.
                </p>
              ) : (
                <>
                  <label className="flex min-h-11 items-center gap-2 py-1 text-sm">
                    <input
                      aria-describedby={`${id}-public-visibility`}
                      aria-errormessage={missingAssignment ? `${id}-activation-error` : undefined}
                      aria-invalid={missingAssignment || undefined}
                      checked={active}
                      className="size-5 shrink-0 accent-[var(--primary)]"
                      disabled={isReadOnly || isBusy || Boolean(initialTreatment.active && !onChangePair)}
                      onChange={(event) => setActive(event.currentTarget.checked)}
                      ref={activationControl}
                      type="checkbox"
                    />
                    <span aria-live="polite" className="font-medium">
                      {offerStatus}
                    </span>
                  </label>
                  {missingAssignment ? (
                    <p
                      className="scroll-m-2 text-sm text-[var(--destructive)]"
                      id={`${id}-activation-error`}
                      role="alert"
                    >
                      Assign this offer in a doctor’s profile before activating it.
                    </p>
                  ) : null}
                  <TreatmentDisclosure
                    label="Assigned doctors"
                    preview={activeDoctorCount === undefined ? "Unavailable" : `${activeDoctorCount} active`}
                    secondary
                  >
                    <p className="text-sm" id={`${id}-public-visibility`}>
                      Patients see this offer when the clinic is public and the offer and at least one
                      assigned doctor are active.
                    </p>
                    {!assignedDoctors ? (
                      <p className="text-sm">The assigned team is temporarily unavailable.</p>
                    ) : assignedDoctors.length ? (
                      <ul
                        aria-label="Assigned doctors"
                        className="divide-y divide-[var(--border)] text-sm"
                        role="list"
                      >
                        {assignedDoctors.map((doctor) => (
                          <li
                            key={doctor.id}
                            className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2"
                          >
                            <span className="min-w-0 wrap-anywhere">
                              {doctor.firstName} {doctor.lastName}
                            </span>
                            <span className="text-xs">{doctor.active ? "Active" : "Inactive"}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm">No doctors assigned. Add this offer in a doctor’s profile.</p>
                    )}
                  </TreatmentDisclosure>
                </>
              )}
            </section>
          </div>
          <TreatmentOfferFields
            details={details}
            errors={detailErrors}
            idPrefix={id}
            isBusy={isBusy}
            isReadOnly={isReadOnly}
            onEdit={(patch) => setDetails((draft) => ({ ...draft, ...patch }))}
          />
        </div>
      </Modal>
      <Modal
        open={leaving}
        role="alertdialog"
        title="Leave treatment editing?"
        description="Your treatment changes have not been saved."
        onOpenChange={(next) => {
          if (!next && !isBusy) cancelDeparture()
        }}
        footer={
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button disabled={isBusy} onClick={cancelDeparture} variant="outline">
              Keep editing
            </Button>
            <Button disabled={isBusy} onClick={continueDeparture} variant="destructive">
              Discard and continue
            </Button>
            <Button disabled={!canSave} onClick={() => void save(continueDeparture)}>
              {isBusy ? "Saving…" : "Save and continue"}
            </Button>
          </div>
        }
      >
        {message ? (
          <p role="alert" className="text-sm font-bold text-[var(--destructive)]">
            {message}
          </p>
        ) : (
          <p>
            {hasCombinedDeactivation
              ? "Keep editing and save the offer before deactivating it."
              : "Keep editing, save for the original clinic, or discard these changes."}
          </p>
        )}
      </Modal>
      {pair.dialog ? <PairChangeReview {...pair.dialog} trigger={activationControl} /> : null}
    </>
  )
}
