import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createPayloadClinicGalleryProvider } from "@/features/clinic-dashboard/clinic-profile/server/payload-clinic-gallery"

const invocationHeaders = vi.hoisted(() => vi.fn<() => Promise<Headers>>())
vi.mock("next/headers", () => ({ headers: invocationHeaders }))

const constraints = {
  acceptedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/avif"],
  maxConcurrentUploads: 3,
  maxFileBytes: 4 * 1024 * 1024,
  maxItems: 12,
  maxPixels: 50_000_000,
}
const media = {
  alt: "Reception",
  id: "media-1",
  status: "published",
  url: "https://preview.findmydoc.eu/api/clinic-dashboard/clinics/clinic-1/gallery/media/media-1/image",
}
const snapshot = { constraints, items: [media], revision: 7 }

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, status })
}

describe("Clinic gallery Payload adapter", () => {
  beforeEach(() => {
    vi.stubEnv("CSRF_SIGNING_SECRET", "test-only-csrf-signing-secret-value")
    vi.stubEnv("DASHBOARD_ORIGIN", "http://localhost:3000")
    vi.stubEnv("EXPECTED_SUPABASE_PROJECT_REF", "abcdefghijklmnopqrst")
    vi.stubEnv("NODE_ENV", "test")
    vi.stubEnv("PAYLOAD_API_URL", "https://preview.findmydoc.eu")
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "publishable-key")
    vi.stubEnv("SUPABASE_URL", "https://abcdefghijklmnopqrst.supabase.co")
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
  })

  it("sends current deployment identity alongside scope and bearer headers for reads, saves, uploads, discards and images", async () => {
    vi.stubEnv("VERCEL", "1")
    vi.stubEnv("WEBSITE_PREVIEW_PROTECTION_BYPASS", "synthetic-target-bypass")
    invocationHeaders.mockResolvedValue(
      new Headers({
        "x-vercel-oidc-token": "synthetic-current-invocation",
        "x-vercel-trusted-oidc-idp-token": "synthetic-foreign-caller",
      }),
    )
    const fetcher = vi.fn<typeof fetch>(async () => jsonResponse({}, 503))
    const provider = createPayloadClinicGalleryProvider("access-token", "clinic-1", fetcher)
    await Promise.all([
      provider.loadGallery(),
      provider.saveGallery({ expectedRevision: 7, items: [] }),
      provider.uploadMedia({ file: new File(["image"], "clinic.jpg", { type: "image/jpeg" }) }),
      provider.discardDrafts(["draft-1"]),
      provider.loadImage(media.url),
    ])
    expect(fetcher).toHaveBeenCalledTimes(5)
    for (const [, init] of fetcher.mock.calls) {
      const headers = new Headers(init?.headers)
      expect(headers.get("X-Findmydoc-Clinic-Scope-Contract")).toBe("clinic-scope-v1")
      expect(headers.get("X-Findmydoc-Clinic-Dashboard-Contract")).toBe("inquiry-communication-v2")
      expect(headers.get("Authorization")).toBe("Bearer access-token")
      expect(headers.get("x-vercel-trusted-oidc-idp-token")).toBe("synthetic-current-invocation")
      expect(headers.has("x-vercel-protection-bypass")).toBe(false)
      expect(init?.redirect).toBe("error")
      expect(init?.signal).toBeInstanceOf(AbortSignal)
    }
    invocationHeaders.mockResolvedValue(
      new Headers({ "x-vercel-oidc-token": "synthetic-rotated-invocation" }),
    )
    await provider.loadGallery()
    expect(new Headers(fetcher.mock.calls.at(-1)?.[1]?.headers).get("x-vercel-trusted-oidc-idp-token")).toBe(
      "synthetic-rotated-invocation",
    )
  })

  it("rejects a foreign local provider before transmitting the bearer token", () => {
    vi.stubEnv("PAYLOAD_API_URL", "https://unrelated.example")
    const fetcher = vi.fn<typeof fetch>()
    const provider = createPayloadClinicGalleryProvider("access-token", "clinic-1", fetcher)
    expect(() => provider.loadGallery()).toThrow()
    expect(fetcher).not.toHaveBeenCalled()
  })

  it.each([
    ["https://preview.findmydoc.eu", "synthetic-target-bypass"],
    ["https://findmydoc.eu", null],
  ])(
    "loads the focused gallery contract with deployment access confined to Preview, target %s",
    async (origin, bypass) => {
      vi.stubEnv("PAYLOAD_API_URL", origin)
      if (origin === "https://findmydoc.eu") {
        vi.stubEnv("VERCEL_ENV", "production")
        vi.stubEnv("DASHBOARD_ORIGIN", "https://clinics.findmydoc.eu")
      }
      vi.stubEnv("VERCEL", "1")
      vi.stubEnv("VERCEL_OIDC_TOKEN", "synthetic-stale-build-token")
      vi.stubEnv("WEBSITE_PREVIEW_PROTECTION_BYPASS", "synthetic-target-bypass")
      invocationHeaders.mockResolvedValue(
        new Headers({ "x-vercel-trusted-oidc-idp-token": "synthetic-foreign-caller" }),
      )
      const fetcher = vi.fn<typeof fetch>(async () => jsonResponse(snapshot))
      const provider = createPayloadClinicGalleryProvider("access-token", "clinic-1", fetcher)
      await expect(provider.loadGallery()).resolves.toEqual({ ok: true, value: snapshot })
      const [input, init] = fetcher.mock.calls[0]
      expect(String(input)).toBe(`${origin}/api/clinic-dashboard/clinics/clinic-1/gallery`)
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer access-token")
      expect(new Headers(init?.headers).get("x-vercel-protection-bypass")).toBe(bypass)
      expect(new Headers(init?.headers).has("x-vercel-trusted-oidc-idp-token")).toBe(false)
      expect(init).toMatchObject({ cache: "no-store", redirect: "error" })
    },
  )

  it.each([
    ["upload concurrency", { ...snapshot, constraints: { ...constraints, maxConcurrentUploads: 4 } }],
    ["pixel limit", { ...snapshot, constraints: { ...constraints, maxPixels: undefined } }],
    ["revision", { ...snapshot, revision: -1 }],
  ])("fails closed when the Website contract drifts in %s", async (_contractPart, responseBody) => {
    const fetcher = vi.fn<typeof fetch>(async () => jsonResponse(responseBody))
    const provider = createPayloadClinicGalleryProvider("access-token", "clinic-1", fetcher)

    await expect(provider.loadGallery()).resolves.toEqual({ error: "unavailable", ok: false })
  })

  it.each([
    [400, "invalid-input"],
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "media-not-found"],
    [409, "conflict"],
    [413, "upload-too-large"],
    [415, "unsupported-media-type"],
    [422, "invalid-input"],
    [503, "unavailable"],
  ] as const)("maps Website gallery status %s to %s", async (status, error) => {
    const fetcher = vi.fn<typeof fetch>(async () => jsonResponse({ code: "UPSTREAM_ERROR" }, status))
    const provider = createPayloadClinicGalleryProvider("access-token", "clinic-1", fetcher)

    await expect(provider.loadGallery()).resolves.toEqual({ error, ok: false })
  })

  it("saves only revision, ordered media IDs and metadata", async () => {
    const fetcher = vi.fn<typeof fetch>(async (_input, init) => {
      expect(init?.method).toBe("PUT")
      expect(JSON.parse(String(init?.body))).toEqual({
        expectedRevision: 7,
        items: [{ alt: "Reception", mediaId: "media-1" }],
      })
      return jsonResponse(snapshot)
    })
    const provider = createPayloadClinicGalleryProvider("access-token", "clinic-1", fetcher)
    await expect(
      provider.saveGallery({ expectedRevision: 7, items: [{ alt: "Reception", mediaId: "media-1" }] }),
    ).resolves.toEqual({ ok: true, value: snapshot })
  })

  it("forwards one multipart file and maps stable upload failures", async () => {
    const fetcher = vi.fn<typeof fetch>(async (_input, init) => {
      expect(init?.method).toBe("POST")
      expect(init?.body).toBeInstanceOf(FormData)
      const body = init?.body as FormData
      expect(body.get("file")).toBeInstanceOf(File)
      return jsonResponse({ code: "CLINIC_GALLERY_UPLOAD_TOO_LARGE" }, 413)
    })
    const provider = createPayloadClinicGalleryProvider("access-token", "clinic-1", fetcher)
    await expect(
      provider.uploadMedia({ file: new File(["image"], "clinic.jpg", { type: "image/jpeg" }) }),
    ).resolves.toEqual({ error: "upload-too-large", ok: false })
  })

  it("discards only named draft media through the focused contract", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      expect(String(input)).toBe(
        "https://preview.findmydoc.eu/api/clinic-dashboard/clinics/clinic-1/gallery/discard",
      )
      expect(init?.method).toBe("POST")
      expect(JSON.parse(String(init?.body))).toEqual({ mediaIds: ["draft-1"] })
      return jsonResponse({ mediaIds: ["draft-1"] })
    })
    const provider = createPayloadClinicGalleryProvider("access-token", "clinic-1", fetcher)

    await expect(provider.discardDrafts(["draft-1"])).resolves.toEqual({ ok: true, value: undefined })
  })

  it("proxies only clinic-media files from the configured Payload origin", async () => {
    vi.stubEnv("WEBSITE_PREVIEW_PROTECTION_BYPASS", "synthetic-target-bypass")
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } }),
    )
    const provider = createPayloadClinicGalleryProvider("access-token", "clinic-1", fetcher)
    await expect(
      provider.loadImage(
        "https://preview.findmydoc.eu/api/clinic-dashboard/clinics/clinic-1/gallery/media/media-1/image",
      ),
    ).resolves.toMatchObject({ ok: true, value: { contentType: "image/jpeg" } })
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get("authorization")).toBe("Bearer access-token")
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get("x-vercel-protection-bypass")).toBe(
      "synthetic-target-bypass",
    )

    await expect(
      provider.loadImage(
        "https://attacker.example/api/clinic-dashboard/clinics/clinic-1/gallery/media/media-1/image",
      ),
    ).resolves.toEqual({ error: "forbidden", ok: false })
    await expect(
      provider.loadImage("https://preview.findmydoc.eu/api/users/file/avatar.jpg"),
    ).resolves.toEqual({ error: "forbidden", ok: false })
    await expect(
      provider.loadImage(
        "https://preview.findmydoc.eu/api/clinic-dashboard/clinics/clinic-2/gallery/media/media-1/image",
      ),
    ).resolves.toEqual({ error: "forbidden", ok: false })
    expect(fetcher).toHaveBeenCalledOnce()
  })
})
