import { clinicStates } from "./controlled-doctor-state"
import "server-only"
import { createHash } from "node:crypto"
import type { PairRequest, PairResult } from "../model/doctor-treatment-contract"
import type { DoctorProfileProviderResult, DoctorProfileChangeError } from "./doctor-profile-provider"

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

export function changeControlledPair(
  clinicId: string,
  { change, confirmation }: PairRequest,
): DoctorProfileProviderResult<PairResult, DoctorProfileChangeError> {
  const state = clinicStates.get(clinicId)
  const offers = offeringsForClinic(clinicId)
  if (!state) return { ok: false, error: "not-found" }
  const doctors = state.doctors
  const target = change.kind === "deactivateOffer" ? undefined : doctors.find((d) => d.id === change.doctorId)
  const offer =
    change.kind === "deactivateDoctor" ? undefined : offers.find((o) => o.id === change.offeringId)
  if (change.kind === "deactivateOffer" ? !offer : !target) return { ok: false, error: "not-found" }
  if (
    (change.kind === "deactivateOffer" && offer?.revision !== change.expectedRevision) ||
    (change.kind === "unlink" &&
      !target?.treatments?.some((t) => t.id === change.assignmentId && t.offeringId === offer?.id))
  )
    return { ok: true, value: { code: "PAIR_CONFLICT" } }
  const active = doctors.flatMap((doctor) =>
    doctor.active
      ? (doctor.treatments ?? [])
          .filter((link) => offers.some((o) => o.active && o.id === link.offeringId))
          .map((link) => ({ ...link, doctorId: doctor.id }))
      : [],
  )
  const kept = active.filter((link) =>
    change.kind === "unlink"
      ? link.id !== change.assignmentId
      : change.kind === "deactivateDoctor"
        ? link.doctorId !== change.doctorId
        : link.offeringId !== change.offeringId,
  )
  if (active.length && !kept.length) return { ok: true, value: { code: "LAST_PAIR_REQUIRED" } }
  const lostDoctors = doctors.filter(
    (d) => active.some((link) => link.doctorId === d.id) && !kept.some((link) => link.doctorId === d.id),
  )
  const lostOffers = offers.filter(
    (o) => active.some((link) => link.offeringId === o.id) && !kept.some((link) => link.offeringId === o.id),
  )
  const affected = [
    ...lostDoctors
      .filter((d) => change.kind !== "deactivateDoctor" || d !== target)
      .map((d) => ({ kind: "doctor" as const, id: d.id, name: `${d.firstName} ${d.lastName}` })),
    ...lostOffers
      .filter((o) => change.kind !== "deactivateOffer" || o !== offer)
      .map((o) => ({ kind: "offer" as const, id: o.id, name: o.treatment.name })),
  ]
  const revision = createHash("sha256")
    .update(JSON.stringify({ clinicId, change, lostDoctors, lostOffers }))
    .digest("hex")
  if (confirmation !== revision && (affected.length || confirmation))
    return {
      ok: true,
      value: {
        code: confirmation ? "PAIR_CONFIRMATION_STALE" : "PAIR_CONFIRMATION_REQUIRED",
        preview: { revision, affected },
      },
    }
  state.doctors = doctors.map((d) => ({
    ...d,
    active: d.active && !lostDoctors.includes(d) && !(change.kind === "deactivateDoctor" && d === target),
    treatments:
      change.kind === "unlink" && d === target
        ? d.treatments?.filter((link) => link.id !== change.assignmentId)
        : d.treatments,
  }))
  controlledOfferingsByClinic().set(
    clinicId,
    offers.map((o) =>
      lostOffers.includes(o) || (change.kind === "deactivateOffer" && o === offer)
        ? { ...o, active: false, revision: nextRevision(o.revision) }
        : o,
    ),
  )
  return { ok: true, value: { status: "applied", clinicId } }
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
