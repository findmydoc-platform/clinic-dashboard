import { clinicScopeId } from "@/lib/clinic-scope-id"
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
  clinicId: clinicScopeId,
  assignments: z.array(input.extend({ doctorId: id, id })),
})

const confirmation = z.string().regex(/^[0-9a-f]{64}$/u)
export const pairRequest = z.strictObject({
  change: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("unlink"), assignmentId: id, doctorId: id, offeringId: id }),
    z.strictObject({ kind: z.literal("deactivateDoctor"), doctorId: id }),
    z.strictObject({
      kind: z.literal("deactivateOffer"),
      offeringId: id,
      expectedRevision: z.iso.datetime({ offset: true }),
    }),
  ]),
  confirmation: confirmation.optional(),
})
export const pairApplied = z.strictObject({ clinicId: clinicScopeId, status: z.literal("applied") })
export const pairRefusal = z.union([
  z.strictObject({ code: z.enum(["LAST_PAIR_REQUIRED", "PAIR_CONFLICT"]) }),
  z.strictObject({
    code: z.enum(["PAIR_CONFIRMATION_REQUIRED", "PAIR_CONFIRMATION_STALE"]),
    preview: z.strictObject({
      revision: confirmation,
      affected: z.array(
        z.strictObject({ kind: z.enum(["doctor", "offer"]), id, name: z.string().trim().min(1) }),
      ),
    }),
  }),
])
export type PairRequest = z.infer<typeof pairRequest>
export type PairResult = z.infer<typeof pairRefusal> | z.infer<typeof pairApplied>
export type ChangePair = (input: PairRequest) => Promise<PairResult>
