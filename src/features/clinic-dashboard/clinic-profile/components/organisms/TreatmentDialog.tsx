"use client"

import { useCallback, useRef, useState, type ReactNode } from "react"
import type { EditorDepartureRequest } from "@/lib/editor-departure"
import { usePairChange } from "../../hooks/usePairChange"
import type { ChangePair } from "../../model/doctor-treatment-contract"
import { PairChangeReview } from "../molecules/PairChangeReview"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Modal } from "@/components/ui/modal"
import { Select } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type {
  ClinicTreatmentFormInput,
  ClinicTreatmentOffering,
  MasterTreatment,
} from "../../model/clinic-treatment"
import { isValidClinicTreatmentPrice } from "../../model/clinic-treatments"
import type { DoctorProfile } from "../../model/doctor-profile"
import { offerDetailsDraft, parseOfferDetails } from "../../model/offer-details"

const offerFields = [
  ["summary", "Offer summary"],
  ["includedServices", "Included services"],
  ["processSteps", "Process steps"],
  ["duration", "Duration"],
  ["careCoordination", "Care coordination"],
  ["aftercare", "Aftercare"],
  ["exclusions", "Exclusions"],
] as const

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
  const pair = usePairChange(onChangePair)
  const isBusy = saving || pair.isBusy
  const pendingNavigation = useRef<{ continuation: () => void; onCancel?: () => void } | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [busyNotice, setBusyNotice] = useState("")
  const [treatmentId, setTreatmentId] = useState(initialTreatment?.treatment.id ?? "")
  const [price, setPrice] = useState(initialTreatment ? String(initialTreatment.price) : "")
  const [priceTouched, setPriceTouched] = useState(false)
  const activationControl = useRef<HTMLInputElement>(null)
  const [active, setActive] = useState(initialTreatment?.active ?? false)
  const initialDetails = offerDetailsDraft(initialTreatment?.offerDetails)
  const [details, setDetails] = useState(initialDetails)
  const [baseline, setBaseline] = useState(initialTreatment)
  const [conflicts, setConflicts] = useState<string[]>([])
  if (initialTreatment && baseline?.revision !== initialTreatment.revision) {
    const changed: string[] = []
    const before = offerDetailsDraft(baseline?.offerDetails)
    const merged = { ...details }
    for (const [key, label] of offerFields) {
      if (details[key] === before[key]) merged[key] = initialDetails[key]
      else if (before[key] !== initialDetails[key] && details[key] !== initialDetails[key])
        changed.push(label)
    }
    const latestPrice = String(initialTreatment.price)
    if (price === String(baseline?.price ?? "")) setPrice(latestPrice)
    else if (initialTreatment.price !== baseline?.price && price !== latestPrice) changed.push("Price (EUR)")
    if (active === (baseline?.active ?? false)) setActive(initialTreatment.active)
    setDetails(merged)
    setBaseline(initialTreatment)
    setConflicts(changed)
  }
  const detailsChanged = offerFields.some(([key]) => details[key] !== initialDetails[key])
  const parsedDetails = parseOfferDetails(details)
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
            draft: { treatmentId, price, active, offerDetails: details },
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
        dialogRef={protectTreatmentEditor}
        headerMeta={contextNavigation}
        description={
          isReadOnly
            ? "View the catalogue entry and this clinic's offer."
            : initialTreatment
              ? "Update your clinic's offer, estimate and public status."
              : "Choose a treatment and enter your clinic's estimate."
        }
        footer={
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            {hasCombinedDeactivation ? (
              <p role="alert" className="text-sm">
                Select Publicly active again and save your edits before deactivating this offer.
              </p>
            ) : isCreating && onTreatmentMissing ? (
              <Button
                className="justify-start px-0 text-[var(--primary)] enabled:hover:bg-transparent enabled:hover:text-[var(--primary-hover)]"
                onClick={openSupport}
                variant="ghost"
              >
                Treatment missing?
              </Button>
            ) : (
              <span aria-hidden="true" />
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button disabled={isBusy} onClick={requestClose} variant="outline">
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
        onOpenChange={(next) => {
          if (!next) requestClose()
        }}
        open={open}
        title={isReadOnly ? "Treatment details" : initialTreatment ? "Edit treatment" : "Add treatment"}
      >
        <div className="grid gap-5">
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
          ) : (
            <Field label="Treatment">
              {(controlProps) => <Input {...controlProps} readOnly value={initialTreatment.treatment.name} />}
            </Field>
          )}

          {selectedMasterTreatment ? (
            <div className="grid gap-2">
              <h3 className="text-sm font-bold text-[var(--foreground)]">Central description</h3>
              <p className="text-sm leading-6 whitespace-pre-line text-[var(--foreground)]">
                {selectedMasterTreatment.descriptionText || "No description available."}
              </p>
            </div>
          ) : null}

          <Field
            description="Enter your clinic’s non-binding estimate for a typical case. Use zero or a positive amount with up to two decimal places."
            error={priceError}
            isInvalid={Boolean(priceError)}
            isRequired={!isReadOnly}
            label="Price (EUR)"
          >
            {(controlProps) => (
              <Input
                {...controlProps}
                className="scroll-mb-16"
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
                step="0.01"
                type="number"
                value={price}
              />
            )}
          </Field>

          {initialTreatment ? (
            <section className="grid gap-2">
              <h3 id="assigned-doctors" className="text-sm font-bold">
                Assigned doctors
              </h3>
              {!assignedDoctors ? (
                <p className="text-sm">The assigned team is temporarily unavailable.</p>
              ) : assignedDoctors.length ? (
                <ul aria-labelledby="assigned-doctors" className="divide-y divide-[var(--border)] text-sm">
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
            </section>
          ) : null}
          {isCreating ? (
            <p className="text-sm leading-6 text-[var(--secondary)]">
              New treatments start inactive. Assign this offer in a doctor’s profile before activating it.
            </p>
          ) : (
            <div>
              <label className="flex min-h-11 items-center gap-3 text-sm font-bold text-[var(--foreground)]">
                <input
                  aria-invalid={missingAssignment}
                  aria-describedby="offer-activation-hint"
                  ref={activationControl}
                  checked={active}
                  className="size-5 accent-[var(--primary)]"
                  disabled={isReadOnly || isBusy || Boolean(initialTreatment.active && !onChangePair)}
                  onChange={(event) => setActive(event.currentTarget.checked)}
                  type="checkbox"
                />
                Publicly active
              </label>
              <p className="text-sm leading-5" id="offer-activation-hint">
                {missingAssignment ? (
                  <strong role="alert">Assign this offer in a doctor’s profile before activating it.</strong>
                ) : (
                  "Patients see this offer when it and an assigned doctor are active and the clinic is public."
                )}
              </p>
            </div>
          )}

          <fieldset className="grid min-w-0 gap-4 border-t border-[var(--border)] pt-4">
            <legend className="pr-3 text-base font-bold text-[var(--secondary)]">Clinic offer details</legend>
            <p className="text-sm leading-5 text-[var(--foreground)]">
              All fields are optional. Patients see these details on your public offer.
            </p>
            {offerFields.map(([key, label]) => {
              const isList = key === "includedServices" || key === "processSteps"
              const hasError = parsedDetails.error?.issues.some((issue) => issue.path[0] === key)
              const control = {
                disabled: isBusy,
                onValueChange: (value: string) => setDetails((draft) => ({ ...draft, [key]: value })),
                readOnly: isReadOnly,
                value: details[key],
              }
              return (
                <Field
                  key={key}
                  label={label}
                  description={
                    isList ? "Enter one item per line in the order patients should see them." : undefined
                  }
                  error={hasError ? "Use up to 15 lines with no more than 200 characters each." : undefined}
                >
                  {(props) =>
                    key === "duration" ? (
                      <Input {...props} {...control} maxLength={200} />
                    ) : (
                      <Textarea
                        {...props}
                        {...control}
                        className="min-h-20"
                        maxLength={isList ? undefined : 1000}
                        rows={3}
                      />
                    )
                  }
                </Field>
              )
            })}
          </fieldset>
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
