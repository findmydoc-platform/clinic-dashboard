import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"
import type { NextRequest, NextResponse } from "next/server"
import { isControlledAuthTestMode, isLocalInquiryAcceptanceMode } from "@/lib/env"
import { withControlledProfileScenario } from "../../controlled-profile-scenario"
import { createProxySupabaseClient, createReadOnlySupabaseClient } from "./supabase-client"

const CONTROLLED_SESSION_COOKIE = "clinic_dashboard_controlled_session"
const CONTROLLED_SESSION_VALUE = "controlled-clinic-staff"
const CONTROLLED_CONTACT_REAUTH_COOKIE = "clinic_dashboard_controlled_contact_reauth"
const CONTROLLED_CONTACT_REAUTH_MAX_AGE_SECONDS = 300

type CookieSource = Readonly<{
  get: (name: string) => Readonly<{ value: string }> | undefined
  getAll: () => readonly Readonly<{ name: string; value: string }>[]
}>

export type VerifiedClinicSession = Readonly<{
  accessToken: string
  email: string
  isClinicAccount: boolean
  subject: string
}>

function readUserType(claims: Record<string, unknown>) {
  const appMetadata = claims.app_metadata
  if (!appMetadata || typeof appMetadata !== "object" || !("user_type" in appMetadata)) return undefined
  return typeof appMetadata.user_type === "string" ? appMetadata.user_type : undefined
}

const invalidSessionCodes = new Set([
  "bad_jwt",
  "invalid_jwt",
  "session_expired",
  "session_not_found",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "user_banned",
  "user_not_found",
])

export function isInvalidSessionError(error: unknown) {
  if (!error || typeof error !== "object") return false
  if ("name" in error && error.name === "AuthSessionMissingError") return true
  return "code" in error && typeof error.code === "string" && invalidSessionCodes.has(error.code)
}

export async function verifyProxySession(request: NextRequest) {
  const proxy = createProxySupabaseClient(request)
  let status: "authenticated" | "unauthenticated" | "temporarily-unavailable"
  try {
    const { data, error } = await proxy.client.auth.getClaims()
    if (error) throw error
    status = data?.claims?.sub ? "authenticated" : "unauthenticated"
  } catch (error) {
    status =
      proxy.hasSessionCookie && !isInvalidSessionError(error) ? "temporarily-unavailable" : "unauthenticated"
  }
  return { status, response: proxy.getResponse(status === "temporarily-unavailable") }
}

export async function readVerifiedSupabaseSession(
  client: SupabaseClient,
  onFailure: "ignore" | "propagate" = "ignore",
): Promise<VerifiedClinicSession | undefined> {
  const { data: claimsData, error: claimsError } = await client.auth.getClaims()
  if (claimsError && onFailure === "propagate" && !isInvalidSessionError(claimsError)) throw claimsError
  const claims = claimsData?.claims as Record<string, unknown> | undefined
  if (claimsError || !claims || typeof claims.sub !== "string" || typeof claims.email !== "string") {
    return undefined
  }

  const { data: sessionData, error: sessionError } = await client.auth.getSession()
  if (sessionError && onFailure === "propagate" && !isInvalidSessionError(sessionError)) throw sessionError
  const accessToken = sessionData?.session?.access_token
  if (sessionError || !accessToken) return undefined

  return {
    accessToken,
    email: claims.email,
    isClinicAccount: readUserType(claims) === "clinic",
    subject: claims.sub,
  }
}

export async function getClinicDashboardSession(
  cookieSource: CookieSource,
  onFailure: "ignore" | "propagate" = "ignore",
): Promise<VerifiedClinicSession | undefined> {
  if (isControlledAuthTestMode()) {
    return cookieSource.get(CONTROLLED_SESSION_COOKIE)?.value === CONTROLLED_SESSION_VALUE
      ? {
          accessToken: withControlledProfileScenario(
            cookieSource.get("clinic_dashboard_controlled_access_state")?.value === "denied"
              ? "controlled-denied"
              : cookieSource.get("clinic_dashboard_controlled_access_state")?.value === "outage"
                ? "controlled-outage"
                : isLocalInquiryAcceptanceMode()
                  ? (process.env.CLINIC_DASHBOARD_LOCAL_ACCEPTANCE_TOKEN ?? "")
                  : cookieSource.get("clinic_dashboard_controlled_clinics")?.value === "many"
                    ? "controlled-many"
                    : cookieSource.get("clinic_dashboard_controlled_clinics")?.value === "empty"
                      ? "controlled-empty"
                      : "controlled-access-token",
            isLocalInquiryAcceptanceMode()
              ? undefined
              : cookieSource.get("clinic_dashboard_controlled_profile_scenario")?.value,
          ),
          email: "clinic-staff@example.com",
          isClinicAccount: true,
          subject: "controlled-clinic-staff",
        }
      : undefined
  }

  return readVerifiedSupabaseSession(createReadOnlySupabaseClient(cookieSource), onFailure)
}

export function setControlledSessionCookie(response: NextResponse) {
  response.cookies.set({
    httpOnly: true,
    name: CONTROLLED_SESSION_COOKIE,
    path: "/",
    sameSite: "lax",
    secure: false,
    value: CONTROLLED_SESSION_VALUE,
  })
}

export function setControlledContactReauthenticationCookie(response: NextResponse) {
  response.cookies.set({
    httpOnly: true,
    maxAge: CONTROLLED_CONTACT_REAUTH_MAX_AGE_SECONDS,
    name: CONTROLLED_CONTACT_REAUTH_COOKIE,
    path: "/",
    sameSite: "lax",
    secure: false,
    value: String(Math.floor(Date.now() / 1_000)),
  })
}

export function clearControlledContactReauthenticationCookie(response: NextResponse) {
  response.cookies.set({
    httpOnly: true,
    maxAge: 0,
    name: CONTROLLED_CONTACT_REAUTH_COOKIE,
    path: "/",
    sameSite: "lax",
    secure: false,
    value: "",
  })
}

function hasFreshControlledContactReauthentication(cookieSource: Pick<CookieSource, "get">) {
  if (!isControlledAuthTestMode()) return false
  const issuedAt = Number(cookieSource.get(CONTROLLED_CONTACT_REAUTH_COOKIE)?.value)
  const now = Math.floor(Date.now() / 1_000)
  return (
    Number.isSafeInteger(issuedAt) &&
    issuedAt <= now &&
    now - issuedAt <= CONTROLLED_CONTACT_REAUTH_MAX_AGE_SECONDS
  )
}

export function isControlledContactReauthenticationRequired(cookieSource: Pick<CookieSource, "get">) {
  return isControlledAuthTestMode() && !hasFreshControlledContactReauthentication(cookieSource)
}

export function clearControlledSessionCookie(response: NextResponse) {
  response.cookies.set({
    httpOnly: true,
    maxAge: 0,
    name: CONTROLLED_SESSION_COOKIE,
    path: "/",
    sameSite: "lax",
    secure: false,
    value: "",
  })
}

export function hasControlledSession(cookieSource: Pick<CookieSource, "get">) {
  return (
    isControlledAuthTestMode() &&
    cookieSource.get(CONTROLLED_SESSION_COOKIE)?.value === CONTROLLED_SESSION_VALUE
  )
}
