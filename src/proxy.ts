import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import {
  createClinicDashboardLoginPathForRequest,
  hasControlledSession,
  verifyProxySession,
} from "@/features/clinic-dashboard/auth/server/public"
import { validateEnvironment } from "@/lib/env"
import { createCsrfToken, isValidCsrfToken, setCsrfCookie } from "@/lib/security/csrf"
import { CLINIC_DASHBOARD_CSRF_COOKIE } from "@/lib/security/csrf-contract"
import { applyPrivateResponseHeaders } from "@/lib/security/private-response"
import { isAuthSurface, isPublicPath } from "@/lib/security/public-routes"

function copyResponseState(source: NextResponse, target: NextResponse) {
  for (const cookie of source.cookies.getAll()) target.cookies.set(cookie)
  source.headers.forEach((value, name) => {
    if (
      name !== "location" &&
      name !== "x-middleware-next" &&
      name !== "x-middleware-rewrite" &&
      name !== "x-middleware-override-headers" &&
      !name.startsWith("x-middleware-request-")
    ) {
      target.headers.set(name, value)
    }
  })
  return target
}

function issueCsrfCookieIfNeeded(request: NextRequest, response: NextResponse) {
  if (request.method !== "GET" && request.method !== "HEAD") return response
  const existingToken = request.cookies.get(CLINIC_DASHBOARD_CSRF_COOKIE)?.value
  if (!isValidCsrfToken(request, existingToken)) {
    const token = createCsrfToken(request)
    request.cookies.set(CLINIC_DASHBOARD_CSRF_COOKIE, token)
    response = copyResponseState(response, NextResponse.next({ request }))
    setCsrfCookie(response, token)
  }
  return response
}

export async function proxy(request: NextRequest) {
  validateEnvironment()

  const controlledSession = hasControlledSession(request.cookies)
  const routeOwnsMutationSession =
    request.nextUrl.pathname.startsWith("/api/") &&
    ["POST", "PUT", "PATCH", "DELETE"].includes(request.method)
  let hasSession = controlledSession
  let verificationUnavailable = false
  let response: NextResponse

  if (controlledSession || routeOwnsMutationSession) {
    response = NextResponse.next({ request })
  } else {
    const session = await verifyProxySession(request)
    hasSession = session.status === "authenticated"
    verificationUnavailable = session.status === "temporarily-unavailable"
    response = session.response
  }

  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive")
  if (hasSession || isAuthSurface(request.nextUrl.pathname)) {
    response = issueCsrfCookieIfNeeded(request, response)
  }
  if (hasSession || isAuthSurface(request.nextUrl.pathname) || !isPublicPath(request.nextUrl.pathname)) {
    applyPrivateResponseHeaders(response.headers)
  }

  if (isPublicPath(request.nextUrl.pathname) || request.nextUrl.pathname.startsWith("/api/")) {
    return response
  }

  if (hasSession) return response

  if (verificationUnavailable) {
    if (request.nextUrl.pathname === "/access") return response
    const retryUrl = new URL("/access?state=temporarily-unavailable", request.nextUrl.origin)
    return copyResponseState(response, NextResponse.redirect(retryUrl))
  }

  const loginPath = createClinicDashboardLoginPathForRequest(
    request.nextUrl.pathname,
    request.nextUrl.searchParams.getAll("inquiry"),
    request.nextUrl.searchParams.getAll("section"),
    request.nextUrl.searchParams.getAll("review"),
    [...request.nextUrl.searchParams.keys()],
  )
  const loginUrl = new URL(loginPath, request.nextUrl.origin)
  const redirect = copyResponseState(response, NextResponse.redirect(loginUrl))
  applyPrivateResponseHeaders(redirect.headers)
  return redirect
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|brand/|favicon.ico|fonts/|icon.svg|robots.txt|sitemap.xml).*)"],
}
