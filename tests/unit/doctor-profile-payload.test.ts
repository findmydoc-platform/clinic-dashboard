import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createPayloadDoctorProfileProvider } from "@/features/clinic-dashboard/clinic-profile/server/payload-doctor-profiles"

const upstreamDoctor = {
  active: true,
  biography: "Cardiology biography.\n\nSecond paragraph.",
  clinic: { id: "clinic-1", name: "Clinic One" },
  experienceYears: 12,
  firstName: "Amelia",
  gender: "female",
  id: "doctor-1",
  languages: ["english", "german"],
  lastName: "Carter",
  profileImage: {
    alt: "Portrait of Dr Amelia Carter",
    id: "media-old",
    url: "/api/doctorMedia/file/amelia-old.png",
  },
  qualifications: ["MD", "FESC"],
  title: "dr",
}

const upstreamSpecialties = [
  {
    id: "specialty-cardiology",
    name: "Cardiology",
    parentSpecialty: null,
  },
  {
    id: "specialty-interventional-cardiology",
    name: "Interventional Cardiology",
    parentSpecialty: { id: "specialty-cardiology", name: "Cardiology" },
  },
]

const upstreamAssignment = {
  doctor: { id: "doctor-1", firstName: "Amelia" },
  id: "assignment-1",
  medicalSpecialty: { id: "specialty-cardiology", name: "Cardiology" },
  specializationLevel: "specialist",
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    status,
  })
}

