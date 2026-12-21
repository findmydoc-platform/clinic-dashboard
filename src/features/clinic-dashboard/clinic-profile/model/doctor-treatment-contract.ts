import { z } from "zod"
import { doctorTreatmentBatchLimit, doctorTreatmentLevels } from "./doctor-profile"

const id = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/u)
const input = z.strictObject({
  offeringId: id,
  specializationLevel: z.enum(doctorTreatmentLevels),
})

export const doctorTreatmentRequest = z.strictObject({
  assignments: z.array(input).min(1).max(doctorTreatmentBatchLimit),
})

export const doctorTreatmentAssignments = z.array(input.extend({ id }))

export const doctorTreatmentSnapshot = z.strictObject({
  clinicId: id,
  assignments: z.array(input.extend({ doctorId: id, id })),
})
