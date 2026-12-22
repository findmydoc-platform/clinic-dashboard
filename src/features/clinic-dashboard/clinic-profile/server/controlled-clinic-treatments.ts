import "server-only"
import { controlledTeam, resetControlledTeams, catalogue, nextRevision } from "./controlled-clinic-state"
import type { ClinicTreatmentsSnapshot } from "../model/clinic-treatment"
import type { ClinicTreatmentProvider } from "./clinic-treatment-provider"
export const resetControlledClinicTreatmentProviders = resetControlledTeams
export function createControlledClinicTreatmentProvider(
  clinicId: string,
  scenario?: string,
): ClinicTreatmentProvider {
  const state = controlledTeam(clinicId, scenario)
  const snapshot = (): ClinicTreatmentsSnapshot => ({
    catalogue,
    offerings: state.offerings(),
    status: "ready",
  })

  return {
    async createTreatment(input) {
      const offerings = state.offerings()
      if (offerings.some((offering) => offering.treatment.id === input.treatmentId)) {
        return { error: "conflict", ok: false }
      }
      const treatment = catalogue.find((candidate) => candidate.id === input.treatmentId)
      if (!treatment) return { error: "invalid-input", ok: false }

      const offering = {
        active: false,
        id: `${clinicId}-offering-${offerings.length + 1}`,
        offerDetails: input.offerDetails,
        price: input.price,
        revision: nextRevision(),
        treatment,
      }
      state.replaceOffers([...offerings, offering])
      return { ok: true, value: structuredClone(offering) }
    },
    async loadTreatments() {
      return { ok: true, value: snapshot() }
    },
    async updateTreatment(offeringId, input) {
      const offerings = state.offerings()
      const existing = offerings.find((offering) => offering.id === offeringId)
      if (!existing) return { error: "not-found", ok: false }
      if (existing.revision !== input.expectedRevision) return { error: "conflict", ok: false }

      if (existing.active && !input.active) return { ok: false, error: "conflict" }
      if (input.active && !existing.active && !state.assigned(offeringId))
        return { ok: false, error: "assignment-required" }
      const offering = {
        ...existing,
        active: input.active,
        offerDetails: input.offerDetails ?? existing.offerDetails,
        price: input.price,
        revision: nextRevision(existing.revision),
      }
      state.replaceOffers(offerings.map((candidate) => (candidate.id === offeringId ? offering : candidate)))
      return { ok: true, value: structuredClone(offering) }
    },
  }
}
