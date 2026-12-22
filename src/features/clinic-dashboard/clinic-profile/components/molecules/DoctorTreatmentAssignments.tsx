"use client"

import { useRef } from "react"
import { CirclePlus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Select } from "@/components/ui/select"
import {
  doctorTreatmentBatchLimit,
  doctorTreatmentLevels,
  type DoctorTreatmentAssignment,
  type DoctorTreatmentOptions,
} from "../../model/doctor-profile"
import type { DoctorTreatmentDraft } from "../../model/doctor-profile-editor"

const levelLabels: Record<DoctorTreatmentAssignment["specializationLevel"], string> = {
  general_practice: "General practice",
  specialist: "Specialist",
  sub_specialist: "Sub-specialist",
}

type Props = Readonly<{
  assigned: readonly DoctorTreatmentAssignment[]
  error?: string
  onUnlink?: (assignmentId: string, offeringId: string, name: string) => void
  hasPendingChanges?: boolean
  onChange: (rows: readonly DoctorTreatmentDraft[]) => void
  options: DoctorTreatmentOptions
  pending: readonly DoctorTreatmentDraft[]
}>

export function DoctorTreatmentAssignments({
  assigned,
  error,
  onChange,
  options,
  pending,
  onUnlink,
  hasPendingChanges,
}: Props) {
  const nextFocus = useRef<string | null>(null)
  const focusNewControl = (control: HTMLSelectElement | HTMLButtonElement | null) => {
    if (control && nextFocus.current === control.id) {
      nextFocus.current = null
      control.focus()
    }
  }
  const offerings = options.status === "ready" ? options.offerings : []
  const selected = new Set([...assigned, ...pending].map(({ offeringId }) => offeringId))
  const available = offerings.some(({ id }) => !selected.has(id))
  const incomplete = pending.some(
    ({ offeringId, specializationLevel }) => !offeringId || !specializationLevel,
  )
  const change = (row: DoctorTreatmentDraft) =>
    onChange(pending.map((current) => (current.clientId === row.clientId ? row : current)))

  return (
    <fieldset className="@container min-w-0 space-y-3">
      <legend className="mb-2 text-sm font-bold">Treatment offers</legend>
      {options.status !== "ready" ? (
        <p className="text-sm">Treatment assignments are temporarily unavailable. Reload to try again.</p>
      ) : !offerings.length ? (
        <p className="text-sm">Add a treatment offer to this clinic before assigning it to a doctor.</p>
      ) : assigned.length ? (
        <ul aria-label="Assigned treatments" className="divide-y divide-[var(--border)]">
          {assigned.map(({ id, offeringId, specializationLevel }) => {
            const offer = offerings.find((item) => item.id === offeringId)
            return (
              <li
                key={id}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-sm wrap-anywhere"
              >
                <div className="min-w-0 flex-1">
                  <span className="block font-bold">
                    {offer?.treatment.name ?? "Unavailable treatment offer"}
                  </span>
                  <span className="text-xs">
                    {levelLabels[specializationLevel]}
                    {offer ? (offer.active ? " · Active" : " · Inactive") : null}
                  </span>
                </div>
                {onUnlink && offer && options.canAssign ? (
                  <Button
                    className="min-h-11"
                    aria-label={`Unlink ${offer.treatment.name}`}
                    disabled={hasPendingChanges}
                    onClick={() => onUnlink(id, offeringId, offer.treatment.name)}
                    size="small"
                    variant="outline"
                  >
                    Unlink
                  </Button>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : !pending.length ? (
        <p className="text-sm">No treatment offers assigned yet.</p>
      ) : null}
      {assigned.length && onUnlink && hasPendingChanges ? (
        <p className="text-sm">Save your changes before unlinking an offer.</p>
      ) : null}
      {options.status === "ready" && options.canAssign && (available || pending.length > 0) ? (
        <>
          {pending.map((row, index) => {
            const offerId = `doctor-treatment-${row.clientId}`
            const levelId = `doctor-treatment-level-${row.clientId}`
            const invalidOffer = Boolean(error && !row.offeringId)
            const invalidLevel = Boolean(error && row.offeringId && !row.specializationLevel)
            const current = offerings.find(({ id }) => id === row.offeringId)
            return (
              <div
                key={row.clientId}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_2.75rem] items-end gap-2 @min-[32rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_2.75rem]"
              >
                <div className="col-span-2 grid min-w-0 gap-1.5 @min-[32rem]:col-span-1">
                  <label className="text-xs font-bold" htmlFor={offerId}>
                    Treatment offer <span className="sr-only">{index + 1}</span>
                  </label>
                  <Select
                    aria-describedby={invalidOffer ? "doctor-treatment-error" : undefined}
                    aria-invalid={invalidOffer || undefined}
                    className="min-w-0 truncate"
                    id={offerId}
                    onValueChange={(offeringId) => change({ ...row, offeringId, specializationLevel: "" })}
                    ref={focusNewControl}
                    value={row.offeringId}
                  >
                    <option value="">Select offer…</option>
                    {offerings
                      .filter(({ id }) => row.offeringId === id || !selected.has(id))
                      .map(({ id, active, treatment }) => (
                        <option key={id} value={id}>
                          {treatment.name}
                          {active ? "" : " (inactive)"}
                        </option>
                      ))}
                  </Select>
                </div>
                <div className="grid min-w-0 gap-1.5">
                  <label className="text-xs font-bold wrap-anywhere" htmlFor={levelId}>
                    Treatment specialization <span className="sr-only">{index + 1}</span>
                    {current ? (
                      <span className="font-normal @min-[32rem]:sr-only"> for {current.treatment.name}</span>
                    ) : null}
                  </label>
                  <Select
                    aria-describedby={invalidLevel ? "doctor-treatment-error" : undefined}
                    aria-invalid={invalidLevel || undefined}
                    className="min-w-0 aria-[invalid=true]:scroll-mb-16"
                    disabled={!row.offeringId}
                    ref={focusNewControl}
                    id={levelId}
                    onValueChange={(value) =>
                      change({
                        ...row,
                        specializationLevel: doctorTreatmentLevels.find((level) => level === value) ?? "",
                      })
                    }
                    value={row.specializationLevel}
                  >
                    <option value="">Select level…</option>
                    {doctorTreatmentLevels.map((level) => (
                      <option key={level} value={level}>
                        {levelLabels[level]}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button
                  aria-label={`Discard treatment row ${index + 1}`}
                  onClick={() => {
                    const remaining = pending.filter(({ clientId }) => row.clientId !== clientId)
                    const incompleteRow = remaining.find(
                      (item) => !item.offeringId || !item.specializationLevel,
                    )
                    nextFocus.current = incompleteRow
                      ? `doctor-treatment-${incompleteRow.offeringId ? "level-" : ""}${incompleteRow.clientId}`
                      : "add-doctor-treatment"
                    onChange(remaining)
                  }}
                  size="icon"
                  variant="ghost"
                >
                  <X aria-hidden="true" className="size-4" />
                </Button>
              </div>
            )
          })}
          {error ? (
            <p
              className="text-xs font-bold text-[var(--destructive)]"
              id="doctor-treatment-error"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          {pending.length ? (
            <p className="text-xs leading-5">Assigning offers keeps both publication settings unchanged.</p>
          ) : null}
          <Button
            className="min-h-11 px-1 text-[var(--primary)] hover:text-[var(--primary)]"
            disabled={!available || incomplete || pending.length >= doctorTreatmentBatchLimit}
            id="add-doctor-treatment"
            onClick={() => {
              const clientId = globalThis.crypto.randomUUID()
              nextFocus.current = `doctor-treatment-${clientId}`
              onChange([...pending, { clientId, offeringId: "", specializationLevel: "" }])
            }}
            ref={focusNewControl}
            size="small"
            variant="ghost"
          >
            <CirclePlus aria-hidden="true" className="size-4" />
            Add treatment offer
          </Button>
        </>
      ) : null}
    </fieldset>
  )
}
