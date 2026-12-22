import "server-only"
import { createHash } from "node:crypto"
import type { PairRequest, PairResult } from "../model/doctor-treatment-contract"
import type { DoctorProfileProviderResult, DoctorProfileChangeError } from "./doctor-profile-provider"

import type { ClinicTreatmentOffering } from "../model/clinic-treatment"
import type { DoctorProfile } from "../model/doctor-profile"

export const catalogue = [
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

type ClinicDoctorState = {
  doctors: DoctorProfile[]
  doctorSequence: number
  specialtySequence: number
  imageSequence: number
}
const initialControlledDoctors = [
  {
    active: true,
    biography: "Cardiologist focused on clear, patient-centred treatment planning.",
    experienceYears: 12,
    firstName: "Amelia",
    gender: "female",
    id: "controlled-doctor-1",
    languages: ["english", "german"],
    lastName: "Carter",
    qualifications: ["MD", "FESC"],
    specialties: [
      {
        id: "controlled-doctor-specialty-1",
        medicalSpecialtyId: "specialty-cardiology",
        medicalSpecialtyName: "Cardiology",
        specializationLevel: "specialist",
      },
    ],
    title: "dr",
  },
] as const satisfies readonly DoctorProfile[]

export function nextRevision(previous?: string) {
  const previousTime = previous ? Date.parse(previous) : 0
  return new Date(Math.max(Date.now(), previousTime + 1)).toISOString()
}

type ClinicState = { team: ClinicDoctorState; offerings: ClinicTreatmentOffering[] }
const host = globalThis as typeof globalThis & { __controlledClinicTeams?: Map<string, ClinicState> }
const clinics = (host.__controlledClinicTeams ??= new Map<string, ClinicState>())
export function resetControlledTeams() {
  clinics.clear()
}
export function controlledTeam(clinicId: string, scenario?: string) {
  const key = JSON.stringify([clinicId, scenario])
  let clinic = clinics.get(key)
  if (!clinic) {
    const team: ClinicDoctorState = {
      doctors: initialControlledDoctors.map((doctor) => ({
        ...structuredClone(doctor),
        treatments: [
          {
            id: `${clinicId}-assignment-1`,
            offeringId: clinicId === "controlled-clinic" ? "controlled-offering-1" : `${clinicId}-offering-1`,
            specializationLevel: "specialist",
          },
        ],
        ...(clinicId === "controlled-clinic" ? {} : { firstName: "Noah", lastName: "Bennett" }),
        id: clinicId === "controlled-clinic" ? doctor.id : `${clinicId}-${doctor.id}`,
      })),
      doctorSequence: 1,
      specialtySequence: 1,
      imageSequence: 0,
    }

    clinic = { team, offerings: initialOfferings(clinicId) }
    clinics.set(key, clinic)
  }
  const current = clinic
  return {
    team: current.team,
    offerings: () => structuredClone(current.offerings),
    replaceOffers: (offers: ClinicTreatmentOffering[]) => {
      current.offerings = structuredClone(offers)
    },
    assigned: (id: string) =>
      current.team.doctors.some((doctor) => doctor.treatments?.some((row) => row.offeringId === id)),
    change: (input: PairRequest) => changeControlledPair(current, clinicId, input),
  }
}
function changeControlledPair(
  clinic: ClinicState,
  clinicId: string,
  { change, confirmation }: PairRequest,
): DoctorProfileProviderResult<PairResult, DoctorProfileChangeError> {
  const { team: state, offerings: offers } = clinic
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
  clinic.offerings = offers.map((o) =>
    lostOffers.includes(o) || (change.kind === "deactivateOffer" && o === offer)
      ? { ...o, active: false, revision: nextRevision(o.revision) }
      : o,
  )
  return { ok: true, value: { status: "applied", clinicId } }
}
