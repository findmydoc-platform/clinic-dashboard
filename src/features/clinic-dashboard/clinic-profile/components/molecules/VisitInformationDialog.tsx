"use client"

import { useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/ui/field"
import { TagInput } from "@/components/ui/tag-input"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Modal } from "@/components/ui/modal"
import type { EditorDepartureRequest } from "@/lib/editor-departure"
import { useEditorProtection } from "@/lib/use-editor-protection"
import {
  accessibilityChoices,
  accessibilityLabels,
  facilityChoices,
  facilityLabels,
  clinicLanguageOptions,
  normalizeVisitInformation,
  type ClinicVisitInformation,
} from "../../model/visit-information"

type VisitInformationDialogProps = Readonly<{
  navigationNotice?: string
  onNavigationRequestChange?: (request: EditorDepartureRequest | null) => void
  onOpenChange: (open: boolean) => void
  onSave: (visit: ClinicVisitInformation) => void
  open: boolean
  visitInformation?: ClinicVisitInformation
}>

function Choices<T extends string>({
  choices,
  labels,
  selected,
  title,
  onChange,
}: Readonly<{
  choices: readonly T[]
  labels: Record<T, string>
  selected: readonly T[]
  title: string
  onChange: (values: T[]) => void
}>) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-bold">{title}</legend>
      {choices.map((choice) => (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm" key={choice}>
          <input
            checked={selected.includes(choice)}
            className="size-4 shrink-0 accent-[var(--primary)]"
            onChange={(event) =>
              onChange(
                event.currentTarget.checked
                  ? [...selected, choice]
                  : selected.filter((item) => item !== choice),
              )
            }
            type="checkbox"
          />
          {labels[choice]}
        </label>
      ))}
    </fieldset>
  )
}

function invalidCount(value: string) {
  return value !== "" && (!/^\d+$/u.test(value) || !Number.isSafeInteger(Number(value)))
}

