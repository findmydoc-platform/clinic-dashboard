import "server-only"
import type { DoctorProfile } from "../model/doctor-profile"

type ClinicDoctorState = {
  doctors: DoctorProfile[]
  doctorSequence: number
  specialtySequence: number
  imageSequence: number
}
const controlledGlobal = globalThis as typeof globalThis & {
  __clinicDashboardDoctorsByClinic?: Map<string, ClinicDoctorState>
}
export const clinicStates = (controlledGlobal.__clinicDashboardDoctorsByClinic ??= new Map<
  string,
  ClinicDoctorState
>())
