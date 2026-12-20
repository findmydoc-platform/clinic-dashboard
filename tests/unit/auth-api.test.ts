import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { submitClinicDashboardAuthAction } from "@/features/clinic-dashboard/auth/public"

describe("clinic dashboard browser auth actions", () => {
  beforeEach(() => {
    vi.stubGlobal("document", { cookie: "clinic_dashboard_csrf=synthetic-csrf" })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    ["/api/auth/login", "/clinics/clinic-a?section=messages&inquiry=123"],
    ["/api/auth/callback", "/auth/invite/complete"],
    ["/api/auth/invite/complete", "/login?status=invite-complete"],
    ["/api/auth/password/reset/complete", "/login?status=recovery-complete"],
    ["/api/auth/logout", "/login"],
  ] as const)("preserves the redirect returned by %s", async (endpoint, redirectTo) => {
    vi.stubGlobal("fetch", async () => Response.json({ redirectTo }))

    await expect(submitClinicDashboardAuthAction(endpoint, {})).resolves.toEqual({
      body: { redirectTo },
      ok: true,
    })
  })

  it("submits a password reset with CSRF proof and returns the neutral acceptance", async () => {
    const fetcher = vi.fn(async () => Response.json({ accepted: true }, { status: 202 }))
    vi.stubGlobal("fetch", fetcher)
    const input = { email: "staff@example.test" }

    await expect(submitClinicDashboardAuthAction("/api/auth/password/reset", input)).resolves.toEqual({
      body: { accepted: true },
      ok: true,
    })
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      "/api/auth/password/reset",
      expect.objectContaining({
        body: JSON.stringify(input),
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "x-csrf-token": "synthetic-csrf" },
        method: "POST",
        redirect: "error",
      }),
    )
  })

  it("reports a temporary outage when the password reset response stream fails after HTTP 202", async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"accepted":'))
      },
      pull(controller) {
        controller.error(new TypeError("Connection lost"))
      },
    })
    vi.stubGlobal("fetch", async () => new Response(body, { status: 202 }))

    await expect(submitClinicDashboardAuthAction("/api/auth/password/reset", {})).resolves.toEqual({
      code: "SERVICE_TEMPORARILY_UNAVAILABLE",
      ok: false,
    })
  })

  it("rejects malformed JSON in an HTTP 202 password reset response", async () => {
    vi.stubGlobal("fetch", async () => new Response('{"accepted":', { status: 202 }))

    await expect(submitClinicDashboardAuthAction("/api/auth/password/reset", {})).resolves.toEqual({
      code: "REQUEST_REJECTED",
      ok: false,
    })
  })

  it.each([{}, { accepted: false }, { accepted: "true" }, { redirectTo: "/login" }])(
    "rejects a password reset response without explicit acceptance in %j",
    async (body) => {
      vi.stubGlobal("fetch", async () => Response.json(body, { status: 202 }))

      await expect(submitClinicDashboardAuthAction("/api/auth/password/reset", {})).resolves.toEqual({
        code: "REQUEST_REJECTED",
        ok: false,
      })
    },
  )

  it.each([
    [401, "null", "REQUEST_REJECTED"],
    [400, '{"code":42}', "REQUEST_REJECTED"],
    [403, '{"code":"UNKNOWN_AUTH_CODE"}', "REQUEST_REJECTED"],
    [503, '{"code":"UNKNOWN_AUTH_CODE"}', "SERVICE_TEMPORARILY_UNAVAILABLE"],
    [503, "{", "SERVICE_TEMPORARILY_UNAVAILABLE"],
    [503, "", "SERVICE_TEMPORARILY_UNAVAILABLE"],
    [503, '{"code":"AUTH_COMPLETION_UNCERTAIN"}', "AUTH_COMPLETION_UNCERTAIN"],
    [401, '{"code":"INVALID_CREDENTIALS"}', "INVALID_CREDENTIALS"],
  ] as const)("maps HTTP %i with body %j to %s", async (status, body, code) => {
    vi.stubGlobal("fetch", async () => new Response(body, { status }))

    await expect(submitClinicDashboardAuthAction("/api/auth/login", {})).resolves.toEqual({
      code,
      ok: false,
    })
  })

  it.each(["", "{", "null", "[]", '"signed in"', "{}", '{"redirectTo":false}', '{"accepted":true}'])(
    "rejects a successful login response without a redirect in %j",
    async (body) => {
      vi.stubGlobal("fetch", async () => new Response(body))

      await expect(submitClinicDashboardAuthAction("/api/auth/login", {})).resolves.toEqual({
        code: "REQUEST_REJECTED",
        ok: false,
      })
    },
  )

  it.each([
    "",
    "https://example.test",
    "//example.test",
    "/\\example.test",
    "/\n/example.test",
    "/\r/example.test",
    "/\t/example.test",
  ])("rejects a redirect outside the dashboard in %j", async (redirectTo) => {
    vi.stubGlobal("fetch", async () => Response.json({ redirectTo }))

    await expect(submitClinicDashboardAuthAction("/api/auth/login", {})).resolves.toEqual({
      code: "REQUEST_REJECTED",
      ok: false,
    })
  })

  it("rejects a request without CSRF proof before sending it", async () => {
    vi.stubGlobal("document", { cookie: "" })
    const fetcher = vi.fn<typeof fetch>()
    vi.stubGlobal("fetch", fetcher)

    await expect(submitClinicDashboardAuthAction("/api/auth/logout", {})).resolves.toEqual({
      code: "REQUEST_REJECTED",
      ok: false,
    })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it("reports a temporary outage when the request fails", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Connection lost")
    })

    await expect(submitClinicDashboardAuthAction("/api/auth/logout", {})).resolves.toEqual({
      code: "SERVICE_TEMPORARILY_UNAVAILABLE",
      ok: false,
    })
  })
})
