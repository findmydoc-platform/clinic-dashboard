import type { ChangePair } from "./doctor-treatment-contract"
import type {
  DoctorProfile,
  DoctorProfileFields,
  DoctorProfileImageReplaceResult,
  DoctorProfileUpdate,
  DoctorSpecialtyAssignment,
  DoctorSpecialtyInput,
  DoctorTreatmentAssignment,
  DoctorTreatmentInput,
} from "./doctor-profile"

export type DoctorProfileImageInput = Readonly<{
  alt: string
  file: File
}>

export class DoctorProfileCommandError extends Error {
  readonly outcome: "assignment-required" | "rejected" | "unknown"

  constructor(outcome: "assignment-required" | "rejected" | "unknown", message: string) {
    super(message)
    this.name = "DoctorProfileCommandError"
    this.outcome = outcome
  }
}

export type DoctorProfileCommands = Readonly<{
  changePair: ChangePair
  assignTreatments: (
    doctorId: string,
    assignments: readonly DoctorTreatmentInput[],
  ) => Promise<readonly DoctorTreatmentAssignment[]>
  createDoctor: (input: DoctorProfileFields) => Promise<DoctorProfile>
  createSpecialty: (doctorId: string, input: DoctorSpecialtyInput) => Promise<DoctorSpecialtyAssignment>
  replaceImage: (doctorId: string, input: DoctorProfileImageInput) => Promise<DoctorProfileImageReplaceResult>
  updateDoctor: (doctorId: string, input: DoctorProfileUpdate) => Promise<DoctorProfile>
  updateSpecialty: (
    doctorId: string,
    assignmentId: string,
    input: DoctorSpecialtyInput,
  ) => Promise<DoctorSpecialtyAssignment>
}>
