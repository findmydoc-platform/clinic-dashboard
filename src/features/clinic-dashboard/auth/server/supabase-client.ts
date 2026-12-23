import "server-only"

import { createServerClient, type CookieOptions } from "@supabase/ssr"
import type { SupabaseClient } from "@supabase/supabase-js"
import { NextRequest, NextResponse } from "next/server"
import { isSecureCookieEnvironment, validateEnvironment } from "@/lib/env"
import { createCsrfToken, setCsrfCookie } from "@/lib/security/csrf"
import { CLINIC_DASHBOARD_CSRF_COOKIE } from "@/lib/security/csrf-contract"
import { applyPrivateResponseHeaders } from "@/lib/security/private-response"

const AUTH_COOKIE_NAME = "clinic-dashboard-auth"

type CookieSource = Readonly<{
  getAll: () => readonly Readonly<{ name: string; value: string }>[]
}>

type CookieMutation = Readonly<{
  name: string
  options: CookieOptions
  value: string
}>

function normalizeCookieOptions(options: CookieOptions): CookieOptions {
  const { domain: _domain, ...safeOptions } = options

  return {
    ...safeOptions,
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: isSecureCookieEnvironment(),
  }
}

function createConfiguredClient(
  cookieSource: CookieSource,
  setAll?: (cookies: CookieMutation[], headers: Record<string, string>) => void,
) {
  const environment = validateEnvironment()

  return createServerClient(environment.SUPABASE_URL, environment.SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: "pkce",
      persistSession: true,
    },
    cookieOptions: {
      httpOnly: true,
      name: AUTH_COOKIE_NAME,
      path: "/",
      sameSite: "lax",
      secure: isSecureCookieEnvironment(),
    },
    cookies: {
      getAll: () => [...cookieSource.getAll()],
      setAll,
    },
  })
}

function isAuthCookie({ name }: Pick<CookieMutation, "name">) {
  return name === AUTH_COOKIE_NAME || name.startsWith(`${AUTH_COOKIE_NAME}.`)
}

function writesSession(cookie: CookieMutation) {
  return isAuthCookie(cookie) && cookie.value !== "" && cookie.options.maxAge !== 0
}

function createWritableClient(request: NextRequest) {
  const batches: CookieMutation[][] = []
  const responseHeaders = new Headers()
  const client = createConfiguredClient(request.cookies, (cookies, headers) => {
    batches.push(
      cookies.map(({ name, options, value }) => ({
        name,
        options: normalizeCookieOptions(options),
        value,
      })),
    )
    for (const [name, value] of Object.entries(headers)) responseHeaders.set(name, value)
  })

  return {
    client,
    responseHeaders,
    mutations(preserveSession = false) {
      return batches.flatMap((batch) =>
        preserveSession && !batch.some(writesSession)
          ? batch.filter((cookie) => !isAuthCookie(cookie))
          : batch,
      )
    },
  }
}

export type RouteSupabaseClient = Readonly<{
  applyToResponse: (response: NextResponse, options?: { preserveSession: boolean }) => NextResponse
  client: SupabaseClient
}>

export function createRouteSupabaseClient(request: NextRequest): RouteSupabaseClient {
  const { client, mutations, responseHeaders } = createWritableClient(request)
  return {
    applyToResponse(response, options) {
      const cookieMutations = mutations(options?.preserveSession)
      for (const { name, options, value } of cookieMutations) {
        response.cookies.set({ name, value, ...options })
      }
      if (!response.cookies.has(CLINIC_DASHBOARD_CSRF_COOKIE) && cookieMutations.some(writesSession)) {
        const renewed = new NextRequest(request.url, { headers: request.headers })
        for (const cookie of response.cookies.getAll()) {
          if (!isAuthCookie(cookie)) continue
          if (cookie.maxAge === 0) renewed.cookies.delete(cookie.name)
          else renewed.cookies.set(cookie.name, cookie.value)
        }
        setCsrfCookie(response, createCsrfToken(renewed))
      }
      responseHeaders.forEach((value, name) => response.headers.set(name, value))
      applyPrivateResponseHeaders(response.headers)
      return response
    },
    client,
  }
}

export function createReadOnlySupabaseClient(cookieSource: CookieSource) {
  return createConfiguredClient(cookieSource)
}

export function createProxySupabaseClient(request: NextRequest) {
  const { client, mutations, responseHeaders } = createWritableClient(request)
  return {
    client,
    hasSessionCookie: request.cookies.getAll().some((cookie) => isAuthCookie(cookie) && cookie.value),
    getResponse(preserveSession: boolean) {
      const cookies = mutations(preserveSession)
      for (const { name, value, options } of cookies) {
        if (options.maxAge === 0 || !value) request.cookies.delete(name)
        else request.cookies.set(name, value)
      }
      const response = createProxyResponse(request)
      for (const { name, options, value } of cookies) response.cookies.set({ name, value, ...options })
      responseHeaders.forEach((value, name) => response.headers.set(name, value))
      return response
    },
  }
}

function createProxyResponse(request: NextRequest) {
  const response = NextResponse.next({ request })
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive")
  return response
}

export function clearDashboardAuthCookies(request: NextRequest, response: NextResponse) {
  const cookieNames = new Set(
    [...request.cookies.getAll(), ...response.cookies.getAll()].map(({ name }) => name),
  )
  for (const name of cookieNames) {
    if (!isAuthCookie({ name })) continue
    response.cookies.set({
      httpOnly: true,
      maxAge: 0,
      name,
      path: "/",
      sameSite: "lax",
      secure: isSecureCookieEnvironment(),
      value: "",
    })
  }
  return response
}
