import { z } from "zod"

import {
  clinicProfileSupportedLanguageValues,
  type ClinicProfileSupportedLanguage,
} from "./clinic-profile-source"

export const clinicProfileLanguageLabels = {
  arabic: "Arabic",
  chinese: "Chinese",
  english: "English",
  french: "French",
  german: "German",
  italian: "Italian",
  japanese: "Japanese",
  korean: "Korean",
  portuguese: "Portuguese",
  russian: "Russian",
  spanish: "Spanish",
  turkish: "Turkish",
} as const

export const clinicLanguageOptions = clinicProfileSupportedLanguageValues.map((value) => ({
  label: clinicProfileLanguageLabels[value],
  value,
}))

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

const supportedLanguagesSchema = z
  .array(z.enum(clinicProfileSupportedLanguageValues))
  .max(clinicProfileSupportedLanguageValues.length)
  .refine((languages) => new Set(languages).size === languages.length)
export const visitInformationSchema = z.strictObject({
  arrival: z
    .strictObject({
      airportTransfer: z.boolean(),
      airportTravelMinutes: z.number().int().nonnegative().optional(),
      directions: z.string().trim().max(1000).optional(),
      transferConditions: z.string().trim().max(1000).optional(),
    })
    .optional(),
  internationalCare: z
    .strictObject({
      coordinationLanguages: supportedLanguagesSchema,
      writtenPlanLanguages: supportedLanguagesSchema,
      interpretationAvailable: z.boolean(),
      interpretationLanguages: supportedLanguagesSchema,
      supportNotes: z.string().trim().max(1000).optional(),
    })
    .optional(),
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
  const result: ClinicVisitInformation = {}
  if (attributes.length || accessibility.length || inpatientBeds !== undefined) {
    result.facilities = {
      attributes: facilityChoices.filter((choice) => attributes.includes(choice)),
      accessibility: accessibilityChoices.filter((choice) => accessibility.includes(choice)),
      inpatientBeds,
    }
  }

  const { airportTransfer = false, airportTravelMinutes } = visit?.arrival ?? {}
  const transferConditions = visit?.arrival?.transferConditions?.trim() || undefined
  const directions = visit?.arrival?.directions?.trim() || undefined
  if (airportTransfer || airportTravelMinutes !== undefined || directions || transferConditions) {
    result.arrival = { airportTransfer, airportTravelMinutes, transferConditions, directions }
  }
  const care = visit?.internationalCare
  const supportNotes = care?.supportNotes?.trim() || undefined
  if (
    care &&
    (care.coordinationLanguages.length ||
      care.writtenPlanLanguages.length ||
      care.interpretationAvailable ||
      care.interpretationLanguages.length ||
      supportNotes)
  ) {
    result.internationalCare = {
      coordinationLanguages: [...care.coordinationLanguages].sort(),
      writtenPlanLanguages: [...care.writtenPlanLanguages].sort(),
      interpretationAvailable: care.interpretationAvailable,
      interpretationLanguages: [...care.interpretationLanguages].sort(),
      supportNotes,
    }
  }
  return result
}

function formatLanguages(languages: readonly ClinicProfileSupportedLanguage[] = []) {
  return languages.map((language) => clinicProfileLanguageLabels[language]).join(", ")
}

export function visitDetails(visit?: ClinicVisitInformation) {
  const { facilities, arrival, internationalCare: care } = normalizeVisitInformation(visit)
  return [
    [
      "facilities.attributes",
      "Facilities",
      facilities?.attributes.map((choice) => facilityLabels[choice]).join(", ") ?? "",
    ],
    [
      "facilities.accessibility",
      "Accessibility",
      facilities?.accessibility.map((choice) => accessibilityLabels[choice]).join(", ") ?? "",
    ],
    ["facilities.inpatientBeds", "Inpatient beds", facilities?.inpatientBeds?.toString() ?? ""],
    [
      "arrival.airportTravelMinutes",
      "Travel time from the airport in minutes",
      arrival?.airportTravelMinutes?.toString() ?? "",
    ],
    ["arrival.airportTransfer", "Airport transfer", arrival?.airportTransfer ? "Available" : ""],
    ["arrival.transferConditions", "Transfer conditions", arrival?.transferConditions ?? ""],
    ["arrival.directions", "Directions", arrival?.directions ?? ""],
    [
      "internationalCare.coordinationLanguages",
      "Patient coordination",
      formatLanguages(care?.coordinationLanguages),
    ],
    [
      "internationalCare.writtenPlanLanguages",
      "Written care plans",
      formatLanguages(care?.writtenPlanLanguages),
    ],
    [
      "internationalCare.interpretationAvailable",
      "Interpretation available",
      care?.interpretationAvailable ? "Yes" : "",
    ],
    [
      "internationalCare.interpretationLanguages",
      "Interpretation languages",
      formatLanguages(care?.interpretationLanguages),
    ],
    ["internationalCare.supportNotes", "Support notes", care?.supportNotes ?? ""],
  ] as const
}
