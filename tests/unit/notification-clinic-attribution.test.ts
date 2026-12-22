import { expect, it } from "vitest"
import { notificationsResponseSchema } from "@/features/clinic-dashboard/notifications/model/notification-schema"
import { visibleNotificationItems } from "@/features/clinic-dashboard/notifications/model/notifications"
import cases from "../fixtures/clinic-notifications-v1.json"

it("requires a bounded source clinic attribution for every presentation entry", () => {
  const response = structuredClone(cases[0]!.response)
  const item = response.items![0]!
  Object.assign(item, { clinic: { id: "clinic-one", name: "Current Clinic One" } })
  expect(notificationsResponseSchema.safeParse(response).success).toBe(true)
  Reflect.deleteProperty(item, "clinic")
  expect(notificationsResponseSchema.safeParse(response).success).toBe(false)
})

it("keeps a group only while at least one member remains visible", () => {
  const groupedCase = cases.find(({ name }) => name === "complete_unread_group_and_individual_read_history")
  const response = notificationsResponseSchema.parse(groupedCase?.response)
  if (response.mode !== "page") throw new Error("Expected a notification page")
  const group = response.items.find((item) => item.kind === "patient_message_group")
  if (!group) throw new Error("Expected a patient message group")

  expect(
    notificationsResponseSchema.safeParse({ ...response, items: [{ ...group, members: [] }] }).success,
  ).toBe(false)
  const expiresAt = Math.max(...group.members.map((member) => Date.parse(member.expiresAt)))
  expect(visibleNotificationItems([group], expiresAt - 1)).toHaveLength(1)
  expect(visibleNotificationItems([group], expiresAt)).toEqual([])
})
