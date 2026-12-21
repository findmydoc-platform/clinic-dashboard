"use client"

import { z } from "zod"
import { CLINIC_DASHBOARD_CSRF_HEADER, readBrowserCsrfToken } from "@/lib/security/csrf-contract"
import {
  doctorGenderValues,
  doctorLanguageValues,
  doctorSpecializationLevelValues,
  doctorTitleValues,
} from "../model/doctor-profile"
import { DoctorProfileCommandError, type DoctorProfileCommands } from "../model/doctor-profile-commands"
import { doctorTreatmentAssignments, pairApplied, pairRefusal } from "../model/doctor-treatment-contract"

const doctorSpecialtySchema = z.object({
  id: z.string(),
  medicalSpecialtyId: z.string(),
  medicalSpecialtyName: z.string(),
  specializationLevel: z.enum(doctorSpecializationLevelValues),
})
const doctorProfileSchema = z.object({
  active: z.boolean(),
  biography: z.string().optional(),
  experienceYears: z.number().int().nonnegative().optional(),
  firstName: z.string(),
  gender: z.enum(doctorGenderValues),
  id: z.string(),
  image: z
    .object({
      alt: z.string(),
      id: z.string(),
      url: z.string().optional(),
    })
    .optional(),
  languages: z.array(z.enum(doctorLanguageValues)),
  lastName: z.string(),
  qualifications: z.array(z.string()),
  specialties: z.array(doctorSpecialtySchema),
  title: z.enum(doctorTitleValues).optional(),
})
const doctorImageReplaceSchema = z.object({
  cleanupPending: z.boolean(),
  profile: doctorProfileSchema,
})

async function submitRequest(
  endpoint: string,
  method: "PATCH" | "POST",
  body: unknown,
  onAccessFailure?: (failure: "unauthorized" | "forbidden") => void,
) {
  const csrfToken = readBrowserCsrfToken(document.cookie)
  if (!csrfToken) throw new DoctorProfileCommandError("rejected", "Missing request verification.")

  let response: Response
  try {
    response = await fetch(endpoint, {
      body: JSON.stringify(body),
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        [CLINIC_DASHBOARD_CSRF_HEADER]: csrfToken,
      },
      method,
      redirect: "error",
    })
  } catch {
    throw new DoctorProfileCommandError("unknown", "Doctor profile update outcome is unknown.")
  }
  if (response.status === 401 || response.status === 403)
    onAccessFailure?.(response.status === 401 ? "unauthorized" : "forbidden")
  return response
}

async function submitJson(...args: Parameters<typeof submitRequest>) {
  const response = await submitRequest(...args)
  if (!response.ok) {
    if (response.status === 422)
      throw new DoctorProfileCommandError(
        "assignment-required",
        "Assign a doctor and an offer before activation.",
      )
    throw new DoctorProfileCommandError("rejected", "Doctor profile update failed.")
  }

  return response.json().catch(() => null)
}

export function createDoctorProfileApiCommands(
  clinicId: string,
  onAccessFailure?: (failure: "unauthorized" | "forbidden") => void,
): DoctorProfileCommands {
  const clinicPath = `/api/dashboard/clinics/${encodeURIComponent(clinicId)}`
  const base = `${clinicPath}/doctors`
  return {
    async changePair(input) {
      const response = await submitRequest(
        `${clinicPath}/doctor-treatments/change`,
        "POST",
        input,
        onAccessFailure,
      )
      const body: unknown = await response.json().catch(() => null)
      if (response.status === 409) return pairRefusal.parse(body)
      const applied = pairApplied.safeParse(body)
      if (response.status !== 200 || !applied.success || applied.data.clinicId !== clinicId)
        throw new DoctorProfileCommandError("unknown", "Could not verify the change.")
      return applied.data
    },
    async assignTreatments(doctorId, assignments) {
      const saved = await submitJson(
        `${base}/${encodeURIComponent(doctorId)}/treatments`,
        "POST",
        { assignments },
        onAccessFailure,
      )
      return doctorTreatmentAssignments.parse(saved)
    },
    async createDoctor(input) {
      const parsed = doctorProfileSchema.safeParse(await submitJson(base, "POST", input, onAccessFailure))
      if (!parsed.success) {
        throw new DoctorProfileCommandError("unknown", "Doctor profile response was invalid.")
      }
      return parsed.data
    },
    async createSpecialty(doctorId, input) {
      const parsed = doctorSpecialtySchema.safeParse(
        await submitJson(
          `${base}/${encodeURIComponent(doctorId)}/specialties`,
          "POST",
          input,
          onAccessFailure,
        ),
      )
      if (!parsed.success) throw new Error("Doctor specialty response was invalid.")
      return parsed.data
    },
    async replaceImage(doctorId, input) {
      const csrfToken = readBrowserCsrfToken(document.cookie)
      if (!csrfToken) throw new DoctorProfileCommandError("rejected", "Missing request verification.")

      const body = new FormData()
      body.set("alt", input.alt)
      body.set("file", input.file)
      let response: Response
      try {
        response = await fetch(`${base}/${encodeURIComponent(doctorId)}/image`, {
          body,
          credentials: "same-origin",
          headers: { [CLINIC_DASHBOARD_CSRF_HEADER]: csrfToken },
          method: "POST",
          redirect: "error",
        })
      } catch {
        throw new DoctorProfileCommandError("unknown", "Doctor image update outcome is unknown.")
      }
      if (!response.ok) {
        if (response.status === 401 || response.status === 403)
          onAccessFailure?.(response.status === 401 ? "unauthorized" : "forbidden")
        throw new DoctorProfileCommandError("rejected", "Doctor image update failed.")
      }

      const parsed = doctorImageReplaceSchema.safeParse(await response.json().catch(() => null))
      if (!parsed.success) {
        throw new DoctorProfileCommandError("unknown", "Doctor profile response was invalid.")
      }
      return parsed.data
    },
    async updateDoctor(doctorId, input) {
      const parsed = doctorProfileSchema.safeParse(
        await submitJson(`${base}/${encodeURIComponent(doctorId)}`, "PATCH", input, onAccessFailure),
      )
      if (!parsed.success) throw new Error("Doctor profile response was invalid.")
      return parsed.data
    },
    async updateSpecialty(doctorId, assignmentId, input) {
      const parsed = doctorSpecialtySchema.safeParse(
        await submitJson(
          `${base}/${encodeURIComponent(doctorId)}/specialties/${encodeURIComponent(assignmentId)}`,
          "PATCH",
          input,
          onAccessFailure,
        ),
      )
      if (!parsed.success) throw new Error("Doctor specialty response was invalid.")
      return parsed.data
    },
  }
}
