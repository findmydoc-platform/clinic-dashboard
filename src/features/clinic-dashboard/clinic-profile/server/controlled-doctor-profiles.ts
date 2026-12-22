import { controlledTeam, resetControlledTeams } from "./controlled-clinic-state"
import "server-only"

import type {
  DoctorProfile,
  DoctorSpecialtyAssignment,
  MedicalSpecialtyOption,
} from "../model/doctor-profile"
import type { DoctorProfileProvider } from "./doctor-profile-provider"

const controlledMedicalSpecialties = [
  { id: "specialty-cardiology", name: "Cardiology" },
  {
    id: "specialty-interventional-cardiology",
    name: "Interventional Cardiology",
    parentSpecialtyId: "specialty-cardiology",
    parentSpecialtyName: "Cardiology",
  },
  { id: "specialty-dermatology", name: "Dermatology" },
] as const satisfies readonly MedicalSpecialtyOption[]

function cloneSpecialty(specialty: DoctorSpecialtyAssignment): DoctorSpecialtyAssignment {
  return { ...specialty }
}

function cloneDoctor(doctor: DoctorProfile, includeTreatments = false): DoctorProfile {
  return {
    ...doctor,
    languages: [...doctor.languages],
    qualifications: [...doctor.qualifications],
    specialties: doctor.specialties.map(cloneSpecialty),
    treatments: includeTreatments
      ? (doctor.treatments?.map((treatment) => ({ ...treatment })) ?? [])
      : undefined,
  }
}

function findSpecialty(medicalSpecialtyId: string) {
  return controlledMedicalSpecialties.find((specialty) => specialty.id === medicalSpecialtyId)
}

function sortDoctors(left: DoctorProfile, right: DoctorProfile) {
  return (
    left.lastName.localeCompare(right.lastName, "en") || left.firstName.localeCompare(right.firstName, "en")
  )
}

export const resetControlledDoctorProfileProvider = resetControlledTeams

