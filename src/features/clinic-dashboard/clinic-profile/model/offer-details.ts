import { z } from "zod"

const note = z.string().trim().min(1).max(1000)
const line = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[^\n\r]+$/u)
const entries = z.array(line).max(15)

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

export function offerDetailsDraft(details?: OfferDetails) {
  return {
    summary: details?.summary ?? "",
    includedServices: details?.includedServices?.join("\n") ?? "",
    processSteps: details?.processSteps?.join("\n") ?? "",
    duration: details?.duration ?? "",
    careCoordination: details?.careCoordination ?? "",
    aftercare: details?.aftercare ?? "",
    exclusions: details?.exclusions ?? "",
  }
}

function lines(value: string) {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean)
}

export function parseOfferDetails(draft: ReturnType<typeof offerDetailsDraft>) {
  const values = {
    ...draft,
    includedServices: lines(draft.includedServices),
    processSteps: lines(draft.processSteps),
  }
  return offerDetailsSchema.safeParse(
    Object.fromEntries(
      Object.entries(values).filter(([, value]) => (typeof value === "string" ? value.trim() : value.length)),
    ),
  )
}
