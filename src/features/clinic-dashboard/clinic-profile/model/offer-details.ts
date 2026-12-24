import { z } from "zod"

export const maxOfferNoteLength = 1000
export const maxOfferEntryLength = 200
export const maxOfferListEntries = 15

const note = z.string().trim().min(1).max(maxOfferNoteLength)
const line = z
  .string()
  .trim()
  .min(1)
  .max(maxOfferEntryLength)
  .regex(/^[^\n\r]+$/u)
const entries = z.array(line).max(maxOfferListEntries)

export const offerDetailsSchema = z.strictObject({
  summary: note.optional(),
  includedServices: entries.optional(),
  processSteps: entries.optional(),
  duration: line.optional(),
  careCoordination: note.optional(),
  aftercare: note.optional(),
  exclusions: note.optional(),
})

export type OfferDetails = z.infer<typeof offerDetailsSchema>

export const offerDetailLabels = {
  summary: "Offer summary",
  includedServices: "Included services",
  processSteps: "Process steps",
  duration: "Duration",
  careCoordination: "Care coordination",
  aftercare: "Aftercare",
  exclusions: "Exclusions",
} as const satisfies Record<keyof OfferDetails, string>

export type OfferDetailField = keyof typeof offerDetailLabels
export const offerDetailFields = Object.keys(offerDetailLabels) as OfferDetailField[]
export type OfferListEntry = Readonly<{ id: number; value: string }>
export type OfferDetailsDraft = Readonly<{
  summary: string
  includedServices: readonly OfferListEntry[]
  processSteps: readonly OfferListEntry[]
  duration: string
  careCoordination: string
  aftercare: string
  exclusions: string
}>

export type OfferDetailError = Readonly<{
  field: OfferDetailField
  entryId?: number
  message: string
}>

export function offerDetailsDraft(details?: OfferDetails): OfferDetailsDraft {
  return {
    summary: details?.summary ?? "",
    includedServices: details?.includedServices?.map((value, id) => ({ id, value })) ?? [],
    processSteps: details?.processSteps?.map((value, id) => ({ id, value })) ?? [],
    duration: details?.duration ?? "",
    careCoordination: details?.careCoordination ?? "",
    aftercare: details?.aftercare ?? "",
    exclusions: details?.exclusions ?? "",
  }
}

function nonemptyEntries(entries: readonly OfferListEntry[]) {
  return entries.filter((entry) => entry.value.trim())
}

export function offerDetailsDraftText(draft: OfferDetailsDraft) {
  return {
    ...draft,
    includedServices: nonemptyEntries(draft.includedServices)
      .map(({ value }) => value)
      .join("\n"),
    processSteps: nonemptyEntries(draft.processSteps)
      .map(({ value }) => value)
      .join("\n"),
  }
}

function isOfferDetailField(field: unknown): field is OfferDetailField {
  return typeof field === "string" && Object.hasOwn(offerDetailLabels, field)
}

export function parseOfferDetails(draft: OfferDetailsDraft) {
  const listEntries = {
    includedServices: nonemptyEntries(draft.includedServices),
    processSteps: nonemptyEntries(draft.processSteps),
  }
  const values = {
    ...draft,
    includedServices: listEntries.includedServices.map(({ value }) => value),
    processSteps: listEntries.processSteps.map(({ value }) => value),
  }
  const result = offerDetailsSchema.safeParse(
    Object.fromEntries(
      Object.entries(values).filter(([, value]) => (typeof value === "string" ? value.trim() : value.length)),
    ),
  )
  const errors = (result.error?.issues ?? []).flatMap<OfferDetailError>(({ path, code }) => {
    const [field, index] = path
    if (!isOfferDetailField(field)) return []
    if (field === "includedServices" || field === "processSteps") {
      const entry = typeof index === "number" ? listEntries[field][index] : undefined
      return entry
        ? [
            {
              field,
              entryId: entry.id,
              message:
                code === "too_big"
                  ? `Shorten this entry to ${maxOfferEntryLength} characters or fewer.`
                  : "Enter one line per list item.",
            },
          ]
        : [{ field, message: `Use up to ${maxOfferListEntries} entries in this list.` }]
    }
    return [
      {
        field,
        message: `Use up to ${field === "duration" ? maxOfferEntryLength : maxOfferNoteLength} characters.`,
      },
    ]
  })
  return { result, errors }
}
