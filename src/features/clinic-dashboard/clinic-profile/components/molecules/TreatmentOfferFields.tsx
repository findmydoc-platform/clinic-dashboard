import { CircleAlert, Plus, Trash2 } from "lucide-react"
import { useRef } from "react"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import {
  maxOfferEntryLength,
  maxOfferListEntries,
  maxOfferNoteLength,
  offerDetailLabels,
  type OfferDetailError,
  type OfferDetailField,
  type OfferDetailsDraft,
  type OfferListEntry,
} from "../../model/offer-details"
import { TreatmentDisclosure } from "./TreatmentDisclosure"

function offerDetailControlId(prefix: string, field: OfferDetailField, entryId?: number) {
  return entryId === undefined ? `${prefix}-${field}` : `${prefix}-${field}-${entryId}`
}

export function revealOfferDetailError(root: HTMLElement | null, prefix: string, error: OfferDetailError) {
  const controlId = offerDetailControlId(prefix, error.field, error.entryId)
  const control = root?.querySelector<HTMLElement>(`#${CSS.escape(controlId)}`)
  const group = control?.closest("details")
  if (group) group.open = true
  return control
}

function itemCount(entries: readonly OfferListEntry[], name: string) {
  const count = entries.filter((entry) => entry.value.trim()).length
  return `${count} ${name}${count === 1 ? "" : "s"}`
}

function OfferListEditor({
  disabled,
  entries,
  errors,
  field,
  idPrefix,
  isReadOnly,
  item,
  label,
  onChange,
}: Readonly<{
  disabled: boolean
  entries: readonly OfferListEntry[]
  errors: readonly OfferDetailError[]
  field: "includedServices" | "processSteps"
  idPrefix: string
  isReadOnly: boolean
  item: string
  label: string
  onChange: (entries: readonly OfferListEntry[]) => void
}>) {
  const listId = offerDetailControlId(idPrefix, field)
  const listError = errors.find((error) => error.field === field && error.entryId === undefined)
  const focusAfterChange = useRef<number | "add" | null>(null)

  function focusEntry(target: number | "add", element: HTMLElement | null) {
    if (element && focusAfterChange.current === target) {
      focusAfterChange.current = null
      element.focus()
    }
  }

  return (
    <fieldset
      aria-describedby={listError ? `${listId}-error` : undefined}
      className="grid min-w-0 gap-2"
      id={listId}
      tabIndex={-1}
    >
      <legend className="mb-2 text-sm font-bold" id={`${listId}-label`}>
        {label}
      </legend>
      {entries.length ? (
        <ol aria-labelledby={`${listId}-label`} className="grid gap-2" role="list">
          {entries.map((entry, index) => {
            const id = offerDetailControlId(idPrefix, field, entry.id)
            const error = errors.find((error) => error.field === field && error.entryId === entry.id)
            return (
              <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-1 gap-y-1" key={entry.id}>
                <Textarea
                  aria-errormessage={error ? `${id}-error` : undefined}
                  aria-invalid={Boolean(error) || undefined}
                  aria-label={`${item} ${index + 1}`}
                  className={cn(
                    "field-sizing-content min-h-11 min-w-0 resize-none scroll-m-2",
                    error
                      ? "max-h-44 overflow-y-auto border-[var(--destructive)]! [@media(max-height:360px)]:max-h-14"
                      : "border-[color:color-mix(in_srgb,var(--foreground)_56%,var(--background))]!",
                  )}
                  disabled={disabled}
                  id={id}
                  onValueChange={(value) =>
                    onChange(
                      entries.map((current) =>
                        current.id === entry.id
                          ? { ...current, value: value.replace(/[\r\n]+/g, " ") }
                          : current,
                      ),
                    )
                  }
                  readOnly={isReadOnly}
                  ref={(element) => focusEntry(entry.id, element)}
                  rows={1}
                  value={entry.value}
                />
                {!isReadOnly ? (
                  <Button
                    aria-label={`Remove ${item.toLowerCase()} ${index + 1}`}
                    disabled={disabled}
                    onClick={() => {
                      focusAfterChange.current = entries[index + 1]?.id ?? entries[index - 1]?.id ?? "add"
                      onChange(entries.filter((current) => current.id !== entry.id))
                    }}
                    size="icon"
                    variant="ghost"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </Button>
                ) : null}
                {error ? (
                  <p
                    className="col-start-1 flex scroll-m-2 items-start gap-1.5 text-sm text-[var(--destructive)]"
                    id={`${id}-error`}
                    role="alert"
                  >
                    <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    {error.message}
                  </p>
                ) : null}
              </li>
            )
          })}
        </ol>
      ) : isReadOnly ? (
        <p className="text-sm">No entries.</p>
      ) : null}
      {listError ? (
        <p className="scroll-m-2 text-sm text-[var(--destructive)]" id={`${listId}-error`} role="alert">
          {listError.message}
        </p>
      ) : null}
      {!isReadOnly ? (
        <Button
          className="justify-self-start"
          disabled={disabled || entries.length >= maxOfferListEntries}
          onClick={() => {
            const id = Math.max(-1, ...entries.map((entry) => entry.id)) + 1
            focusAfterChange.current = id
            onChange([...entries, { id, value: "" }])
          }}
          ref={(element) => focusEntry("add", element)}
          variant="outline"
        >
          <Plus aria-hidden="true" className="size-4" />
          Add {item.toLowerCase()}
        </Button>
      ) : null}
    </fieldset>
  )
}

