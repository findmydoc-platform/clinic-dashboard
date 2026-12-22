import "server-only"

import { withWebsiteDeploymentAccess } from "@/lib/website-deployment-access"

import { z } from "zod"
import { validateEnvironment } from "@/lib/env"
import { offerDetailsSchema } from "../model/offer-details"
import type {
  ClinicTreatmentCreateInput,
  ClinicTreatmentOffering,
  ClinicTreatmentUpdateInput,
  MasterTreatment,
} from "../model/clinic-treatment"
import type {
  ClinicTreatmentChangeError,
  ClinicTreatmentProvider,
  ClinicTreatmentReadError,
} from "./clinic-treatment-provider"

const masterTreatmentSchema = z.object({
  descriptionText: z.string(),
  id: z.string(),
  name: z.string().min(1),
})
const offeringSchema = z.object({
  active: z.boolean(),
  id: z.string(),
  offerDetails: offerDetailsSchema.optional(),
  priceEUR: z.number().nonnegative(),
  revision: z.string().datetime({ offset: true }),
  treatment: masterTreatmentSchema,
})
const snapshotSchema = z.object({
  catalogue: z.array(masterTreatmentSchema),
  offerings: z.array(offeringSchema),
})

type PayloadResponse =
  | Readonly<{ ok: true; value: unknown }>
  | Readonly<{ ok: false; assignmentRequired?: boolean; status?: number }>

function endpoint(clinicId: string) {
  return new URL(
    `/api/clinic-dashboard/clinics/${encodeURIComponent(clinicId)}/treatments`,
    validateEnvironment().PAYLOAD_API_URL,
  )
}

function requestHeaders(accessToken: string) {
  return {
    Accept: "application/json",
    "X-Findmydoc-Clinic-Scope-Contract": "clinic-scope-v1",
    "X-Findmydoc-Clinic-Treatments-Contract": "clinic-treatments-v2",
    Authorization: `Bearer ${accessToken}`,
  }
}

function readErrorForStatus(status: number | undefined): ClinicTreatmentReadError {
  if (status === 401) return "unauthorized"
  if (status === 403) return "forbidden"
  return "temporarily-unavailable"
}

function changeErrorForStatus(status: number | undefined): ClinicTreatmentChangeError {
  if (status === 401) return "unauthorized"
  if (status === 403) return "forbidden"
  if (status === 404) return "not-found"
  if (status === 400 || status === 422) return "invalid-input"
  if (status === 409) return "conflict"
  return "temporarily-unavailable"
}

async function requestPayloadJson(
  target: URL,
  accessToken: string,
  init: RequestInit,
  fetcher: typeof fetch,
): Promise<PayloadResponse> {
  try {
    const response = await fetcher(target, {
      ...init,
      cache: "no-store",
      headers: {
        ...requestHeaders(accessToken),
        ...init.headers,
      },
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    })
    if (!response.ok) {
      const failure = response.status === 422 ? await response.json().catch(() => null) : null
      return {
        ok: false,
        status: response.status,
        assignmentRequired: failure?.error?.code === "ASSIGNMENT_REQUIRED",
      }
    }
    return { ok: true, value: await response.json().catch(() => null) }
  } catch {
    return { ok: false }
  }
}

function mutationInit(method: "PATCH" | "POST", body: Record<string, unknown>): RequestInit {
  return {
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
    method,
  }
}

function mapMasterTreatment(treatment: z.infer<typeof masterTreatmentSchema>): MasterTreatment {
  return treatment
}

function mapOffering(offering: z.infer<typeof offeringSchema>): ClinicTreatmentOffering {
  return {
    active: offering.active,
    id: offering.id,
    offerDetails: offering.offerDetails,
    price: offering.priceEUR,
    revision: offering.revision,
    treatment: mapMasterTreatment(offering.treatment),
  }
}

export function createPayloadClinicTreatmentProvider(
  accessToken: string,
  clinicId: string,
  sourceFetch: typeof fetch = fetch,
): ClinicTreatmentProvider {
  const fetcher = withWebsiteDeploymentAccess(sourceFetch)
  const target = endpoint(clinicId)
  return {
    async createTreatment(input: ClinicTreatmentCreateInput) {
      const response = await requestPayloadJson(
        target,
        accessToken,
        mutationInit("POST", {
          offerDetails: input.offerDetails,
          priceEUR: input.price,
          treatmentId: input.treatmentId,
        }),
        fetcher,
      )
      if (!response.ok) return { error: changeErrorForStatus(response.status), ok: false }
      const parsed = offeringSchema.safeParse(response.value)
      return parsed.success
        ? { ok: true, value: mapOffering(parsed.data) }
        : { error: "invalid-data", ok: false }
    },

    async loadTreatments() {
      const response = await requestPayloadJson(target, accessToken, {}, fetcher)
      if (!response.ok) return { error: readErrorForStatus(response.status), ok: false }
      const parsed = snapshotSchema.safeParse(response.value)
      if (!parsed.success) return { error: "temporarily-unavailable", ok: false }

      return {
        ok: true,
        value: {
          catalogue: parsed.data.catalogue.map(mapMasterTreatment),
          offerings: parsed.data.offerings.map(mapOffering),
          status: "ready",
        },
      }
    },

    async updateTreatment(offeringId: string, input: ClinicTreatmentUpdateInput) {
      const response = await requestPayloadJson(
        target,
        accessToken,
        mutationInit("PATCH", {
          active: input.active,
          expectedRevision: input.expectedRevision,
          offerDetails: input.offerDetails,
          offeringId,
          priceEUR: input.price,
        }),
        fetcher,
      )
      if (!response.ok)
        return {
          error: response.assignmentRequired ? "assignment-required" : changeErrorForStatus(response.status),
          ok: false,
        }
      const parsed = offeringSchema.safeParse(response.value)
      return parsed.success
        ? { ok: true, value: mapOffering(parsed.data) }
        : { error: "invalid-data", ok: false }
    },
  }
}