export function VisitInformationDialog({
  navigationNotice,
  onNavigationRequestChange,
  onOpenChange,
  onSave,
  open,
  visitInformation,
}: VisitInformationDialogProps) {
  const initial = visitInformation?.facilities
  const [attributes, setAttributes] = useState(initial?.attributes ?? [])
  const [accessibility, setAccessibility] = useState(initial?.accessibility ?? [])
  const [beds, setBeds] = useState(initial?.inpatientBeds?.toString() ?? "")
  const [minutes, setMinutes] = useState(visitInformation?.arrival?.airportTravelMinutes?.toString() ?? "")
  const [airportTransfer, setAirportTransfer] = useState(visitInformation?.arrival?.airportTransfer ?? false)
  const [transferConditions, setTransferConditions] = useState(
    visitInformation?.arrival?.transferConditions ?? "",
  )
  const [directions, setDirections] = useState(visitInformation?.arrival?.directions ?? "")
  const [care, setCare] = useState(
    visitInformation?.internationalCare ?? {
      coordinationLanguages: [],
      writtenPlanLanguages: [],
      interpretationAvailable: false,
      interpretationLanguages: [],
    },
  )
  const minutesErrorId = useId()
  const minutesInput = useRef<HTMLInputElement>(null)
  const minutesError = useRef<HTMLParagraphElement>(null)
  const errorId = useId()
  const bedsInput = useRef<HTMLInputElement>(null)
  const bedsError = useRef<HTMLParagraphElement>(null)
  const invalidBeds = invalidCount(beds)
  const invalidMinutes = invalidCount(minutes)
  const visit = normalizeVisitInformation({
    arrival: {
      airportTravelMinutes: minutes === "" ? undefined : Number(minutes),
      airportTransfer,
      directions,
      transferConditions: airportTransfer ? transferConditions : undefined,
    },
    internationalCare: {
      ...care,
      interpretationLanguages: care.interpretationAvailable ? care.interpretationLanguages : [],
    },
    facilities: { attributes, accessibility, inpatientBeds: beds === "" ? undefined : Number(beds) },
  })
  const protectDialog = useEditorProtection({
    open,
    dirty:
      invalidBeds ||
      invalidMinutes ||
      JSON.stringify(visit) !== JSON.stringify(normalizeVisitInformation(visitInformation)),
    draft: { visit, beds, minutes },
    discard: () => onOpenChange(false),
    register: onNavigationRequestChange,
  })

  function apply() {
    if (invalidBeds) {
      bedsInput.current?.focus()
      bedsError.current?.scrollIntoView({ block: "nearest" })
      return
    }
    if (invalidMinutes) {
      minutesInput.current?.focus()
      minutesError.current?.scrollIntoView({ block: "nearest" })
      return
    }
    onSave(visit)
    onOpenChange(false)
  }

  function languages(
    key: "coordinationLanguages" | "writtenPlanLanguages" | "interpretationLanguages",
    label: string,
  ) {
    return (
      <Field label={label}>
        {(props) => (
          <TagInput
            {...props}
            options={clinicLanguageOptions}
            value={care[key]}
            placeholder="Select languages"
            onValueChange={(choices) => setCare({ ...care, [key]: choices })}
          />
        )}
      </Field>
    )
  }

  return (
    <Modal
      description="Choose the services available at this clinic. All fields are optional."
      dialogRef={protectDialog}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={() => onOpenChange(false)} variant="outline">
            Cancel
          </Button>
          <Button onClick={apply}>Apply changes</Button>
        </div>
      }
      onOpenChange={onOpenChange}
      open={open}
      panelClassName="max-w-2xl"
      title="Edit facilities & patient services"
    >
      {navigationNotice ? (
        <p className="mb-3 text-sm font-bold text-[var(--destructive)]" role="alert">
          {navigationNotice}
        </p>
      ) : null}
      <section>
        <h3 className="text-lg font-bold text-[var(--secondary)]">Facilities &amp; access</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Choices
            choices={facilityChoices}
            labels={facilityLabels}
            selected={attributes}
            title="Facilities"
            onChange={setAttributes}
          />
          <Choices
            choices={accessibilityChoices}
            labels={accessibilityLabels}
            selected={accessibility}
            title="Accessibility"
            onChange={setAccessibility}
          />
        </div>
        <label className="mt-4 grid max-w-56 gap-2 text-sm font-bold">
          Inpatient beds
          <Input
            aria-describedby={invalidBeds ? errorId : undefined}
            aria-invalid={invalidBeds || undefined}
            inputMode="numeric"
            onValueChange={setBeds}
            ref={bedsInput}
            value={beds}
          />
        </label>
        {invalidBeds ? (
          <p
            className="mt-2 scroll-mb-4 text-sm font-bold text-[var(--destructive)]"
            id={errorId}
            ref={bedsError}
            role="alert"
          >
            Enter a whole number of beds, zero or more.
          </p>
        ) : null}
      </section>
      <section className="mt-6 grid gap-4 border-t border-[var(--border)] pt-6">
        <h3 className="text-lg font-bold text-[var(--secondary)]">Arrival &amp; transfers</h3>
        <div>
          <label className="grid gap-2 text-sm font-bold">
            Travel time from the airport in minutes
            <Input
              aria-describedby={invalidMinutes ? minutesErrorId : undefined}
              aria-invalid={invalidMinutes || undefined}
              className="max-w-56"
              inputMode="numeric"
              onValueChange={setMinutes}
              ref={minutesInput}
              value={minutes}
            />
          </label>
          {invalidMinutes ? (
            <p
              className="mt-2 scroll-mb-4 text-sm font-bold text-[var(--destructive)]"
              id={minutesErrorId}
              ref={minutesError}
              role="alert"
            >
              Enter a whole number of minutes, zero or more.
            </p>
          ) : null}
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-4 shrink-0 accent-[var(--primary)]"
            checked={airportTransfer}
            onChange={(event) => setAirportTransfer(event.currentTarget.checked)}
          />
          Airport transfer
        </label>
        {airportTransfer ? (
          <Field label="Transfer conditions">
            {(props) => (
              <Textarea
                {...props}
                value={transferConditions}
                onValueChange={setTransferConditions}
                maxLength={1000}
              />
            )}
          </Field>
        ) : null}
        <Field label="Directions">
          {(props) => (
            <Textarea {...props} value={directions} onValueChange={setDirections} maxLength={1000} />
          )}
        </Field>
      </section>
      <section className="mt-6 grid gap-4 border-t border-[var(--border)] pt-6">
        <h3 className="text-lg font-bold text-[var(--secondary)]">International patient support</h3>
        {languages("coordinationLanguages", "Patient coordination")}
        {languages("writtenPlanLanguages", "Written care plans")}
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-4 shrink-0 accent-[var(--primary)]"
            checked={care.interpretationAvailable}
            onChange={(event) => setCare({ ...care, interpretationAvailable: event.currentTarget.checked })}
          />
          Interpretation available
        </label>
        {care.interpretationAvailable
          ? languages("interpretationLanguages", "Interpretation languages")
          : null}
        <Field label="Support notes">
          {(props) => (
            <Textarea
              {...props}
              value={care.supportNotes ?? ""}
              onValueChange={(supportNotes) => setCare({ ...care, supportNotes })}
              maxLength={1000}
            />
          )}
        </Field>
      </section>
    </Modal>
  )
}