export function TreatmentOfferFields({
  details,
  errors,
  idPrefix,
  isBusy,
  isReadOnly,
  onEdit,
}: Readonly<{
  details: OfferDetailsDraft
  errors: readonly OfferDetailError[]
  idPrefix: string
  isBusy: boolean
  isReadOnly: boolean
  onEdit: (patch: Partial<OfferDetailsDraft>) => void
}>) {
  function renderTextField(field: Exclude<OfferDetailField, "includedServices" | "processSteps">) {
    const error = errors.find((error) => error.field === field)?.message
    const control = {
      disabled: isBusy,
      onValueChange: (value: string) => onEdit({ [field]: value }),
      readOnly: isReadOnly,
      value: details[field],
    }
    return (
      <Field error={error} id={offerDetailControlId(idPrefix, field)} label={offerDetailLabels[field]}>
        {(props) =>
          field === "duration" ? (
            <Input {...props} {...control} maxLength={maxOfferEntryLength} />
          ) : (
            <Textarea
              {...props}
              {...control}
              className={field === "summary" ? "field-sizing-content min-h-11 resize-none" : "min-h-20"}
              maxLength={maxOfferNoteLength}
              rows={field === "summary" ? 1 : 3}
            />
          )
        }
      </Field>
    )
  }

  return (
    <section aria-labelledby={`${idPrefix}-heading`} className="border-t border-[var(--border)] pt-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="text-lg/6 font-bold text-[var(--secondary)]" id={`${idPrefix}-heading`}>
          Offer details
        </h3>
        <span className="text-sm">Optional</span>
      </div>
      <div className="divide-y divide-[var(--border)] border-y border-[var(--border)] pl-2 sm:pl-3">
        <TreatmentDisclosure
          label="Overview and services"
          preview={itemCount(details.includedServices, "service")}
        >
          {renderTextField("summary")}
          <OfferListEditor
            disabled={isBusy}
            entries={details.includedServices}
            errors={errors}
            field="includedServices"
            idPrefix={idPrefix}
            isReadOnly={isReadOnly}
            item="Service"
            label={offerDetailLabels.includedServices}
            onChange={(includedServices) => onEdit({ includedServices })}
          />
        </TreatmentDisclosure>
        <TreatmentDisclosure
          label="Process and care"
          preview={[itemCount(details.processSteps, "step"), details.duration.trim()]
            .filter(Boolean)
            .join(" · ")}
        >
          <OfferListEditor
            disabled={isBusy}
            entries={details.processSteps}
            errors={errors}
            field="processSteps"
            idPrefix={idPrefix}
            isReadOnly={isReadOnly}
            item="Step"
            label={offerDetailLabels.processSteps}
            onChange={(processSteps) => onEdit({ processSteps })}
          />
          {renderTextField("duration")}
          {renderTextField("careCoordination")}
          {renderTextField("aftercare")}
          {renderTextField("exclusions")}
        </TreatmentDisclosure>
      </div>
    </section>
  )
}
