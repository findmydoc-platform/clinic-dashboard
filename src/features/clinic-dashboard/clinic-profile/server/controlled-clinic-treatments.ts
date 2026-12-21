import { clinicStates } from "./controlled-doctor-state"
import "server-only"

import type { ClinicTreatmentOffering, ClinicTreatmentsSnapshot } from "../model/clinic-treatment"
import type { ClinicTreatmentProvider } from "./clinic-treatment-provider"

const catalogue = [
  {
    descriptionText: "A central treatment description used for controlled integration tests.",
    id: "controlled-treatment-1",
    name: "Controlled treatment",
  },
  {
    descriptionText: "Another central treatment available to assign to the clinic.",
    id: "controlled-treatment-2",
    name: "Available controlled treatment",
  },
] as const

const initialOfferings = (clinicId: string): ClinicTreatmentOffering[] => [
  {
    active: true,
    id: clinicId === "controlled-clinic" ? "controlled-offering-1" : `${clinicId}-offering-1`,
    price: clinicId === "controlled-second-clinic" ? 475 : 250,
    revision: "2026-01-01T00:00:00.000Z",
    treatment: catalogue[clinicId === "controlled-second-clinic" ? 1 : 0],
  },
]

function controlledOfferingsByClinic() {
  const controlledGlobal = globalThis as typeof globalThis & {
    __clinicDashboardTreatmentOfferingsByClinic?: Map<string, ClinicTreatmentOffering[]>
  }
  controlledGlobal.__clinicDashboardTreatmentOfferingsByClinic ??= new Map()
  return controlledGlobal.__clinicDashboardTreatmentOfferingsByClinic
}

function offeringsForClinic(clinicId: string) {
  const offeringsByClinic = controlledOfferingsByClinic()
  const current = offeringsByClinic.get(clinicId)
  if (current) return current
  const seeded = initialOfferings(clinicId)
  offeringsByClinic.set(clinicId, seeded)
  return seeded
}

function nextRevision(previous?: string) {
  const previousTime = previous ? Date.parse(previous) : 0
  return new Date(Math.max(Date.now(), previousTime + 1)).toISOString()
}

export function resetControlledClinicTreatmentProviders() {
  controlledOfferingsByClinic().clear()
}

export function createControlledClinicTreatmentProvider(clinicId: string): ClinicTreatmentProvider {
  const offeringsByClinic = controlledOfferingsByClinic()
  const snapshot = (): ClinicTreatmentsSnapshot => ({
    catalogue,
    offerings: offeringsForClinic(clinicId).map((offering) => ({
      ...offering,
      treatment: { ...offering.treatment },
    })),
    status: "ready",
  })

  return {
    async createTreatment(input) {
      const offerings = offeringsForClinic(clinicId)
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
      offeringsByClinic.set(clinicId, [...offerings, offering])
      return { ok: true, value: offering }
    },
    async loadTreatments() {
      return { ok: true, value: snapshot() }
    },
    async updateTreatment(offeringId, input) {
      const offerings = offeringsForClinic(clinicId)
      const existing = offerings.find((offering) => offering.id === offeringId)
      if (!existing) return { error: "not-found", ok: false }
      if (existing.revision !== input.expectedRevision) return { error: "conflict", ok: false }

      if (
        input.active &&
        !existing.active &&
        !clinicStates
          .get(clinicId)
          ?.doctors.some((doctor) => doctor.treatments?.some((row) => row.offeringId === offeringId))
      )
        return { ok: false, error: "assignment-required" }
      const offering = {
        ...existing,
        active: input.active,
        offerDetails: input.offerDetails ?? existing.offerDetails,
        price: input.price,
        revision: nextRevision(existing.revision),
      }
      offeringsByClinic.set(
        clinicId,
        offerings.map((candidate) => (candidate.id === offeringId ? offering : candidate)),
      )
      return { ok: true, value: offering }
    },
  }
}
