import { z } from "zod"

export const facilityLabels = {
  wifi: "Guest Wi-Fi",
  privateRooms: "Private rooms",
  companions: "Companions welcome",
} as const

export const accessibilityLabels = {
  stepFreeEntrance: "Step-free entrance",
  lift: "Lift access",
  accessibleToilet: "Accessible toilet",
} as const

export const facilityChoices = Object.keys(facilityLabels) as Array<keyof typeof facilityLabels>
export const accessibilityChoices = Object.keys(accessibilityLabels) as Array<
  keyof typeof accessibilityLabels
>

export const visitInformationSchema = z.strictObject({
  facilities: z
    .strictObject({
      attributes: z
        .array(z.enum(facilityChoices))
        .max(facilityChoices.length)
        .refine((values) => new Set(values).size === values.length),
      accessibility: z
        .array(z.enum(accessibilityChoices))
        .max(accessibilityChoices.length)
        .refine((values) => new Set(values).size === values.length),
      inpatientBeds: z.number().int().nonnegative().optional(),
    })
    .optional(),
})

export type ClinicVisitInformation = z.infer<typeof visitInformationSchema>

export function normalizeVisitInformation(visit?: ClinicVisitInformation): ClinicVisitInformation {
  const { attributes = [], accessibility = [], inpatientBeds } = visit?.facilities ?? {}
  if (!attributes.length && !accessibility.length && inpatientBeds === undefined) return {}
  return {
    facilities: {
      attributes: facilityChoices.filter((choice) => attributes.includes(choice)),
      accessibility: accessibilityChoices.filter((choice) => accessibility.includes(choice)),
      inpatientBeds,
    },
  }
}

export function facilityDetails(visit?: ClinicVisitInformation) {
  const {
    attributes = [],
    accessibility = [],
    inpatientBeds,
  } = normalizeVisitInformation(visit).facilities ?? {}
  return {
    attributes: attributes.map((choice) => facilityLabels[choice]).join(", "),
    accessibility: accessibility.map((choice) => accessibilityLabels[choice]).join(", "),
    inpatientBeds: inpatientBeds?.toString() ?? "",
  }
}
