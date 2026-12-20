"use client"

import { CLINIC_DASHBOARD_CSRF_HEADER, readBrowserCsrfToken } from "@/lib/security/csrf-contract"
import {
  isClinicDashboardAuthRedirect,
  parseClinicDashboardAuthErrorCode,
  type ClinicDashboardAuthErrorCode,
} from "../model/auth"

export type ClinicDashboardAuthEndpoint =
  | "/api/auth/callback"
  | "/api/auth/invite/complete"
  | "/api/auth/login"
  | "/api/auth/logout"
  | "/api/auth/password/reset"
  | "/api/auth/password/reset/complete"

export type ClinicDashboardAuthApiResult =
  | Readonly<{ body: Record<string, unknown>; ok: true }>
  | Readonly<{ code: ClinicDashboardAuthErrorCode; ok: false }>

export type ClinicDashboardReauthenticationResult = Readonly<{
  status: "invalid-credentials" | "reauthenticated" | "session-ended" | "temporarily-unavailable"
}>

export type ClinicDashboardReauthenticationCommand = (
  password: string,
) => Promise<ClinicDashboardReauthenticationResult>

function isAuthResponseBody(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export async function submitClinicDashboardAuthAction(
  endpoint: ClinicDashboardAuthEndpoint,
  body: Record<string, string>,
): Promise<ClinicDashboardAuthApiResult> {
  const csrfToken = readBrowserCsrfToken(document.cookie)

  if (!csrfToken) return { code: "REQUEST_REJECTED", ok: false }

  try {
    const response = await fetch(endpoint, {
      body: JSON.stringify(body),
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        [CLINIC_DASHBOARD_CSRF_HEADER]: csrfToken,
      },
      method: "POST",
      redirect: "error",
    })
    const responseBody: unknown = await response.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) return null
      throw error
    })
    const fallback = response.status === 503 ? "SERVICE_TEMPORARILY_UNAVAILABLE" : "REQUEST_REJECTED"
    if (!isAuthResponseBody(responseBody)) return { code: fallback, ok: false }
    if (!response.ok) {
      const code = parseClinicDashboardAuthErrorCode(responseBody.code)
      return { code: code ?? fallback, ok: false }
    }

    const isSuccess =
      endpoint === "/api/auth/password/reset"
        ? responseBody.accepted === true
        : isClinicDashboardAuthRedirect(responseBody.redirectTo)
    return isSuccess ? { body: responseBody, ok: true } : { code: "REQUEST_REJECTED", ok: false }
  } catch {
    return { code: "SERVICE_TEMPORARILY_UNAVAILABLE", ok: false }
  }
}

export const reauthenticateClinicDashboardSession: ClinicDashboardReauthenticationCommand = async (
  password,
) => {
  const csrfToken = readBrowserCsrfToken(document.cookie)
  if (!csrfToken) return { status: "temporarily-unavailable" }

  try {
    const response = await fetch("/api/auth/reauthenticate", {
      body: JSON.stringify({ password }),
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        [CLINIC_DASHBOARD_CSRF_HEADER]: csrfToken,
      },
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    })
    const responseBody: unknown = await response.json()
    if (!isAuthResponseBody(responseBody)) return { status: "temporarily-unavailable" }
    if (response.ok) {
      return responseBody.reauthenticated === true
        ? { status: "reauthenticated" }
        : { status: "temporarily-unavailable" }
    }
    if (responseBody.code === "INVALID_CREDENTIALS") return { status: "invalid-credentials" }
    if (responseBody.code === "ACCOUNT_UNAVAILABLE") return { status: "session-ended" }
    return { status: "temporarily-unavailable" }
  } catch {
    return { status: "temporarily-unavailable" }
  }
}
