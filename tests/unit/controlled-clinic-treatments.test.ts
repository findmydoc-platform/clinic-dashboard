import {
  createControlledDoctorProfileProvider,
  resetControlledDoctorProfileProvider,
} from "@/features/clinic-dashboard/clinic-profile/server/controlled-doctor-profiles"
import { afterEach, describe, expect, it } from "vitest"
import {
  createControlledClinicTreatmentProvider,
  resetControlledClinicTreatmentProviders,
} from "@/features/clinic-dashboard/clinic-profile/server/controlled-clinic-treatments"

afterEach(resetControlledClinicTreatmentProviders)
afterEach(resetControlledDoctorProfileProvider)

describe("controlled clinic treatment provider", () => {
  it("starts eligible clinic workspaces with distinguishable source offerings", async () => {
    const first = await createControlledClinicTreatmentProvider("controlled-clinic").loadTreatments()
    const second = await createControlledClinicTreatmentProvider("controlled-second-clinic").loadTreatments()
    if (!first.ok || !second.ok) throw new Error("Missing controlled treatment sources")
    expect(first.value.offerings[0]).toMatchObject({
      id: "controlled-offering-1",
      treatment: { id: "controlled-treatment-1" },
    })
    expect(second.value.offerings[0]).toMatchObject({
      id: "controlled-second-clinic-offering-1",
      treatment: { id: "controlled-treatment-2" },
    })
    expect(first.value.offerings[0]?.id).not.toBe(second.value.offerings[0]?.id)
    expect(first.value.offerings[0]?.treatment.id).not.toBe(second.value.offerings[0]?.treatment.id)
  })

  it("persists create and update state across request-scoped provider instances", async () => {
    const firstRequest = createControlledClinicTreatmentProvider("clinic-1")
    const created = await firstRequest.createTreatment({
      price: 125,
      treatmentId: "controlled-treatment-2",
    })
    expect(created).toMatchObject({ ok: true, value: { active: false, price: 125 } })
    if (!created.ok) throw new Error("Controlled treatment was not created")

    const secondRequest = createControlledClinicTreatmentProvider("clinic-1")
    await expect(secondRequest.loadTreatments()).resolves.toMatchObject({
      ok: true,
      value: { offerings: expect.arrayContaining([expect.objectContaining({ id: created.value.id })]) },
    })

    await createControlledDoctorProfileProvider("clinic-1").assignTreatments("clinic-1-controlled-doctor-1", [
      { offeringId: created.value.id, specializationLevel: "specialist" },
    ])
    await expect(
      secondRequest.updateTreatment(created.value.id, {
        active: true,
        expectedRevision: created.value.revision,
        price: 150,
      }),
    ).resolves.toMatchObject({ ok: true, value: { active: true, price: 150 } })

    const thirdRequest = createControlledClinicTreatmentProvider("clinic-1")
    await expect(thirdRequest.loadTreatments()).resolves.toMatchObject({
      ok: true,
      value: {
        offerings: expect.arrayContaining([
          expect.objectContaining({ active: true, id: created.value.id, price: 150 }),
        ]),
      },
    })
  })

  it("isolates controlled state by server-derived clinic and rejects stale revisions", async () => {
    const clinicOne = createControlledClinicTreatmentProvider("clinic-1")
    const clinicTwo = createControlledClinicTreatmentProvider("clinic-2")
    const created = await clinicOne.createTreatment({ price: 125, treatmentId: "controlled-treatment-2" })
    if (!created.ok) throw new Error("Controlled treatment was not created")

    await expect(clinicTwo.loadTreatments()).resolves.not.toMatchObject({
      value: {
        offerings: expect.arrayContaining([expect.objectContaining({ id: created.value.id, price: 125 })]),
      },
    })
    await expect(
      clinicOne.updateTreatment(created.value.id, {
        active: true,
        expectedRevision: "2026-01-01T00:00:00.000Z",
        price: 150,
      }),
    ).resolves.toEqual({ error: "conflict", ok: false })
  })
})

it("isolates retries and requires the pair command for deactivation", async () => {
  const doctors = createControlledDoctorProfileProvider("controlled-clinic", "first")
  const offers = createControlledClinicTreatmentProvider("controlled-clinic", "first")
  const source = await offers.loadTreatments()
  if (!source.ok) throw new Error("Missing offers")
  const offer = source.value.offerings[0]!
  expect(await doctors.updateDoctor("controlled-doctor-1", { active: false })).toMatchObject({
    ok: false,
    error: "conflict",
  })
  expect(
    await offers.updateTreatment(offer.id, { active: false, expectedRevision: offer.revision, price: 250 }),
  ).toMatchObject({ ok: false, error: "conflict" })
  const details = { includedServices: ["One"] }
  const saved = await offers.updateTreatment(offer.id, {
    active: true,
    expectedRevision: offer.revision,
    price: 300,
    offerDetails: details,
  })
  if (!saved.ok) throw new Error("Missing persisted offer")
  details.includedServices.push("Two")
  saved.value.offerDetails?.includedServices?.push("Three")
  expect(await offers.loadTreatments()).toMatchObject({
    value: { offerings: [{ offerDetails: { includedServices: ["One"] } }] },
  })
  expect(
    await createControlledClinicTreatmentProvider("controlled-clinic", "retry").loadTreatments(),
  ).toMatchObject({ value: { offerings: [{ price: 250 }] } })
})
