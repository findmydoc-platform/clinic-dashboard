import { describe, expect, expectTypeOf, it } from "vitest"
import type { ClinicProfileDraft } from "@/features/clinic-dashboard/clinic-profile/public"
import {
  validateSupportRequest,
  type SupportRequest,
  type SupportRequestErrors,
  type SupportRequestResult,
} from "@/features/clinic-dashboard/support/model/support-request"

describe("readonly domain contracts", () => {
  it("exposes readonly inputs, nested records, and collections", () => {
    expectTypeOf<ClinicProfileDraft>().toEqualTypeOf<Readonly<ClinicProfileDraft>>()
    expectTypeOf<ClinicProfileDraft["address"]>().toEqualTypeOf<Readonly<ClinicProfileDraft["address"]>>()
    expectTypeOf<ClinicProfileDraft["gallery"]>().toEqualTypeOf<
      readonly ClinicProfileDraft["gallery"][number][]
    >()
    expectTypeOf<ClinicProfileDraft["team"][number]>().toEqualTypeOf<
      Readonly<ClinicProfileDraft["team"][number]>
    >()
    expectTypeOf<SupportRequest>().toEqualTypeOf<Readonly<SupportRequest>>()
    expectTypeOf<SupportRequestResult>().toEqualTypeOf<Readonly<SupportRequestResult>>()
    expectTypeOf<SupportRequestErrors>().toEqualTypeOf<Readonly<SupportRequestErrors>>()
  })

  it("validates a frozen support request without mutating it", () => {
    const request = Object.freeze({
      message: "The clinic dashboard does not load the profile overview.",
      subject: "Dashboard profile issue",
    }) satisfies SupportRequest

    expect(validateSupportRequest(request)).toEqual({})
    expect(request).toEqual({
      message: "The clinic dashboard does not load the profile overview.",
      subject: "Dashboard profile issue",
    })
  })
})