describe("Doctor profile Payload adapter", () => {
  beforeEach(() => {
    vi.stubEnv("CSRF_SIGNING_SECRET", "0123456789abcdef0123456789abcdef")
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

  it("keeps last-pair refusals distinct and checks the clinic before acknowledging a pair change", async () => {
    const input = {
      change: { kind: "unlink", doctorId: "22", offeringId: "16", assignmentId: "34" },
    } as const
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: { code: "LAST_PAIR_REQUIRED" } }, 409))
      .mockResolvedValueOnce(jsonResponse({ clinicId: "13", status: "applied" }))
    const provider = createPayloadDoctorProfileProvider("access-token", "12", fetcher)
    await expect(provider.changePair(input)).resolves.toEqual({
      ok: true,
      value: { code: "LAST_PAIR_REQUIRED" },
    })
    const [url, init] = fetcher.mock.calls[0]!
    expect(new URL(String(url)).pathname).toBe("/api/clinic-dashboard/clinics/12/doctor-treatments/change")
    expect(init).toMatchObject({ method: "POST", cache: "no-store", redirect: "error" })
    const headers = new Headers(init?.headers)
    expect(headers.get("authorization")).toBe("Bearer access-token")
    expect(headers.get("X-Findmydoc-Clinic-Scope-Contract")).toBe("clinic-scope-v1")
    expect(headers.get("X-Findmydoc-Clinic-Pairs-Contract")).toBe("clinic-pairs-v1")
    expect(JSON.parse(String(init?.body))).toEqual(input)
    await expect(provider.changePair(input)).resolves.toEqual({ ok: false, error: "invalid-data" })
  })

  it("reads image bytes only from the explicit target doctor route", async () => {
    vi.stubEnv("WEBSITE_PREVIEW_PROTECTION_BYPASS", "synthetic-target-bypass")
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } }),
    )
    const provider = createPayloadDoctorProfileProvider("access-token", "clinic-1", fetcher)
    await expect(provider.loadImage("doctor-1")).resolves.toMatchObject({
      ok: true,
      value: { mimeType: "image/png" },
    })
    expect(String(fetcher.mock.calls[0]?.[0])).toBe(
      "https://preview.findmydoc.eu/api/clinic-dashboard/clinics/clinic-1/doctors/doctor-1/image",
    )
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ cache: "no-store", redirect: "error" })
    const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers)
    expect(headers.get("authorization")).toBe("Bearer access-token")
    expect(headers.get("x-vercel-protection-bypass")).toBe("synthetic-target-bypass")
  })

  it("hydrates assigned offers for this clinic and preserves the doctor directory on an unsupported or mismatched response", async () => {
    const link = { id: "link-1", offeringId: "offer-1", specializationLevel: "specialist" }
    const snapshot = { clinicId: "clinic-1", assignments: [{ ...link, doctorId: upstreamDoctor.id }] }
    const read = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(snapshot))
      .mockResolvedValueOnce(jsonResponse({ ...snapshot, clinicId: "clinic-2" }))
      .mockResolvedValueOnce(jsonResponse({}, 404))
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const { pathname } = new URL(String(input))
      if (pathname.endsWith("/doctors")) return jsonResponse({ docs: [upstreamDoctor] })
      if (pathname.endsWith("/medical-specialties") || pathname.endsWith("/doctor-specialties"))
        return jsonResponse({ docs: [] })
      if (pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-treatments") return read(init)
      throw new Error("Unexpected route")
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "clinic-1", fetcher)
    await provider.loadDirectory()
    expect(read).not.toHaveBeenCalled()
    await expect(provider.loadDirectory({ includeTreatments: true })).resolves.toMatchObject({
      ok: true,
      value: { doctors: [{ id: upstreamDoctor.id, treatments: [link] }], treatmentAssignmentStatus: "ready" },
    })
    expect(read.mock.calls[0]?.[0]).toMatchObject({ cache: "no-store", redirect: "error" })
    for (const _ of ["wrong clinic", "unsupported route"]) {
      const result = await provider.loadDirectory({ includeTreatments: true })
      expect(result).toMatchObject({
        ok: true,
        value: { doctors: [{ id: upstreamDoctor.id }], treatmentAssignmentStatus: "temporarily-unavailable" },
      })
      if (result.ok) expect(result.value.doctors[0]?.treatments).toBeUndefined()
    }
  })

  it("resolves assigned and unassigned team members beyond the first hundred doctors in the same clinic", async () => {
    const doctors = Array.from({ length: 102 }, (_, index) => ({ ...upstreamDoctor, id: String(index + 1) }))
    const link = { id: "link-101", offeringId: "offer-1", specializationLevel: "specialist" }
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const { pathname, searchParams } = new URL(String(input))
      if (pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors") {
        return jsonResponse({
          docs: searchParams.get("page") === "2" ? doctors.slice(100) : doctors.slice(0, 100),
          hasNextPage: searchParams.get("page") !== "2",
        })
      }
      if (pathname.endsWith("/medical-specialties") || pathname.endsWith("/doctor-specialties"))
        return jsonResponse({ docs: [] })
      if (pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-treatments")
        return jsonResponse({ clinicId: "clinic-1", assignments: [{ doctorId: "101", ...link }] })
      throw new Error("Unexpected route")
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "clinic-1", fetcher)
    const result = await provider.loadDirectory({ includeTreatments: true })
    if (!result.ok) throw new Error(result.error)
    expect(result.value.doctors.find(({ id }) => id === "101")?.treatments).toEqual([link])
    expect(result.value.doctors.find(({ id }) => id === "102")?.treatments).toEqual([])
    expect(result.value.doctors).toHaveLength(102)
  })

  it("loads only the authenticated clinic directory and existing specialty catalogue", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input))
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors")
        return jsonResponse({ docs: [upstreamDoctor] })
      if (url.pathname === "/api/medical-specialties") {
        return jsonResponse({ docs: upstreamSpecialties })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-specialties") {
        return jsonResponse({ docs: [upstreamAssignment] })
      }
      return jsonResponse({}, 404)
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "clinic-1", fetcher)

    await expect(provider.loadDirectory()).resolves.toEqual({
      ok: true,
      value: {
        doctors: [
          {
            active: true,
            biography: "Cardiology biography.\n\nSecond paragraph.",
            experienceYears: 12,
            firstName: "Amelia",
            gender: "female",
            id: "doctor-1",
            image: {
              alt: "Portrait of Dr Amelia Carter",
              id: "media-old",
              url: "/api/dashboard/clinics/clinic-1/doctors/doctor-1/image?revision=media-old",
            },
            languages: ["english", "german"],
            lastName: "Carter",
            qualifications: ["MD", "FESC"],
            specialties: [
              {
                id: "assignment-1",
                medicalSpecialtyId: "specialty-cardiology",
                medicalSpecialtyName: "Cardiology",
                specializationLevel: "specialist",
              },
            ],
            title: "dr",
          },
        ],
        medicalSpecialties: [
          {
            id: "specialty-cardiology",
            name: "Cardiology",
            parentSpecialtyId: undefined,
            parentSpecialtyName: undefined,
          },
          {
            id: "specialty-interventional-cardiology",
            name: "Interventional Cardiology",
            parentSpecialtyId: "specialty-cardiology",
            parentSpecialtyName: "Cardiology",
          },
        ],
        status: "ready",
      },
    })

    const doctorRequest = fetcher.mock.calls.find(([input]) =>
      String(input).includes("/api/clinic-dashboard/clinics/clinic-1/doctors?"),
    )
    const doctorUrl = new URL(String(doctorRequest?.[0]))
    expect(doctorUrl.searchParams.get("where[clinic][equals]")).toBe("clinic-1")
    expect(doctorRequest?.[1]).toMatchObject({
      cache: "no-store",
      headers: {
        Accept: "application/json",
        Authorization: "Bearer access-token",
      },
    })
  })

  it("assigns clinic offers to the chosen doctor and rejects a different clinic or doctor in the response", async () => {
    const assignment = { offeringId: "16", specializationLevel: "specialist" } as const
    const saved = { ...assignment, id: "39" }
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ clinicId: "12", assignments: [{ ...saved, doctorId: "22" }] }))
      .mockResolvedValueOnce(jsonResponse({ clinicId: "13", assignments: [{ ...saved, doctorId: "22" }] }))
      .mockResolvedValueOnce(jsonResponse({ clinicId: "12", assignments: [{ ...saved, doctorId: "25" }] }))
    const provider = createPayloadDoctorProfileProvider("access-token", "12", fetcher)
    await expect(provider.assignTreatments("22", [assignment])).resolves.toEqual({ ok: true, value: [saved] })
    const [url, init] = fetcher.mock.calls[0]!
    expect(new URL(String(url)).pathname).toBe("/api/clinic-dashboard/clinics/12/doctor-treatments")
    expect(init).toMatchObject({ method: "POST", cache: "no-store", redirect: "error" })
    expect(new Headers(init?.headers).get("X-Findmydoc-Clinic-Scope-Contract")).toBe("clinic-scope-v1")
    expect(JSON.parse(String(init?.body))).toEqual({ doctorId: "22", assignments: [assignment] })
    for (let index = 0; index < 2; index++) {
      await expect(provider.assignTreatments("22", [assignment])).resolves.toEqual({
        ok: false,
        error: "invalid-data",
      })
    }
  })

  it("creates doctors inactive with the server-derived clinic identity", async () => {
    const numericDoctor = {
      ...upstreamDoctor,
      clinic: 7,
      id: 14,
    }
    const fetcher = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        doc: {
          ...numericDoctor,
          active: false,
          profileImage: null,
        },
      }),
    )
    const provider = createPayloadDoctorProfileProvider("access-token", "7", fetcher)

    const result = await provider.createDoctor({
      biography: "Cardiology biography.",
      experienceYears: 12,
      firstName: "Amelia",
      gender: "female",
      languages: ["english", "german"],
      lastName: "Carter",
      qualifications: ["MD", "FESC"],
      title: "dr",
    })

    expect(result).toMatchObject({ ok: true, value: { active: false, id: "14" } })
    const [url, init] = fetcher.mock.calls[0] ?? []
    expect(String(url)).toContain("/api/clinic-dashboard/clinics/7/doctors?depth=1")
    expect(JSON.parse(String(init?.body))).toEqual({
      active: false,
      biography: "Cardiology biography.",
      clinic: 7,
      experienceYears: 12,
      firstName: "Amelia",
      gender: "female",
      languages: ["english", "german"],
      lastName: "Carter",
      qualifications: ["MD", "FESC"],
      title: "dr",
    })
  })

  it.each(["clinic-alpha", "001", "9007199254740992"])(
    "preserves non-numeric Payload relationship id %s",
    async (clinicId) => {
      const fetcher = vi.fn<typeof fetch>(async (_input, init) => {
        expect(JSON.parse(String(init?.body))).toMatchObject({ clinic: clinicId })
        return jsonResponse({
          doc: {
            ...upstreamDoctor,
            active: false,
            clinic: clinicId,
            profileImage: null,
          },
        })
      })
      const provider = createPayloadDoctorProfileProvider("access-token", clinicId, fetcher)

      await expect(
        provider.createDoctor({
          firstName: "Amelia",
          gender: "female",
          languages: ["english"],
          lastName: "Carter",
          qualifications: ["MD"],
        }),
      ).resolves.toMatchObject({ ok: true })
    },
  )

  it("fails closed before a cross-clinic doctor update", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => jsonResponse({ docs: [] }))
    const provider = createPayloadDoctorProfileProvider("access-token", "clinic-1", fetcher)

    await expect(provider.updateDoctor("doctor-2", { active: false })).resolves.toEqual({
      error: "not-found",
      ok: false,
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(String(fetcher.mock.calls[0]?.[0])).toContain(
      "where%5Band%5D%5B0%5D%5Bclinic%5D%5Bequals%5D=clinic-1",
    )
  })

  it.each([
    [400, "invalid-input"],
    [422, "invalid-input"],
    [422, "assignment-required"],
    [409, "conflict"],
  ] as const)("maps a Payload %i mutation response to %s", async (status, expectedError) => {
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors" && !init?.method) {
        return jsonResponse({ docs: [upstreamDoctor] })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-specialties" && !init?.method) {
        return jsonResponse({ docs: [upstreamAssignment] })
      }
      if (url.pathname === "/api/medical-specialties" && !init?.method) {
        return jsonResponse({ docs: upstreamSpecialties })
      }
      if (
        url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors/doctor-1" &&
        init?.method === "PATCH"
      ) {
        return jsonResponse(
          { error: expectedError === "assignment-required" ? { code: "ASSIGNMENT_REQUIRED" } : "rejected" },
          status,
        )
      }
      return jsonResponse({}, 500)
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "clinic-1", fetcher)

    await expect(provider.updateDoctor("doctor-1", { biography: "Updated." })).resolves.toEqual({
      error: expectedError,
      ok: false,
    })
  })

  it("accepts only catalogued specialties", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input))
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors")
        return jsonResponse({ docs: [upstreamDoctor] })
      if (url.pathname === "/api/medical-specialties") {
        return jsonResponse({ docs: upstreamSpecialties })
      }
      return jsonResponse({}, 500)
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "clinic-1", fetcher)

    await expect(
      provider.createSpecialty("doctor-1", {
        medicalSpecialtyId: "specialty-not-reviewed",
        specializationLevel: "expert",
      }),
    ).resolves.toEqual({ error: "not-found", ok: false })
    expect(
      fetcher.mock.calls.some(
        ([input, init]) =>
          new URL(String(input)).pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-specialties" &&
          init?.method === "POST",
      ),
    ).toBe(false)
  })

  it("creates a reviewed specialty and maps the successful Payload response", async () => {
    const numericDoctor = {
      ...upstreamDoctor,
      clinic: 7,
      id: 14,
    }
    const numericSpecialties = [
      { id: 34, name: "Cardiology", parentSpecialty: null },
      {
        id: 35,
        name: "Interventional Cardiology",
        parentSpecialty: { id: 34, name: "Cardiology" },
      },
    ]
    const createdAssignment = {
      doctor: 14,
      id: 16,
      medicalSpecialty: {
        id: 35,
        name: "Interventional Cardiology",
      },
      specializationLevel: "expert",
    }
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      if (url.pathname === "/api/clinic-dashboard/clinics/7/doctors" && !init?.method) {
        return jsonResponse({ docs: [numericDoctor] })
      }
      if (url.pathname === "/api/medical-specialties" && !init?.method) {
        return jsonResponse({ docs: numericSpecialties })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/7/doctor-specialties" && !init?.method) {
        return jsonResponse({ docs: [] })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/7/doctor-specialties" && init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({
          doctor: 14,
          medicalSpecialty: 35,
          specializationLevel: "expert",
        })
        return jsonResponse({ doc: createdAssignment }, 201)
      }
      return jsonResponse({}, 500)
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "7", fetcher)

    await expect(
      provider.createSpecialty("14", {
        medicalSpecialtyId: "35",
        specializationLevel: "expert",
      }),
    ).resolves.toEqual({
      ok: true,
      value: {
        id: "16",
        medicalSpecialtyId: "35",
        medicalSpecialtyName: "Interventional Cardiology",
        specializationLevel: "expert",
      },
    })
  })

  it("reconciles a specialty that was committed before a lost create response", async () => {
    let specialtyReads = 0
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors" && !init?.method) {
        return jsonResponse({ docs: [upstreamDoctor] })
      }
      if (url.pathname === "/api/medical-specialties" && !init?.method) {
        return jsonResponse({ docs: upstreamSpecialties })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-specialties" && !init?.method) {
        specialtyReads += 1
        return jsonResponse({ docs: specialtyReads === 1 ? [] : [upstreamAssignment] })
      }
      if (
        url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-specialties" &&
        init?.method === "POST"
      ) {
        return jsonResponse({ code: "CONFLICT" }, 409)
      }
      return jsonResponse({}, 500)
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "clinic-1", fetcher)

    await expect(
      provider.createSpecialty("doctor-1", {
        medicalSpecialtyId: "specialty-cardiology",
        specializationLevel: "specialist",
      }),
    ).resolves.toMatchObject({
      ok: true,
      value: { id: "assignment-1" },
    })
    expect(specialtyReads).toBe(2)
  })

  it("updates an existing specialty through its doctor-scoped assignment", async () => {
    const numericDoctor = {
      ...upstreamDoctor,
      clinic: 7,
      id: 14,
    }
    const numericSpecialties = [
      { id: 34, name: "Cardiology", parentSpecialty: null },
      {
        id: 35,
        name: "Interventional Cardiology",
        parentSpecialty: { id: 34, name: "Cardiology" },
      },
    ]
    const numericAssignment = {
      doctor: 14,
      id: 17,
      medicalSpecialty: { id: 34, name: "Cardiology" },
      specializationLevel: "specialist",
    }
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      if (url.pathname === "/api/clinic-dashboard/clinics/7/doctors" && !init?.method) {
        return jsonResponse({ docs: [numericDoctor] })
      }
      if (url.pathname === "/api/medical-specialties" && !init?.method) {
        return jsonResponse({ docs: numericSpecialties })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/7/doctor-specialties" && !init?.method) {
        expect(url.searchParams.get("where[and][0][doctor][equals]")).toBe("14")
        expect(url.searchParams.get("where[and][1][id][equals]")).toBe("17")
        return jsonResponse({ docs: [numericAssignment] })
      }
      if (
        url.pathname === "/api/clinic-dashboard/clinics/7/doctor-specialties/17" &&
        init?.method === "PATCH"
      ) {
        expect(JSON.parse(String(init.body))).toEqual({
          medicalSpecialty: 35,
          specializationLevel: "expert",
        })
        return jsonResponse({
          doc: {
            ...numericAssignment,
            medicalSpecialty: {
              id: 35,
              name: "Interventional Cardiology",
            },
            specializationLevel: "expert",
          },
        })
      }
      return jsonResponse({}, 500)
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "7", fetcher)

    await expect(
      provider.updateSpecialty("14", "17", {
        medicalSpecialtyId: "35",
        specializationLevel: "expert",
      }),
    ).resolves.toMatchObject({
      ok: true,
      value: {
        id: "17",
        medicalSpecialtyId: "35",
        specializationLevel: "expert",
      },
    })
  })

  it("replaces the doctor image before cleaning up the previous media", async () => {
    const calls: string[] = []
    const numericDoctor = {
      ...upstreamDoctor,
      clinic: 7,
      id: 14,
      profileImage: {
        ...upstreamDoctor.profileImage,
        id: 22,
      },
    }
    const numericAssignment = {
      ...upstreamAssignment,
      doctor: 14,
      id: 17,
      medicalSpecialty: { id: 34, name: "Cardiology" },
    }
    const numericSpecialties = [{ id: 34, name: "Cardiology", parentSpecialty: null }]
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      calls.push(`${init?.method ?? "GET"} ${url.pathname}`)
      if (url.pathname === "/api/clinic-dashboard/clinics/7/doctors" && !init?.method) {
        return jsonResponse({ docs: [numericDoctor] })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/7/doctor-specialties" && !init?.method) {
        return jsonResponse({ docs: [numericAssignment] })
      }
      if (url.pathname === "/api/medical-specialties" && !init?.method) {
        return jsonResponse({ docs: numericSpecialties })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/7/doctor-media" && init?.method === "POST") {
        const formData = init.body as FormData
        expect(JSON.parse(String(formData.get("_payload")))).toEqual({
          alt: "Updated portrait",
          clinic: 7,
          doctor: 14,
        })
        return jsonResponse({
          doc: {
            alt: "Updated portrait",
            clinic: 7,
            doctor: 14,
            id: 23,
            url: "/api/doctorMedia/file/amelia-new.png",
          },
        })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/7/doctors" && init?.method === "PATCH") {
        expect(init.body).toBe('{"profileImage":23}')
        expect(url.searchParams.get("where[and][0][clinic][equals]")).toBe("7")
        expect(url.searchParams.get("where[and][1][id][equals]")).toBe("14")
        expect(url.searchParams.get("where[and][2][profileImage][equals]")).toBe("22")
        return jsonResponse({
          docs: [
            {
              ...numericDoctor,
              profileImage: {
                alt: "Updated portrait",
                id: 23,
                url: "/api/doctorMedia/file/amelia-new.png",
              },
            },
          ],
        })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/7/doctor-media/22" && init?.method === "DELETE") {
        return new Response(null, { status: 200 })
      }
      return jsonResponse({}, 500)
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "7", fetcher)

    await expect(
      provider.replaceImage("14", {
        alt: "Updated portrait",
        bytes: new Uint8Array([1, 2, 3]),
        fileName: "amelia-new.png",
        mimeType: "image/png",
      }),
    ).resolves.toMatchObject({
      ok: true,
      value: {
        cleanupPending: false,
        profile: {
          image: { id: "23", url: "/api/dashboard/clinics/7/doctors/14/image?revision=23" },
          specialties: [{ id: "17" }],
        },
      },
    })
    expect(calls).toEqual([
      "GET /api/clinic-dashboard/clinics/7/doctors",
      "GET /api/clinic-dashboard/clinics/7/doctor-specialties",
      "GET /api/medical-specialties",
      "POST /api/clinic-dashboard/clinics/7/doctor-media",
      "PATCH /api/clinic-dashboard/clinics/7/doctors",
      "DELETE /api/clinic-dashboard/clinics/7/doctor-media/22",
    ])
  })

  it("returns the active image with a cleanup warning when old media deletion fails", async () => {
    let cleanupAttempts = 0
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors" && !init?.method) {
        return jsonResponse({ docs: [upstreamDoctor] })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-specialties" && !init?.method) {
        return jsonResponse({ docs: [upstreamAssignment] })
      }
      if (url.pathname === "/api/medical-specialties" && !init?.method) {
        return jsonResponse({ docs: upstreamSpecialties })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-media" && init?.method === "POST") {
        return jsonResponse({
          doc: {
            alt: "Updated portrait",
            clinic: "clinic-1",
            doctor: "doctor-1",
            id: "media-new",
            url: "/api/doctorMedia/file/amelia-new.png",
          },
        })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors" && init?.method === "PATCH") {
        return jsonResponse({
          docs: [
            {
              ...upstreamDoctor,
              profileImage: {
                alt: "Updated portrait",
                id: "media-new",
                url: "/api/doctorMedia/file/amelia-new.png",
              },
            },
          ],
        })
      }
      if (
        url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-media/media-old" &&
        init?.method === "DELETE"
      ) {
        cleanupAttempts += 1
        return jsonResponse({ code: "UNAVAILABLE" }, 500)
      }
      return jsonResponse({}, 500)
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "clinic-1", fetcher)

    await expect(
      provider.replaceImage("doctor-1", {
        alt: "Updated portrait",
        bytes: new Uint8Array([1, 2, 3]),
        fileName: "amelia-new.png",
        mimeType: "image/png",
      }),
    ).resolves.toMatchObject({
      ok: true,
      value: {
        cleanupPending: true,
        profile: { image: { id: "media-new" } },
      },
    })
    expect(cleanupAttempts).toBe(2)
  })

  it("reconciles an image assignment committed before a lost PATCH response", async () => {
    let doctorReads = 0
    const deletedMedia: string[] = []
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors" && !init?.method) {
        doctorReads += 1
        return jsonResponse({
          docs: [
            doctorReads === 1
              ? upstreamDoctor
              : {
                  ...upstreamDoctor,
                  profileImage: {
                    alt: "Updated portrait",
                    id: "media-new",
                    url: "/api/doctorMedia/file/amelia-new.png",
                  },
                },
          ],
        })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-specialties" && !init?.method) {
        return jsonResponse({ docs: [upstreamAssignment] })
      }
      if (url.pathname === "/api/medical-specialties" && !init?.method) {
        return jsonResponse({ docs: upstreamSpecialties })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-media" && init?.method === "POST") {
        return jsonResponse({
          doc: {
            alt: "Updated portrait",
            clinic: "clinic-1",
            doctor: "doctor-1",
            id: "media-new",
            url: "/api/doctorMedia/file/amelia-new.png",
          },
        })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors" && init?.method === "PATCH") {
        throw new Error("response lost")
      }
      if (
        url.pathname.startsWith("/api/clinic-dashboard/clinics/clinic-1/doctor-media/") &&
        init?.method === "DELETE"
      ) {
        deletedMedia.push(url.pathname)
        return new Response(null, { status: 200 })
      }
      return jsonResponse({}, 500)
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "clinic-1", fetcher)

    await expect(
      provider.replaceImage("doctor-1", {
        alt: "Updated portrait",
        bytes: new Uint8Array([1, 2, 3]),
        fileName: "amelia-new.png",
        mimeType: "image/png",
      }),
    ).resolves.toMatchObject({
      ok: true,
      value: {
        cleanupPending: false,
        profile: { image: { id: "media-new" } },
      },
    })
    expect(doctorReads).toBe(2)
    expect(deletedMedia).toEqual(["/api/clinic-dashboard/clinics/clinic-1/doctor-media/media-old"])
  })

  it("rejects a concurrent image replacement and removes its unused upload", async () => {
    const calls: string[] = []
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      calls.push(`${init?.method ?? "GET"} ${url.pathname}`)
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors" && !init?.method) {
        return jsonResponse({ docs: [upstreamDoctor] })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-specialties" && !init?.method) {
        return jsonResponse({ docs: [upstreamAssignment] })
      }
      if (url.pathname === "/api/medical-specialties" && !init?.method) {
        return jsonResponse({ docs: upstreamSpecialties })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-media" && init?.method === "POST") {
        return jsonResponse({
          doc: {
            alt: "Updated portrait",
            clinic: "clinic-1",
            doctor: "doctor-1",
            id: "media-new",
            url: "/api/doctorMedia/file/amelia-new.png",
          },
        })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors" && init?.method === "PATCH") {
        return jsonResponse({ docs: [] })
      }
      if (
        url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-media/media-new" &&
        init?.method === "DELETE"
      ) {
        return new Response(null, { status: 200 })
      }
      return jsonResponse({}, 500)
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "clinic-1", fetcher)

    await expect(
      provider.replaceImage("doctor-1", {
        alt: "Updated portrait",
        bytes: new Uint8Array([1, 2, 3]),
        fileName: "amelia-new.png",
        mimeType: "image/png",
      }),
    ).resolves.toEqual({ error: "conflict", ok: false })
    expect(calls.at(-1)).toBe("DELETE /api/clinic-dashboard/clinics/clinic-1/doctor-media/media-new")
  })

  it("cleans up a new media record when assigning it to the doctor fails", async () => {
    const calls: string[] = []
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input))
      calls.push(`${init?.method ?? "GET"} ${url.pathname}`)
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors" && !init?.method) {
        return jsonResponse({ docs: [upstreamDoctor] })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-specialties" && !init?.method) {
        return jsonResponse({ docs: [upstreamAssignment] })
      }
      if (url.pathname === "/api/medical-specialties" && !init?.method) {
        return jsonResponse({ docs: upstreamSpecialties })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-media" && init?.method === "POST") {
        return jsonResponse({
          doc: {
            alt: "Updated portrait",
            clinic: "clinic-1",
            doctor: "doctor-1",
            id: "media-new",
            url: "/api/doctorMedia/file/amelia-new.png",
          },
        })
      }
      if (url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctors" && init?.method === "PATCH") {
        return jsonResponse({ error: "unavailable" }, 500)
      }
      if (
        url.pathname === "/api/clinic-dashboard/clinics/clinic-1/doctor-media/media-new" &&
        init?.method === "DELETE"
      ) {
        return new Response(null, { status: 200 })
      }
      return jsonResponse({}, 500)
    })
    const provider = createPayloadDoctorProfileProvider("access-token", "clinic-1", fetcher)

    await expect(
      provider.replaceImage("doctor-1", {
        alt: "Updated portrait",
        bytes: new Uint8Array([1, 2, 3]),
        fileName: "amelia-new.png",
        mimeType: "image/png",
      }),
    ).resolves.toEqual({ error: "temporarily-unavailable", ok: false })
    expect(calls).toEqual([
      "GET /api/clinic-dashboard/clinics/clinic-1/doctors",
      "GET /api/clinic-dashboard/clinics/clinic-1/doctor-specialties",
      "GET /api/medical-specialties",
      "POST /api/clinic-dashboard/clinics/clinic-1/doctor-media",
      "PATCH /api/clinic-dashboard/clinics/clinic-1/doctors",
      "DELETE /api/clinic-dashboard/clinics/clinic-1/doctor-media/media-new",
    ])
  })
})
