import "server-only"

import type { NextRequest, NextResponse } from "next/server"
import { isControlledAuthTestMode } from "@/lib/env"
import type { ClinicDashboardAccessResult, ClinicDashboardCapability } from "../model/auth"
import { resolveAccessForSession, resolveMutableClinicDashboardAccess } from "./access"
import { getClinicDashboardSession, readVerifiedSupabaseSession } from "./session"
import { createRouteSupabaseClient, type RouteSupabaseClient } from "./supabase-client"

function unavailableAccess(routeClient: RouteSupabaseClient) {
  return {
    applyToResponse: (response: NextResponse) =>
      routeClient.applyToResponse(response, { preserveSession: true }),
    status: "temporarily-unavailable",
  } as const
}

type ClinicDashboardRouteAccess =
  | Readonly<{
      accessToken: string
      applyToResponse: (response: NextResponse) => NextResponse
      capabilities: readonly ClinicDashboardCapability[]
      clinicName: string
      replyEmail: string
      clinicId: string
      status: "approved"
    }>
  | Readonly<{
      applyToResponse: (response: NextResponse) => NextResponse
      status: Exclude<ClinicDashboardAccessResult["status"], "approved">
    }>

export async function resolveClinicDashboardRouteAccess(
  request: NextRequest,
  requiredCapability?: ClinicDashboardCapability,
  targetClinicId?: string,
): Promise<ClinicDashboardRouteAccess> {
  const requestedClinicId =
    targetClinicId ??
    /^\/api\/dashboard\/clinics\/([A-Za-z0-9._~-]{1,100})\//u.exec(request.nextUrl.pathname)?.[1]
  if (isControlledAuthTestMode()) {
    const applyToResponse = (response: NextResponse) => response
    const session = await getClinicDashboardSession(request.cookies).catch(() => "unavailable" as const)
    if (session === "unavailable") return { applyToResponse, status: "temporarily-unavailable" }
    const access = await resolveAccessForSession(session)

    if (access.status === "approved") {
      const clinic = access.context.clinics.find(({ id }) => id === requestedClinicId)
      if (!clinic || (requiredCapability && !clinic.capabilities.includes(requiredCapability))) {
        return { applyToResponse, status: "denied" }
      }
      return session
        ? {
            accessToken: session.accessToken,
            applyToResponse,
            capabilities: clinic.capabilities,
            clinicId: clinic.id,
            clinicName: clinic.name,
            replyEmail: access.context.principal.email,
            status: "approved",
          }
        : { applyToResponse, status: "unauthenticated" }
    }

    return { applyToResponse, status: access.status }
  }

  const routeClient = createRouteSupabaseClient(request)
  const access = await resolveMutableClinicDashboardAccess(routeClient.client)
  if (access.status === "temporarily-unavailable") return unavailableAccess(routeClient)
  if (access.status !== "approved") {
    return { applyToResponse: routeClient.applyToResponse, status: access.status }
  }
  const clinic = access.context.clinics.find(({ id }) => id === requestedClinicId)
  if (!clinic || (requiredCapability && !clinic.capabilities.includes(requiredCapability))) {
    return { applyToResponse: routeClient.applyToResponse, status: "denied" }
  }

  const session = await readVerifiedSupabaseSession(routeClient.client, "propagate").catch(
    () => "unavailable" as const,
  )
  if (session === "unavailable") return unavailableAccess(routeClient)
  return session
    ? {
        accessToken: session.accessToken,
        applyToResponse: routeClient.applyToResponse,
        capabilities: clinic.capabilities,
        clinicId: clinic.id,
        clinicName: clinic.name,
        replyEmail: access.context.principal.email,
        status: "approved",
      }
    : { applyToResponse: routeClient.applyToResponse, status: "unauthenticated" }
}

export function resolveClinicDashboardMutationAccess(request: NextRequest) {
  return resolveClinicDashboardRouteAccess(request)
}

export async function resolveClinicDashboardPersonalRouteAccess(request: NextRequest) {
  const controlled = isControlledAuthTestMode()
  const routeClient = controlled ? undefined : createRouteSupabaseClient(request)
  const applyToResponse = routeClient?.applyToResponse ?? ((response: NextResponse) => response)
  const access = controlled
    ? await resolveAccessForSession(await getClinicDashboardSession(request.cookies))
    : await resolveMutableClinicDashboardAccess(routeClient!.client)
  if (routeClient && access.status === "temporarily-unavailable") return unavailableAccess(routeClient)
  if (access.status !== "approved") return { applyToResponse, status: access.status } as const
  const session = controlled
    ? await getClinicDashboardSession(request.cookies)
    : await readVerifiedSupabaseSession(routeClient!.client, "propagate").catch(() => "unavailable" as const)
  if (session === "unavailable") return unavailableAccess(routeClient!)
  return session
    ? ({
        applyToResponse,
        status: "approved",
        accessToken: session.accessToken,
        principalId: access.context.principal.id,
        clinicIds: access.context.clinics.map(({ id }) => id),
      } as const)
    : ({ applyToResponse, status: "unauthenticated" } as const)
}
