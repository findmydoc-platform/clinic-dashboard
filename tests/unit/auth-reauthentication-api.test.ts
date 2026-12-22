import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { reauthenticateClinicDashboardSession } from "@/features/clinic-dashboard/auth/public"

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    status,
  })
}

describe("clinic dashboard browser reauthentication", () => {
  beforeEach(() => {
    document.cookie = "clinic_dashboard_csrf=test-csrf-token; path=/"
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it("reauthenticates through the auth module without exposing transport details to callers", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => jsonResponse({ reauthenticated: true }))
    vi.stubGlobal("fetch", fetcher)

    await expect(reauthenticateClinicDashboardSession("test-password")).resolves.toEqual({
      status: "reauthenticated",
    })
    expect(fetcher).toHaveBeenCalledWith(
      "/api/auth/reauthenticate",
      expect.objectContaining({
        body: JSON.stringify({ password: "test-password" }),
        credentials: "same-origin",
        headers: expect.objectContaining({
          "Content-Type": "application/json",
          "x-csrf-token": "test-csrf-token",
        }),
        method: "POST",
        redirect: "error",
      }),
    )
  })

  it.each([
    [200, ""],
    [200, '{"reauthenticated":'],
    [200, "null"],
    [200, "true"],
    [200, '[{"reauthenticated":true}]'],
    [200, "{}"],
    [200, '{"reauthenticated":false}'],
    [200, '{"reauthenticated":"true"}'],
    [401, '{"reauthenticated":true}'],
    [401, "null"],
    [401, '{"code":42}'],
    [503, '{"code":"AUTH_TEMPORARILY_UNAVAILABLE"}'],
  ] as const)("keeps reauthentication retryable for HTTP %i with body %j", async (status, body) => {
    vi.stubGlobal("fetch", async () => new Response(body, { status }))

    await expect(reauthenticateClinicDashboardSession("test-password")).resolves.toEqual({
      status: "temporarily-unavailable",
    })
  })

  it.each([
    ["INVALID_CREDENTIALS", "invalid-credentials"],
    ["ACCOUNT_UNAVAILABLE", "session-ended"],
    ["REQUEST_REJECTED", "temporarily-unavailable"],
    ["UNKNOWN_AUTH_CODE", "temporarily-unavailable"],
  ] as const)("maps %s to the semantic %s outcome", async (code, status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ code }, 401)),
    )

    await expect(reauthenticateClinicDashboardSession("wrong-password")).resolves.toEqual({ status })
  })

  it("fails safely before transport when the CSRF proof is unavailable", async () => {
    document.cookie = "clinic_dashboard_csrf=; Max-Age=0; path=/"
    const fetcher = vi.fn<typeof fetch>()
    vi.stubGlobal("fetch", fetcher)

    await expect(reauthenticateClinicDashboardSession("test-password")).resolves.toEqual({
      status: "temporarily-unavailable",
    })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it("allows another attempt when a pending request times out after eight seconds", async () => {
    vi.useFakeTimers()
    vi.spyOn(AbortSignal, "timeout").mockImplementation((delay) => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(new DOMException("Timed out", "TimeoutError")), delay)
      return controller.signal
    })
    let requestAborted = false
    const fetcher: typeof fetch = (_, init) => {
      if (requestAborted) return Promise.resolve(jsonResponse({ reauthenticated: true }))

      return new Promise<Response>((_, reject) => {
        const signal = init?.signal
        signal?.addEventListener(
          "abort",
          () => {
            requestAborted = true
            reject(signal.reason)
          },
          { once: true },
        )
      })
    }
    vi.stubGlobal("fetch", fetcher)

    const result = reauthenticateClinicDashboardSession("test-password")
    let settled = false
    void result.then(() => {
      settled = true
    })

    await vi.advanceTimersByTimeAsync(7_999)
    expect(requestAborted).toBe(false)
    expect(settled).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    expect(requestAborted).toBe(true)
    await expect(result).resolves.toEqual({ status: "temporarily-unavailable" })
    await expect(reauthenticateClinicDashboardSession("retry-password")).resolves.toEqual({
      status: "reauthenticated",
    })
  })
})