export function createControlledDoctorProfileProvider(
  clinicId = "controlled-clinic",
  scenario?: string,
): DoctorProfileProvider {
  const state = controlledTeam(clinicId, scenario)
  const current = state.team
  return {
    async changePair(input) {
      return state.change(input)
    },
    async assignTreatments(doctorId, assignments) {
      const doctor = current.doctors.find(({ id }) => id === doctorId)
      const offeringIds = new Set(state.offerings().map(({ id }) => id))
      if (!doctor || assignments.some(({ offeringId }) => !offeringIds.has(offeringId)))
        return { ok: false, error: "not-found" }
      const treatments = [...(doctor.treatments ?? [])]
      for (const assignment of assignments) {
        const existing = treatments.find(({ offeringId }) => offeringId === assignment.offeringId)
        if (existing && existing.specializationLevel !== assignment.specializationLevel)
          return { ok: false, error: "invalid-data" }
        if (!existing) {
          treatments.push({ ...assignment, id: `${doctorId}-${assignment.offeringId}` })
        }
      }
      current.doctors = current.doctors.map((candidate) =>
        candidate.id === doctorId ? { ...candidate, treatments } : candidate,
      )
      return { ok: true, value: treatments }
    },
    async loadImage() {
      return { ok: false, error: "not-found" }
    },
    async createDoctor(input) {
      current.doctorSequence += 1
      const doctor = {
        ...input,
        active: false,
        id: `${clinicId === "controlled-clinic" ? "" : `${clinicId}-`}controlled-doctor-${current.doctorSequence}`,
        languages: [...input.languages],
        qualifications: [...input.qualifications],
        specialties: [],
      } satisfies DoctorProfile
      current.doctors = [...current.doctors, doctor]
      return { ok: true, value: cloneDoctor(doctor) }
    },
    async createSpecialty(doctorId, input) {
      const doctor = current.doctors.find((candidate) => candidate.id === doctorId)
      const specialty = findSpecialty(input.medicalSpecialtyId)
      if (!doctor || !specialty) return { error: "not-found", ok: false }
      if (
        doctor.specialties.some((assignment) => assignment.medicalSpecialtyId === input.medicalSpecialtyId)
      ) {
        return { error: "conflict", ok: false }
      }

      current.specialtySequence += 1
      const assignment = {
        id: `controlled-doctor-specialty-${current.specialtySequence}`,
        medicalSpecialtyId: specialty.id,
        medicalSpecialtyName: specialty.name,
        specializationLevel: input.specializationLevel,
      } satisfies DoctorSpecialtyAssignment
      current.doctors = current.doctors.map((candidate) =>
        candidate.id === doctorId
          ? { ...candidate, specialties: [...candidate.specialties, assignment] }
          : candidate,
      )
      return { ok: true, value: assignment }
    },
    async loadDirectory(options) {
      return {
        ok: true,
        value: {
          doctors: current.doctors
            .map((doctor) => cloneDoctor(doctor, options?.includeTreatments))
            .sort(sortDoctors),
          medicalSpecialties: controlledMedicalSpecialties.map((specialty) => ({ ...specialty })),
          ...(options?.includeTreatments ? { treatmentAssignmentStatus: "ready" as const } : {}),
          status: "ready",
        },
      }
    },
    async replaceImage(doctorId, input) {
      const doctor = current.doctors.find((candidate) => candidate.id === doctorId)
      if (!doctor) return { error: "not-found", ok: false }

      current.imageSequence += 1
      const updated = {
        ...doctor,
        image: {
          alt: input.alt,
          id: `controlled-doctor-image-${current.imageSequence}`,
        },
      } satisfies DoctorProfile
      current.doctors = current.doctors.map((candidate) => (candidate.id === doctorId ? updated : candidate))
      return {
        ok: true,
        value: {
          cleanupPending: false,
          profile: cloneDoctor(updated),
        },
      }
    },
    async updateDoctor(doctorId, input) {
      const doctor = current.doctors.find((candidate) => candidate.id === doctorId)
      if (!doctor) return { error: "not-found", ok: false }

      if (doctor.active && input.active === false) return { ok: false, error: "conflict" }
      if (input.active && !doctor.active && !doctor.treatments?.length)
        return { ok: false, error: "assignment-required" }
      const { biography, experienceYears, title, ...fields } = input
      const updated = {
        ...doctor,
        ...fields,
        biography: biography === null ? undefined : (biography ?? doctor.biography),
        experienceYears: experienceYears === null ? undefined : (experienceYears ?? doctor.experienceYears),
        languages: input.languages ? [...input.languages] : doctor.languages,
        qualifications: input.qualifications ? [...input.qualifications] : doctor.qualifications,
        title: title === null ? undefined : (title ?? doctor.title),
      } satisfies DoctorProfile
      current.doctors = current.doctors.map((candidate) => (candidate.id === doctorId ? updated : candidate))
      return { ok: true, value: cloneDoctor(updated) }
    },
    async updateSpecialty(doctorId, assignmentId, input) {
      const doctor = current.doctors.find((candidate) => candidate.id === doctorId)
      const specialty = findSpecialty(input.medicalSpecialtyId)
      const assignment = doctor?.specialties.find((candidate) => candidate.id === assignmentId)
      if (!doctor || !specialty || !assignment) return { error: "not-found", ok: false }
      if (
        doctor.specialties.some(
          (candidate) =>
            candidate.id !== assignmentId && candidate.medicalSpecialtyId === input.medicalSpecialtyId,
        )
      ) {
        return { error: "conflict", ok: false }
      }

      const updatedAssignment = {
        ...assignment,
        medicalSpecialtyId: specialty.id,
        medicalSpecialtyName: specialty.name,
        specializationLevel: input.specializationLevel,
      } satisfies DoctorSpecialtyAssignment
      current.doctors = current.doctors.map((candidate) =>
        candidate.id === doctorId
          ? {
              ...candidate,
              specialties: candidate.specialties.map((specialtyAssignment) =>
                specialtyAssignment.id === assignmentId ? updatedAssignment : specialtyAssignment,
              ),
            }
          : candidate,
      )
      return { ok: true, value: updatedAssignment }
    },
  }
}
