import type { Meta, StoryObj } from "@storybook/nextjs-vite"
import { useState } from "react"
import { expect, fn, userEvent, within, waitFor } from "storybook/test"
import cases from "../../../../tests/fixtures/clinic-notifications-v1.json"
import { NotificationCenter } from "./NotificationCenter"
import { notificationsResponseSchema } from "./model/notification-schema"
import type { NotificationCommands, NotificationMarkResult, NotificationItem } from "./model/notifications"
import { updateNotificationFixtureMembers } from "./testing/notifications.fixtures"

const page = notificationsResponseSchema.parse(cases[0]!.response)
if (page.mode !== "page") throw new Error("Expected notification page fixture")
const commands = {
  markRead: fn(async () => ({
    ok: true as const,
    value: {
      contractVersion: "clinic-notifications-v1" as const,
      serverTime: "2026-10-14T09:01:00.000Z",
      acknowledged: true as const,
    },
  })),
  load: fn(async (query: import("./model/notifications").NotificationReadQuery) => ({
    ok: true as const,
    value:
      query.mode === "summary"
        ? {
            contractVersion: "clinic-notifications-v1" as const,
            serverTime: "2026-10-14T09:00:01.000Z",
            mode: "summary" as const,
            unreadCount: 1,
            nextUnreadCountChangeAt: "2027-01-12T09:00:00.000Z",
          }
        : page.mode === "page"
          ? { ...page, view: query.view }
          : page,
  })),
}
const meta = {
  component: NotificationCenter,
  title: "Clinic Dashboard/Notifications/Organisms/Notification Center",
  tags: ["domain:notifications", "layer:organism", "status:stable"],
  parameters: { layout: "fullscreen" },
  args: { commands, initialState: { status: "ready", response: page }, open: false, onOpenChange: fn() },
  render: function ControlledCenter(args) {
    const [open, setOpen] = useState(args.open)
    return (
      <div className="flex min-h-screen justify-end p-4">
        <NotificationCenter {...args} open={open} onOpenChange={setOpen} />
      </div>
    )
  },
} satisfies Meta<typeof NotificationCenter>
export default meta
type Story = StoryObj<typeof meta>
export const NewInquiry: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole("button", { name: "Notifications, 1 unread notification" }))
    const dialog = await canvas.findByRole("dialog", { name: "Notifications" })
    await expect(await within(dialog).findByText("Synthetic event")).toBeVisible()
    await expect(within(dialog).getByRole("tab", { name: "Unread (1)" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    await userEvent.click(within(dialog).getByRole("button", { name: "Options for Synthetic event" }))
    await expect(
      await within(dialog).findByRole("menuitem", { name: "Mark as read: Synthetic event" }),
    ).toBeVisible()
    await userEvent.keyboard("{Escape}")
    await userEvent.keyboard("{Escape}")
    await expect(canvas.getByRole("button", { name: "Notifications, 1 unread notification" })).toHaveFocus()
  },
}
const renderPersonalMarking: NonNullable<Story["render"]> = function PersonalMarking(args) {
  const [source] = useState(() => {
    let read = false
    return {
      async load(query: import("./model/notifications").NotificationReadQuery) {
        return {
          ok: true as const,
          value:
            page.mode === "page"
              ? {
                  ...page,
                  view: query.mode === "page" ? query.view : ("unread" as const),
                  unreadCount: read ? 0 : 1,
                  nextUnreadCountChangeAt: read ? null : "2027-01-12T09:00:00.000Z",
                  items: read
                    ? query.mode === "page" && query.view === "all"
                      ? page.items.map((item) =>
                          updateNotificationFixtureMembers(item, (member) => ({
                            ...member,
                            readAt: "2026-10-14T09:01:00.000Z",
                          })),
                        )
                      : []
                    : page.items,
                }
              : page,
        }
      },
      markRead: fn(async (input: Readonly<{ notificationIds: readonly string[] }>) => {
        expect(input.notificationIds).toEqual(["notification-001"])
        read = true
        return {
          ok: true as const,
          value: {
            contractVersion: "clinic-notifications-v1" as const,
            serverTime: "2026-10-14T09:01:00.000Z",
            acknowledged: true as const,
          },
        }
      }),
    }
  })
  return (
    <div className="flex min-h-screen justify-end p-4">
      <NotificationCenter {...args} commands={source} open={true} />
    </div>
  )
}
const playExplicitMarking: NonNullable<Story["play"]> = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await userEvent.click(await canvas.findByRole("button", { name: "Options for Synthetic event" }))
  await userEvent.click(await canvas.findByRole("menuitem", { name: "Mark as read: Synthetic event" }))
  await expect(await canvas.findByText("Marked as read.")).toBeVisible()
  await expect(await canvas.findByText("You're all caught up.")).toBeVisible()
  await expect(canvas.getByRole("button", { name: "Notifications, 0 unread notifications" })).toBeVisible()
  await userEvent.click(canvas.getByRole("tab", { name: "All" }))
  await expect(await canvas.findByText("Synthetic event")).toBeVisible()
  await expect(canvas.queryByRole("button", { name: "Options for Synthetic event" })).not.toBeInTheDocument()
}
export const ExplicitMarking: Story = { render: renderPersonalMarking, play: playExplicitMarking }

function markingFailureRender(
  result: NotificationMarkResult,
  refreshFails: boolean | "throws" = false,
): NonNullable<Story["render"]> {
  return function MarkingOutcome(args) {
    const [source] = useState(() => {
      let submitted = false
      return {
        async load(query) {
          if (submitted && refreshFails === "throws") throw new Error("Refresh connection lost")
          if (submitted && refreshFails) return { ok: false, error: "SERVICE_UNAVAILABLE" }
          return commands.load(query)
        },
        markRead: fn(async () => {
          submitted = true
          return result
        }),
      } satisfies NotificationCommands
    })
    return (
      <div className="flex min-h-screen justify-end p-4">
        <NotificationCenter {...args} commands={source} open={true} />
      </div>
    )
  }
}
async function markSynthetic(canvasElement: HTMLElement) {
  const canvas = within(canvasElement)
  await userEvent.click(await canvas.findByRole("button", { name: "Options for Synthetic event" }))
  await userEvent.click(await canvas.findByRole("menuitem", { name: "Mark as read: Synthetic event" }))
  return canvas
}
export const DefiniteRejection: Story = {
  render: markingFailureRender({ ok: false, error: "SERVICE_UNAVAILABLE", writeOutcome: "not_committed" }),
  play: async ({ canvasElement }) => {
    const canvas = await markSynthetic(canvasElement)
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Notifications weren't marked as read.")
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeEnabled()
    await expect(canvas.queryByText("Marked as read.")).not.toBeInTheDocument()
  },
}
export const UnknownOutcome: Story = {
  render: markingFailureRender({ ok: false, error: "SERVICE_UNAVAILABLE", writeOutcome: "unknown" }),
  play: async ({ canvasElement }) => {
    const canvas = await markSynthetic(canvasElement)
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "We couldn't confirm whether these notifications were marked as read.",
    )
    await expect(canvas.getByRole("button", { name: "Check status" })).toBeEnabled()
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeEnabled()
  },
}
export const ConfirmedThenRefreshFailed: Story = {
  render: markingFailureRender(
    {
      ok: true,
      value: {
        contractVersion: "clinic-notifications-v1",
        serverTime: "2026-10-14T09:01:00.000Z",
        acknowledged: true,
      },
    },
    true,
  ),
  play: async ({ canvasElement }) => {
    const canvas = await markSynthetic(canvasElement)
    await expect(
      await canvas.findByText("Marked as read. Notifications couldn't be refreshed."),
    ).toBeVisible()
    await expect(canvas.getByText("Synthetic event")).toBeVisible()
    await expect(canvas.getByText("List and unread count may be outdated.")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }))
    await expect(
      await canvas.findByText("Marked as read. Notifications couldn't be refreshed."),
    ).toBeVisible()
  },
}
export const ThrottledUnknown: Story = {
  render: markingFailureRender({
    ok: false,
    error: "RATE_LIMITED",
    writeOutcome: "unknown",
    retryAfter: "1",
  }),
  play: async ({ canvasElement }) => {
    const canvas = await markSynthetic(canvasElement)
    await expect(await canvas.findByRole("button", { name: "Try again" })).toBeDisabled()
    await expect(canvas.getByRole("button", { name: "Check status" })).toBeDisabled()
    await waitFor(() => expect(canvas.getByRole("button", { name: "Try again" })).toBeEnabled(), {
      timeout: 2_000,
    })
  },
}
export const ConfirmedRefreshConnectionLost: Story = {
  render: markingFailureRender(
    {
      ok: true,
      value: {
        contractVersion: "clinic-notifications-v1",
        serverTime: "2026-10-14T09:01:00.000Z",
        acknowledged: true,
      },
    },
    "throws",
  ),
  play: async ({ canvasElement }) => {
    const canvas = await markSynthetic(canvasElement)
    await expect(
      await canvas.findByText("Marked as read. Notifications couldn't be refreshed."),
    ).toBeVisible()
    await expect(canvas.getByText("Synthetic event")).toBeVisible()
  },
}
export const FixedSelectionAfterLaterArrival: Story = {
  render: function LaterMessage(args) {
    const [source] = useState(() => {
      let submissions = 0
      let reads = 0
      return {
        async load(query) {
          reads += 1
          if (page.mode !== "page") throw new Error("Expected page fixture")
          const base = page.items[0]!.members[0]!
          const [first, ...rest] = ["message-a", "message-b", ...(reads > 1 ? ["message-c"] : [])]
            .filter((id) => submissions < 2 || id === "message-c")
            .map((id) => ({
              ...base,
              sourceRecord: { kind: "inquiry" as const, id: "record-001" },
              notificationId: id,
              eventType: "patient_message_received" as const,
              sourceOccurrence: { kind: "patient_message" as const, id },
            }))
          return {
            ok: true as const,
            value: {
              ...page,
              view: query.mode === "page" ? query.view : ("unread" as const),
              items: first
                ? [
                    {
                      ...page.items[0]!,
                      kind: "patient_message_group" as const,
                      display: { eventLabel: `${rest.length + 1} new messages` },
                      members: [first, ...rest],
                    },
                  ]
                : [],
            },
          }
        },
        markRead: fn(async (input) => {
          expect(input.notificationIds).toEqual(["message-a", "message-b"])
          submissions += 1
          return submissions === 1
            ? { ok: false as const, error: "SERVICE_UNAVAILABLE" as const, writeOutcome: "unknown" as const }
            : {
                ok: true as const,
                value: {
                  contractVersion: "clinic-notifications-v1" as const,
                  serverTime: "2026-10-14T09:01:00.000Z",
                  acknowledged: true as const,
                },
              }
        }),
      } satisfies NotificationCommands
    })
    return (
      <div className="flex min-h-screen justify-end p-4">
        <NotificationCenter {...args} commands={source} open={true} />
      </div>
    )
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Options for 2 new messages" }))
    await userEvent.click(await canvas.findByRole("menuitem", { name: "Mark as read: 2 new messages" }))
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "We couldn't confirm whether these notifications were marked as read.",
    )
    await userEvent.click(canvas.getByRole("button", { name: "Check status" }))
    await expect(await canvas.findByText("3 new messages")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }))
    await expect(await canvas.findByText("Marked as read.")).toBeVisible()
    await expect(await canvas.findByText("1 new message")).toBeVisible()
  },
}
export const MobileExplicitMarking: Story = {
  render: renderPersonalMarking,
  globals: { viewport: { value: "mobile320Short" } },
  play: async (context) => {
    await playExplicitMarking(context)
    await expect(context.canvasElement.scrollWidth).toBeLessThanOrEqual(context.canvasElement.clientWidth)
  },
}
export const MobileKeyboardMarking: Story = {
  render: renderPersonalMarking,
  globals: { viewport: { value: "mobile320Short" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole("button", { name: "Options for Synthetic event" })).toBeVisible()
    await userEvent.keyboard("{Tab}{Tab}{Tab}{Enter}")
    await expect(await canvas.findByRole("menuitem", { name: "Mark as read: Synthetic event" })).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    await expect(await canvas.findByText("You're all caught up.")).toBeVisible()
    await waitFor(() => expect(canvas.getByRole("tab", { name: "Unread (0)" })).toHaveFocus())
  },
}
export const KeyboardMarkingPendingReceipt: Story = {
  globals: { viewport: { value: "mobile320Short" } },
  play: async ({ args, mount }) => {
    let complete!: () => void
    const receipt = new Promise<void>((resolve) => {
      complete = resolve
    })
    let read = false
    const source: NotificationCommands = {
      load: async (query) => ({
        ok: true,
        value:
          page.mode === "page"
            ? {
                ...page,
                view: query.mode === "page" ? query.view : "unread",
                unreadCount: read ? 0 : 1,
                nextUnreadCountChangeAt: read ? null : "2027-01-12T09:00:00.000Z",
                items: read ? [] : page.items,
              }
            : page,
      }),
      markRead: fn(
        async (input: Readonly<{ notificationIds: readonly string[] }>): Promise<NotificationMarkResult> => {
          expect(input.notificationIds).toEqual(["notification-001"])
          await receipt
          read = true
          return {
            ok: true,
            value: {
              contractVersion: "clinic-notifications-v1",
              serverTime: "2026-10-14T09:01:00.000Z",
              acknowledged: true,
            },
          }
        },
      ),
    }
    const canvas = await mount(
      <NotificationCenter
        {...args}
        open
        commands={source}
        initialState={{ status: "ready", response: page }}
      />,
    )
    await expect(await canvas.findByRole("button", { name: "Options for Synthetic event" })).toBeVisible()
    await userEvent.keyboard("{Tab}{Tab}{Tab}{Enter}")
    await expect(await canvas.findByRole("menuitem", { name: "Mark as read: Synthetic event" })).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    try {
      await expect(await canvas.findByText("Marking as read…")).toBeVisible()
      await waitFor(() => expect(canvas.getByRole("tab", { name: "Unread (1)" })).toHaveFocus())
    } finally {
      complete()
    }
    await expect(await canvas.findByText("You're all caught up.")).toBeVisible()
    expect(source.markRead).toHaveBeenCalledTimes(1)
    expect(source.markRead).toHaveBeenCalledWith({ notificationIds: ["notification-001"] })
    await waitFor(() => expect(canvas.getByRole("tab", { name: "Unread (0)" })).toHaveFocus())
  },
}

export const KeyboardMarkingInAll: Story = {
  render: renderPersonalMarking,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole("button", { name: "Options for Synthetic event" })).toBeVisible()
    await userEvent.click(canvas.getByRole("tab", { name: "All" }))
    await expect(await canvas.findByRole("button", { name: "Options for Synthetic event" })).toBeVisible()
    await userEvent.keyboard("{Tab}{Tab}{Tab}{Enter}{Enter}")
    await expect(await canvas.findByText("Marked as read.")).toBeVisible()
    await expect(await canvas.findByText("Synthetic event")).toBeVisible()
    await waitFor(() => expect(canvas.getByRole("tab", { name: "All" })).toHaveFocus())
  },
}

export const OpensBeforePersonalMarking: Story = {
  args: { onDestinationOpen: fn(), commands: { ...commands, markRead: fn(commands.markRead) } },
  render: function Opening(args) {
    const [open, setOpen] = useState(true)
    const [target] = useState(() => {
      let display: (() => void) | undefined
      return {
        open: async () => {
          await new Promise<void>((resolve) => {
            display = resolve
          })
          return "displayed" as const
        },
        display: () => display?.(),
      }
    })
    return (
      <div className="flex min-h-screen justify-end p-4">
        <button onClick={target.display}>Display exact destination</button>
        <NotificationCenter {...args} open={open} onOpenChange={setOpen} onDestinationOpen={target.open} />
      </div>
    )
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Open Synthetic event" }))
    await expect(args.commands.markRead).not.toHaveBeenCalled()
    await userEvent.click(canvas.getByRole("button", { name: "Display exact destination" }))
    await waitFor(() =>
      expect(args.commands.markRead).toHaveBeenCalledWith({ notificationIds: ["notification-001"] }),
    )
  },
}
export const UnavailableTargetAllowsExplicitMarking: Story = {
  args: {
    onDestinationOpen: fn(async () => "unavailable" as const),
    commands: { ...commands, markRead: fn(commands.markRead) },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole("button", { name: "Notifications, 1 unread notification" }))
    await userEvent.click(await canvas.findByRole("button", { name: "Open Synthetic event" }))
    await expect(
      await canvas.findByText("This inquiry is unavailable. You can still mark the notification as read."),
    ).toBeVisible()
    await expect(args.commands.markRead).not.toHaveBeenCalled()
    await userEvent.click(await canvas.findByRole("button", { name: "Options for Synthetic event" }))
    await userEvent.click(await canvas.findByRole("menuitem", { name: "Mark as read: Synthetic event" }))
    await waitFor(() => expect(args.commands.markRead).toHaveBeenCalledOnce())
  },
}

export const OpeningKeepsOriginalMembersDuringRefresh: Story = {
  args: { commands: { ...commands, markRead: fn(commands.markRead) } },
  render: function FixedOpening(args) {
    const [source] = useState(() => {
      let finish: (() => void) | undefined
      let reads = 0
      return {
        finish: () => finish?.(),
        open: async () => {
          await new Promise<void>((resolve) => {
            finish = resolve
          })
          return "displayed" as const
        },
        commands: {
          ...args.commands,
          async load(query: import("./model/notifications").NotificationReadQuery) {
            reads += 1
            if (page.mode !== "page") throw new Error("Expected page")
            const base = page.items[0]!
            const member = (id: string) => ({
              ...base.members[0],
              sourceRecord: { kind: "inquiry" as const, id: "record-001" },
              notificationId: id,
              eventType: "patient_message_received" as const,
              sourceOccurrence: { kind: "patient_message" as const, id },
            })
            return {
              ok: true as const,
              value: {
                ...page,
                view: query.mode === "page" ? query.view : ("unread" as const),
                items: [
                  {
                    ...base,
                    kind: "patient_message_group" as const,
                    display: { eventLabel: reads > 1 ? "3 new messages" : "2 new messages" },
                    members: [
                      member("selected-a"),
                      member("selected-b"),
                      ...(reads > 1 ? [member("later-c")] : []),
                    ],
                  } satisfies NotificationItem,
                ],
              },
            }
          },
        },
      }
    })
    return (
      <div className="flex min-h-screen justify-end p-4">
        <button onClick={source.finish}>Display selected inquiry</button>
        <NotificationCenter
          {...args}
          commands={source.commands}
          open={true}
          onDestinationOpen={source.open}
        />
      </div>
    )
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Open 2 new messages" }))
    await userEvent.click(canvas.getByRole("tab", { name: "All" }))
    await expect(await canvas.findByText("3 new messages")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Display selected inquiry" }))
    await waitFor(() =>
      expect(args.commands.markRead).toHaveBeenCalledWith({ notificationIds: ["selected-a", "selected-b"] }),
    )
  },
}
export const ScopeReplacementCancelsPendingOpening: Story = {
  args: { commands: { ...commands, markRead: fn(commands.markRead) } },
  render: function ChangedScope(args) {
    const [scope, setScope] = useState("first-scope")
    const [target] = useState(() => {
      let finish: (() => void) | undefined
      return {
        finish: () => finish?.(),
        open: async () => {
          await new Promise<void>((resolve) => {
            finish = resolve
          })
          return "displayed" as const
        },
      }
    })
    return (
      <div className="flex min-h-screen justify-end p-4">
        <button onClick={() => setScope("new-scope")}>Change authenticated scope</button>
        <button onClick={target.finish}>Finish previous opening</button>
        <NotificationCenter key={scope} {...args} open={true} onDestinationOpen={target.open} />
      </div>
    )
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Open Synthetic event" }))
    await userEvent.click(canvas.getByRole("button", { name: "Change authenticated scope" }))
    await userEvent.click(canvas.getByRole("button", { name: "Finish previous opening" }))
    await expect(args.commands.markRead).not.toHaveBeenCalled()
  },
}

export const MobileKeyboardOpening: Story = {
  args: {
    open: true,
    onDestinationOpen: fn(async () => "displayed" as const),
    commands: { ...commands, markRead: fn(commands.markRead) },
  },
  globals: { viewport: { value: "mobile320Short" } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole("button", { name: "Open Synthetic event" })).toBeVisible()
    await userEvent.keyboard("{Tab}{Tab}{Tab}")
    await expect(canvas.getByRole("button", { name: "Open Synthetic event" })).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    await waitFor(() => expect(args.onDestinationOpen).toHaveBeenCalledOnce())
    await waitFor(() =>
      expect(args.commands.markRead).toHaveBeenCalledWith({ notificationIds: ["notification-001"] }),
    )
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth)
  },
}
export const MobileUnmountClosesDialog: Story = {
  globals: { viewport: { value: "mobile320Short" } },
  render: function UnmountableCenter(args) {
    const [visible, setVisible] = useState(true)
    const [continued, setContinued] = useState(false)
    return (
      <div>
        {visible ? (
          <NotificationCenter {...args} open onOpenChange={(next) => !next && setVisible(false)} />
        ) : (
          <p>Notification center removed</p>
        )}
        <button type="button" onClick={() => setContinued(true)}>
          Continue after notifications
        </button>
        {continued ? <p>Background controls are available</p> : null}
      </div>
    )
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const dialog = (await canvas.findByRole("dialog", { name: "Notifications" })) as HTMLDialogElement
    await userEvent.click(within(dialog).getByRole("button", { name: "Close notifications" }))
    await expect(await canvas.findByText("Notification center removed")).toBeVisible()
    await expect(dialog.open).toBe(false)
    await userEvent.click(canvas.getByRole("button", { name: "Continue after notifications" }))
    await expect(await canvas.findByText("Background controls are available")).toBeVisible()
  },
}
export const DarkOpenedTargetWithUnknownReceipt: Story = {
  args: {
    open: true,
    onDestinationOpen: fn(async () => "displayed" as const),
    commands: {
      ...commands,
      markRead: fn(async () => ({
        ok: false as const,
        error: "SERVICE_UNAVAILABLE" as const,
        writeOutcome: "unknown" as const,
      })),
    },
  },
  globals: { theme: "dark", viewport: { value: "mobile320Short" } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Open Synthetic event" }))
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "We couldn't confirm whether these notifications were marked as read.",
    )
    await expect(args.onDestinationOpen).toHaveBeenCalledOnce()
    await expect(canvas.getByRole("button", { name: "Check status" })).toBeEnabled()
  },
}

const moderationConfirmed = notificationsResponseSchema.parse({
  ...cases[10]!.response,
  items: cases[10]!.response.items!.map((item) => ({
    ...item,
    display: { eventLabel: "Inquiry appeal decision", outcome: "confirmed" },
  })),
})
const moderationCommands = {
  ...commands,
  load: fn(async () => ({ ok: true as const, value: moderationConfirmed })),
  markRead: fn(commands.markRead),
} satisfies NotificationCommands
export const ModerationConfirmedOutcome: Story = {
  args: {
    open: true,
    initialState: { status: "ready", response: moderationConfirmed },
    commands: moderationCommands,
    onDestinationOpen: fn(async () => "displayed" as const),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText("Restriction confirmed")).toBeVisible()
    await expect(canvas.getByRole("button", { name: "Open Inquiry appeal decision" })).toBeVisible()
    await expect(canvas.queryByText("confirmed", { exact: true })).not.toBeInTheDocument()
  },
}

const moderationLifted = notificationsResponseSchema.parse({
  ...cases[11]!.response,
  items: cases[11]!.response.items!.map((item) => ({
    ...item,
    display: { eventLabel: "Inquiry appeal decision", outcome: "lifted" },
  })),
})
export const ModerationLiftedOutcome: Story = {
  args: {
    open: true,
    initialState: { status: "ready", response: moderationLifted },
    onDestinationOpen: fn(async () => "displayed" as const),
    commands: { ...commands, load: fn(async () => ({ ok: true as const, value: moderationLifted })) },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText("Restriction lifted")).toBeVisible()
    await expect(canvas.getByRole("button", { name: "Open Inquiry appeal decision" })).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Close notifications" }))
  },
}
export const ModerationUnavailableTarget: Story = {
  args: {
    open: true,
    initialState: { status: "ready", response: moderationConfirmed },
    commands: moderationCommands,
    onDestinationOpen: fn(async () => "unavailable" as const),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Open Inquiry appeal decision" }))
    await expect(
      await canvas.findByText("This inquiry is unavailable. You can still mark the notification as read."),
    ).toBeVisible()
    await expect(args.commands.markRead).not.toHaveBeenCalled()
    await userEvent.click(canvas.getByRole("button", { name: "Options for Inquiry appeal decision" }))
    await userEvent.click(
      await canvas.findByRole("menuitem", { name: "Mark as read: Inquiry appeal decision" }),
    )
    await waitFor(() => expect(args.commands.markRead).toHaveBeenCalledOnce())
  },
}
export const ModerationCancelledOpening: Story = {
  args: {
    open: true,
    initialState: { status: "ready", response: moderationConfirmed },
    commands: moderationCommands,
    onDestinationOpen: fn(async () => "cancelled" as const),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Open Inquiry appeal decision" }))
    await expect(args.onDestinationOpen).toHaveBeenCalledOnce()
    await expect(args.commands.markRead).not.toHaveBeenCalled()
    await expect(canvas.getByText("Restriction confirmed")).toBeVisible()
  },
}
const fixture = notificationsResponseSchema.parse(
  cases.find((item) => item.name === "complete_unread_group_and_individual_read_history")!.response,
)
if (fixture.mode !== "page") throw new Error("Expected complete group fixture")
const group = fixture.items[0]!
const messageGroupCommands: NotificationCommands = {
  load: fn(async (query) => ({
    ok: true as const,
    value:
      query.mode === "summary"
        ? {
            contractVersion: "clinic-notifications-v1" as const,
            serverTime: fixture.serverTime,
            mode: "summary" as const,
            unreadCount: 1,
            nextUnreadCountChangeAt: "2027-01-12T09:09:00.000Z",
          }
        : { ...fixture, view: query.view, items: query.view === "unread" ? [group] : fixture.items },
  })),
  markRead: fn(async () => ({
    ok: true as const,
    value: {
      contractVersion: "clinic-notifications-v1" as const,
      serverTime: fixture.serverTime,
      acknowledged: true as const,
    },
  })),
}
const messageGroupArgs = {
  commands: messageGroupCommands,
  initialState: {
    status: "ready" as const,
    response: { ...fixture, view: "unread" as const, items: [group] },
  },
  open: true,
}
export const PatientMessageNewestTime: Story = {
  args: messageGroupArgs,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText("2 new messages")).toBeVisible()
    await expect(canvas.getByText("9:09 AM")).toBeVisible()
    await expect(canvas.queryByText("9:05 AM")).not.toBeInTheDocument()
    await expect(canvas.getByRole("button", { name: "Notifications, 1 unread notification" })).toBeVisible()
  },
}
export const PatientMessagePersonalHistory: Story = {
  args: messageGroupArgs,
  render: function PersonalGroup(args) {
    const [open, setOpen] = useState(args.open)
    const [source] = useState(() => {
      let acknowledged = false
      return {
        async load(query) {
          const items: NotificationItem[] = acknowledged
            ? query.mode === "page" && query.view === "all"
              ? group.members.map((member) => ({
                  ...group,
                  kind: "occurrence",
                  clinic: { id: "clinic-1", name: "Clinic One" },
                  presentationId: member.notificationId,
                  display: { eventLabel: "New patient message" },
                  members: [{ ...member, readAt: fixture.serverTime }],
                }))
              : []
            : [group]
          return {
            ok: true as const,
            value: {
              ...fixture,
              view: query.mode === "page" ? query.view : ("unread" as const),
              unreadCount: acknowledged ? 0 : 1,
              nextUnreadCountChangeAt: acknowledged ? null : "2027-01-12T09:09:00.000Z",
              items,
            },
          }
        },
        markRead: fn(async (input) => {
          expect(input.notificationIds).toEqual(["group-oldest", "group-newest"])
          acknowledged = true
          return {
            ok: true as const,
            value: {
              contractVersion: "clinic-notifications-v1" as const,
              serverTime: fixture.serverTime,
              acknowledged: true as const,
            },
          }
        }),
      } satisfies NotificationCommands
    })
    return (
      <div className="flex min-h-screen justify-end p-4">
        <NotificationCenter {...args} commands={source} open={open} onOpenChange={setOpen} />
      </div>
    )
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      await canvas.findByRole("button", { name: "Options for 2 new messages from Synthetic Patient" }),
    )
    await userEvent.click(
      await canvas.findByRole("menuitem", { name: "Mark as read: 2 new messages from Synthetic Patient" }),
    )
    await expect(await canvas.findByText("You're all caught up.")).toBeVisible()
    await userEvent.click(canvas.getByRole("tab", { name: "All" }))
    await waitFor(() => expect(canvas.getAllByText("New patient message")).toHaveLength(2))
    await expect(canvas.queryByRole("button", { name: /Options for/ })).not.toBeInTheDocument()
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth)
    await userEvent.click(canvas.getByRole("button", { name: "Close notifications" }))
  },
}
export const MarkDisplayedUnreadEntries: Story = {
  args: { open: true },
  render: function DisplayedSelection(args) {
    const [open, setOpen] = useState(args.open)
    const [source] = useState(() => {
      let marked = false
      const separate = page.mode === "page" ? page.items[0]! : fixture.items[0]!
      return {
        async load(query) {
          if (query.mode === "summary")
            return {
              ok: true as const,
              value: {
                contractVersion: "clinic-notifications-v1" as const,
                serverTime: fixture.serverTime,
                mode: "summary" as const,
                unreadCount: marked ? 0 : 2,
                nextUnreadCountChangeAt: marked ? null : "2027-01-12T09:09:00.000Z",
              },
            }
          const unread = marked ? [] : [group, separate]
          return {
            ok: true as const,
            value: {
              ...fixture,
              view: query.view,
              unreadCount: marked ? 0 : 2,
              nextUnreadCountChangeAt: marked ? null : "2027-01-12T09:09:00.000Z",
              items: query.view === "unread" ? unread : [...unread, fixture.items[1]!],
            },
          }
        },
        markRead: fn(async (input) => {
          expect(input.notificationIds).toEqual(["group-oldest", "group-newest", "notification-001"])
          marked = true
          return {
            ok: true as const,
            value: {
              contractVersion: "clinic-notifications-v1" as const,
              serverTime: fixture.serverTime,
              acknowledged: true as const,
            },
          }
        }),
      } satisfies NotificationCommands
    })
    return (
      <div className="flex min-h-screen justify-end p-4">
        <NotificationCenter {...args} commands={source} open={open} onOpenChange={setOpen} />
      </div>
    )
  },
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement)
    const started = performance.now()
    const phase = (name: string) =>
      console.warn(
        JSON.stringify({
          event: "notification_story.phase",
          story: "MarkDisplayedUnreadEntries",
          phase: name,
          elapsedMs: Math.round(performance.now() - started),
        }),
      )
    await step("loaded unread feed", async () => {
      phase("loaded unread feed:start")
      await expect(
        await canvas.findByRole("button", { name: "Notifications, 2 unread notifications" }),
      ).toBeVisible()
      await expect(await canvas.findByText("2 new messages")).toBeVisible()
      phase("loaded unread feed:complete")
    })
    await step("select All view", async () => {
      phase("select All view:start")
      await userEvent.click(await canvas.findByRole("tab", { name: "All" }))
      phase("select All view:click-complete")
      await expect(canvas.getByRole("tab", { name: "All" })).toHaveAttribute("aria-selected", "true")
      await expect(await canvas.findByRole("button", { name: "Mark 2 shown as read" })).toBeVisible()
      phase("select All view:complete")
    })
    await step("mark displayed entries", async () => {
      phase("mark displayed entries:start")
      await userEvent.click(canvas.getByRole("button", { name: "Mark 2 shown as read" }))
      phase("mark displayed entries:click-complete")
      await expect(await canvas.findByText("Marked as read.")).toBeVisible()
      phase("mark displayed entries:complete")
    })
    await step("verify result and close", async () => {
      phase("verify result and close:start")
      await expect(
        canvas.getByRole("button", { name: "Notifications, 0 unread notifications" }),
      ).toBeVisible()
      await expect(canvas.queryByRole("button", { name: /Mark \d+ shown as read/ })).not.toBeInTheDocument()
      await userEvent.click(canvas.getByRole("button", { name: "Close notifications" }))
      phase("verify result and close:complete")
    })
  },
}
export const DisplayedUnreadAction: Story = {
  args: { open: true },
  render: MarkDisplayedUnreadEntries.render,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      await canvas.findByRole("button", { name: "Notifications, 2 unread notifications" }),
    ).toBeVisible()
    await expect(await canvas.findByRole("button", { name: "Mark 2 shown as read" })).toBeVisible()
    await expect(canvas.getByText("2 new messages")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Close notifications" }))
  },
}
export const MarkLoadedPagesKeepsOriginalSelection: Story = {
  args: messageGroupArgs,
  render: function LoadedSelection(args) {
    const [source] = useState(() => {
      let submissions = 0
      const separate = {
        ...(page.mode === "page" ? page.items[0]! : fixture.items[0]!),
        display: { eventLabel: "Older inquiry" },
      } satisfies NotificationItem
      const later = {
        ...separate,
        clinic: { id: "clinic-1", name: "Clinic One" },
        presentationId: "later-arrival",
        display: { eventLabel: "Later inquiry" },
        members: [{ ...separate.members[0]!, notificationId: "later-arrival" }],
      } satisfies NotificationItem
      return {
        async load(query) {
          if (query.mode === "summary") return messageGroupCommands.load(query)
          if (query.cursor)
            return {
              ok: true as const,
              value: {
                contractVersion: "clinic-notifications-v1" as const,
                serverTime: fixture.serverTime,
                mode: "page" as const,
                view: query.view,
                items: [separate],
                nextCursor: null,
              },
            }
          return {
            ok: true as const,
            value: {
              ...fixture,
              view: query.view,
              unreadCount: submissions === 2 ? 1 : submissions === 1 ? 3 : 2,
              items: submissions === 2 ? [later] : submissions === 1 ? [later, group] : [group],
              nextCursor: submissions === 0 ? "older-page" : null,
            },
          }
        },
        markRead: fn(async (input) => {
          expect(input.notificationIds).toEqual(["group-oldest", "group-newest", "notification-001"])
          submissions += 1
          return submissions === 1
            ? { ok: false as const, error: "SERVICE_UNAVAILABLE" as const, writeOutcome: "unknown" as const }
            : {
                ok: true as const,
                value: {
                  contractVersion: "clinic-notifications-v1" as const,
                  serverTime: fixture.serverTime,
                  acknowledged: true as const,
                },
              }
        }),
      } satisfies NotificationCommands
    })
    return (
      <div className="flex min-h-screen justify-end p-4">
        <NotificationCenter {...args} commands={source} />
      </div>
    )
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Load more" }))
    await expect(await canvas.findByRole("button", { name: "Mark 2 shown as read" })).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Mark 2 shown as read" }))
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "We couldn't confirm whether these notifications were marked as read.",
    )
    await userEvent.click(canvas.getByRole("button", { name: "Check status" }))
    await expect(
      await canvas.findByRole("button", { name: "Notifications, 3 unread notifications" }),
    ).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }))
    await expect(await canvas.findByText("Marked as read.")).toBeVisible()
    await expect(canvas.getByRole("button", { name: "Mark 1 shown as read" })).toBeVisible()
    await expect(canvas.queryByText("2 new messages")).not.toBeInTheDocument()
    await expect(canvas.queryByText("Older inquiry")).not.toBeInTheDocument()
    await expect(canvas.getByText("Later inquiry")).toBeVisible()
    await userEvent.click(canvas.getByRole("tab", { name: "All" }))
    await expect(await canvas.findByRole("button", { name: "Mark 1 shown as read" })).toBeVisible()
  },
}
export const PatientMessageOldestAnchor: Story = {
  args: {
    ...messageGroupArgs,
    onDestinationOpen: fn(async () => "displayed" as const),
    commands: { ...messageGroupCommands, markRead: fn(messageGroupCommands.markRead) },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      await canvas.findByRole("button", { name: "Open 2 new messages from Synthetic Patient" }),
    )
    await waitFor(() =>
      expect(args.onDestinationOpen).toHaveBeenCalledWith(
        expect.objectContaining({
          destination: {
            kind: "inquiry",
            inquiryId: "record-203",
            anchor: { kind: "message", id: "source-oldest" },
          },
        }),
        expect.any(AbortSignal),
      ),
    )
    await waitFor(() =>
      expect(args.commands.markRead).toHaveBeenCalledWith({
        notificationIds: ["group-oldest", "group-newest"],
      }),
    )
  },
}
export const PatientMessageAnchorAfterOldestExpires: Story = {
  args: {
    ...messageGroupArgs,
    onDestinationOpen: fn(async () => "displayed" as const),
  },
  render: function ExpiredAnchorCenter(args) {
    const [source] = useState(() => {
      const now = Date.now()
      const remaining = updateNotificationFixtureMembers(group, (member, index) => {
        const expiresAt = now + (index === 0 ? -1_000 : 60_000)
        return {
          ...member,
          occurredAt: new Date(expiresAt - 90 * 24 * 60 * 60 * 1_000).toISOString(),
          expiresAt: new Date(expiresAt).toISOString(),
        }
      })
      return {
        load: fn(async (query: import("./model/notifications").NotificationReadQuery) =>
          query.mode === "summary"
            ? messageGroupCommands.load(query)
            : { ok: true as const, value: { ...fixture, view: query.view, items: [remaining] } },
        ),
        markRead: fn(messageGroupCommands.markRead),
      } satisfies NotificationCommands
    })
    return <NotificationCenter {...args} commands={source} />
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      await canvas.findByRole("button", { name: "Open 1 new message from Synthetic Patient" }),
    )
    await waitFor(() =>
      expect(args.onDestinationOpen).toHaveBeenCalledWith(
        expect.objectContaining({
          destination: {
            kind: "inquiry",
            inquiryId: "record-203",
            anchor: { kind: "message", id: "source-newest" },
          },
        }),
        expect.any(AbortSignal),
      ),
    )
  },
}
export const PatientMessageMobileHistory: Story = {
  args: messageGroupArgs,
  render: PatientMessagePersonalHistory.render,
  play: PatientMessagePersonalHistory.play,
  globals: { viewport: { value: "mobile320Short" } },
}
export const PatientMessageDarkNewestTime: Story = {
  args: messageGroupArgs,
  play: async ({ canvasElement }) => {
    await expect(document.documentElement).toHaveClass("dark")
    const canvas = within(canvasElement)
    await expect(await canvas.findByText("2 new messages")).toBeVisible()
    await expect(canvas.getByText("9:09 AM")).toBeVisible()
    await expect(canvas.queryByText("9:05 AM")).not.toBeInTheDocument()
    await expect(canvas.getByRole("button", { name: "Notifications, 1 unread notification" })).toBeVisible()
  },
  globals: { theme: "dark", viewport: { value: "mobile320Short" } },
}

function reviewDecisionStory(caseName: string, outcomeLabel: string): Story {
  const example = cases.find((item) => item.name === caseName)
  if (!example) throw new Error(`Missing approved notification contract case: ${caseName}`)
  const response = notificationsResponseSchema.parse(example.response)
  if (response.mode !== "page") throw new Error(`Expected page contract case: ${caseName}`)
  const item = response.items[0]!
  if (item.destination.kind !== "review") throw new Error(`Expected review destination: ${caseName}`)
  const current = {
    ...response,
    items: [
      {
        ...item,
        display: {
          ...item.display,
          eventLabel: caseName.startsWith("clinic") ? "Review response decision" : "Review appeal decision",
          ...("outcome" in item.members[0]! ? { outcome: item.members[0]!.outcome } : {}),
        },
      },
    ],
  }
  const markRead = fn(async () => ({
    ok: true as const,
    value: {
      contractVersion: "clinic-notifications-v1" as const,
      serverTime: current.serverTime,
      acknowledged: true as const,
    },
  }))
  return {
    args: {
      open: true,
      initialState: { status: "ready", response: current },
      commands: {
        load: fn(async () => ({ ok: true as const, value: current })),
        markRead,
      },
      onDestinationOpen: fn(async () => "displayed" as const),
    },
    play: async ({ args, canvasElement }) => {
      const canvas = within(canvasElement)
      await expect(await canvas.findByText(outcomeLabel)).toBeVisible()
      await expect(
        canvas.queryByText(/internal moderation reason|unapproved response body/i),
      ).not.toBeInTheDocument()
      await userEvent.click(
        canvas.getByRole("button", { name: `Open ${current.items[0]!.display.eventLabel}` }),
      )
      await waitFor(() =>
        expect(args.onDestinationOpen).toHaveBeenCalledWith(
          expect.objectContaining({ destination: { kind: "review", reviewId: "record-001" } }),
          expect.any(AbortSignal),
        ),
      )
      await waitFor(() =>
        expect(markRead).toHaveBeenCalledWith({ notificationIds: [item.members[0]!.notificationId] }),
      )
    },
  }
}

export const ReviewResponseDecisionApproved: Story = reviewDecisionStory(
  "clinic_response_decided_approved",
  "Response approved",
)
export const ReviewResponseDecisionRejected: Story = reviewDecisionStory(
  "clinic_response_decided_rejected",
  "Decision rejected",
)
export const ReviewResponseDecisionBlocked: Story = reviewDecisionStory(
  "clinic_response_decided_blocked",
  "Response blocked",
)
export const ReviewAppealDecisionUpheld: Story = reviewDecisionStory(
  "review_appeal_decided_upheld",
  "Appeal upheld",
)
export const ReviewAppealDecisionRejected: Story = reviewDecisionStory(
  "review_appeal_decided_rejected",
  "Decision rejected",
)
export const PaginatedHistory: Story = {
  args: messageGroupArgs,
  render: function PaginatedHistoryCenter(args) {
    const [source] = useState(() => ({
      load: fn(async (query: import("./model/notifications").NotificationReadQuery) => {
        if (query.mode === "summary")
          return {
            ok: true as const,
            value: {
              contractVersion: "clinic-notifications-v1" as const,
              mode: "summary" as const,
              serverTime: fixture.serverTime,
              unreadCount: 1,
              nextUnreadCountChangeAt: "2027-01-12T09:09:00.000Z",
            },
          }
        if (!query.cursor)
          return {
            ok: true as const,
            value: { ...fixture, view: query.view, items: [group], nextCursor: "page-2" },
          }
        expect(query).toEqual({ mode: "page", view: "all", cursor: "page-2" })
        return {
          ok: true as const,
          value: {
            contractVersion: "clinic-notifications-v1" as const,
            mode: "page" as const,
            serverTime: fixture.serverTime,
            view: "all" as const,
            items: [group, fixture.items[1]!],
            nextCursor: null,
          },
        }
      }),
      markRead: fn(messageGroupCommands.markRead),
    }))
    return (
      <div className="flex min-h-screen justify-end p-4">
        <NotificationCenter {...args} commands={source} />
      </div>
    )
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole("tab", { name: "All" }))
    await expect(await canvas.findByRole("button", { name: "Load more" })).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Load more" }))
    await expect(await canvas.findByText("New patient message")).toBeVisible()
    await expect(canvas.getAllByText("2 new messages")).toHaveLength(1)
    await expect(canvas.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument()
    await expect(canvas.getByRole("button", { name: "Notifications, 1 unread notification" })).toBeVisible()
  },
}

export const PaginationFailureRecovery: Story = {
  args: messageGroupArgs,
  render: function PaginatedFailureCenter(args) {
    const [source] = useState(() => {
      let continuationAttempts = 0
      return {
        async load(query) {
          if (query.mode === "summary") return messageGroupCommands.load(query)
          if (!query.cursor)
            return {
              ok: true as const,
              value: { ...fixture, view: query.view, items: [group], nextCursor: "page-2" },
            }
          continuationAttempts += 1
          if (continuationAttempts === 1) return { ok: false as const, error: "SERVICE_UNAVAILABLE" as const }
          return {
            ok: true as const,
            value: {
              contractVersion: "clinic-notifications-v1" as const,
              mode: "page" as const,
              serverTime: fixture.serverTime,
              view: query.view,
              items: [fixture.items[1]!],
              nextCursor: null,
            },
          }
        },
        markRead: messageGroupCommands.markRead,
      } satisfies NotificationCommands
    })
    return (
      <div className="flex min-h-screen justify-end p-4">
        <NotificationCenter {...args} commands={source} />
      </div>
    )
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Load more" }))
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Older notifications couldn't be loaded.",
    )
    await expect(canvas.getByText("2 new messages")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Try loading again" }))
    await expect(await canvas.findByText("New patient message")).toBeVisible()
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument()
  },
}

export const InvalidCursorReloadsSelectedView: Story = {
  args: messageGroupArgs,
  render: function InvalidCursorCenter(args) {
    const [source] = useState(() => {
      let firstPageLoads = 0
      return {
        async load(query) {
          if (query.mode === "summary") return messageGroupCommands.load(query)
          if (!query.cursor) {
            firstPageLoads += 1
            return {
              ok: true as const,
              value: {
                ...fixture,
                view: query.view,
                items: [
                  firstPageLoads === 1
                    ? group
                    : { ...group, display: { ...group.display, displayName: "Updated Patient" } },
                ],
                nextCursor: firstPageLoads === 1 ? "invalid-page" : null,
              },
            }
          }
          return { ok: false as const, error: "CURSOR_INVALID" as const }
        },
        markRead: messageGroupCommands.markRead,
      } satisfies NotificationCommands
    })
    return <NotificationCenter {...args} commands={source} />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Load more" }))
    await expect(await canvas.findByText("Updated Patient")).toBeVisible()
    await expect(canvas.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument()
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument()
  },
}

export const IncompatiblePaginationReload: Story = {
  args: messageGroupArgs,
  render: function IncompatiblePageCenter(args) {
    const [source] = useState(() => {
      let firstPageLoads = 0
      return {
        async load(query) {
          if (query.mode === "summary") return messageGroupCommands.load(query)
          if (!query.cursor) {
            firstPageLoads += 1
            return {
              ok: true as const,
              value: {
                ...fixture,
                view: query.view,
                items: firstPageLoads === 1 ? [group] : [group, fixture.items[1]!],
                nextCursor: firstPageLoads === 1 ? "page-2" : null,
              },
            }
          }
          return {
            ok: true as const,
            value: {
              contractVersion: "clinic-notifications-v1" as const,
              mode: "page" as const,
              serverTime: fixture.serverTime,
              view: query.view,
              items: [],
              nextCursor: "page-3",
            },
          }
        },
        markRead: messageGroupCommands.markRead,
      } satisfies NotificationCommands
    })
    return (
      <div className="flex min-h-screen justify-end p-4">
        <NotificationCenter {...args} commands={source} />
      </div>
    )
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Load more" }))
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Older notifications couldn't be loaded.",
    )
    await expect(canvas.getByText("2 new messages")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Reload notifications" }))
    await expect(await canvas.findByText("New patient message")).toBeVisible()
    await expect(canvas.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument()
  },
}

export const TransientRefreshKeepsPermittedHistory: Story = {
  args: messageGroupArgs,
  render: function TransientHistory(args) {
    const [source] = useState(() => {
      let reads = 0
      return {
        async load(query) {
          if (query.mode === "summary") return messageGroupCommands.load(query)
          reads += 1
          return reads === 1
            ? { ok: true as const, value: { ...fixture, view: query.view, items: [group] } }
            : { ok: false as const, error: "RATE_LIMITED" as const, retryAfter: "1" }
        },
        markRead: messageGroupCommands.markRead,
      } satisfies NotificationCommands
    })
    return <NotificationCenter {...args} commands={source} />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText("2 new messages")).toBeVisible()
    window.dispatchEvent(new Event("online"))
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Notifications may be outdated")
    await expect(canvas.getByText("2 new messages")).toBeVisible()
    await expect(
      canvas.getByRole("button", {
        name: "Notifications, 1 unread notification, count may be outdated",
      }),
    ).toBeVisible()
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeDisabled()
  },
}

export const FailedClosedRefreshLabelsRetainedCount: Story = {
  args: { ...messageGroupArgs, open: false },
  render: function ClosedSummaryFailure(args) {
    const [source] = useState(() => {
      let summaryReads = 0
      return {
        async load(query) {
          if (query.mode !== "summary") return messageGroupCommands.load(query)
          summaryReads += 1
          return summaryReads === 1
            ? messageGroupCommands.load(query)
            : { ok: false as const, error: "SERVICE_UNAVAILABLE" as const }
        },
        markRead: messageGroupCommands.markRead,
      } satisfies NotificationCommands
    })
    return <NotificationCenter {...args} commands={source} />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      await canvas.findByRole("button", { name: "Notifications, 1 unread notification" }),
    ).toBeVisible()
    window.dispatchEvent(new Event("online"))
    await expect(
      await canvas.findByRole("button", {
        name: "Notifications, 1 unread notification, count may be outdated",
      }),
    ).toBeVisible()
    await expect(canvas.getByText("Outdated")).toBeVisible()
  },
}

export const AccessLossClearsPreviousHistory: Story = {
  args: messageGroupArgs,
  render: function AccessLoss(args) {
    const [source] = useState(() => {
      let reads = 0
      return {
        async load(query) {
          if (query.mode === "summary") return messageGroupCommands.load(query)
          reads += 1
          return reads === 1
            ? { ok: true as const, value: { ...fixture, view: query.view, items: [group] } }
            : { ok: false as const, error: "CLINIC_ACCESS_DENIED" as const }
        },
        markRead: messageGroupCommands.markRead,
      } satisfies NotificationCommands
    })
    return <NotificationCenter {...args} commands={source} />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText("2 new messages")).toBeVisible()
    window.dispatchEvent(new Event("online"))
    await expect(
      await canvas.findByText("Notifications are unavailable for your current clinic access."),
    ).toBeVisible()
    await expect(canvas.queryByText("2 new messages")).not.toBeInTheDocument()
    await expect(canvas.getByRole("button", { name: "Notifications, count unavailable" })).toBeVisible()
  },
}

export const ExpiryRemovesEachGroupMemberAtItsDeadline: Story = {
  args: messageGroupArgs,
  render: function ExpiringGroup(args) {
    const [source] = useState(() => {
      const firstDeadline = Date.now() + 1_800
      const finalDeadline = Date.now() + 3_600
      const expiringGroup = updateNotificationFixtureMembers(group, (member, index) => {
        const expiresAt = index === 0 ? firstDeadline : finalDeadline
        return {
          ...member,
          occurredAt: new Date(expiresAt - 90 * 24 * 60 * 60 * 1_000).toISOString(),
          expiresAt: new Date(expiresAt).toISOString(),
        }
      })
      const current = {
        ...fixture,
        unreadCount: 1,
        nextUnreadCountChangeAt: new Date(finalDeadline).toISOString(),
        items: [expiringGroup],
      }
      return {
        async load(query) {
          const expired = Date.now() >= finalDeadline
          if (query.mode === "summary")
            return {
              ok: true as const,
              value: {
                contractVersion: "clinic-notifications-v1" as const,
                mode: "summary" as const,
                serverTime: new Date().toISOString(),
                unreadCount: expired ? 0 : 1,
                nextUnreadCountChangeAt: expired ? null : new Date(finalDeadline).toISOString(),
              },
            }
          return {
            ok: true as const,
            value: {
              ...current,
              serverTime: new Date().toISOString(),
              view: query.view,
              unreadCount: expired ? 0 : 1,
              nextUnreadCountChangeAt: expired ? null : new Date(finalDeadline).toISOString(),
              items: expired ? [] : current.items,
            },
          }
        },
        markRead: messageGroupCommands.markRead,
      } satisfies NotificationCommands
    })
    return <NotificationCenter {...args} commands={source} />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText("2 new messages")).toBeVisible()
    await waitFor(() => expect(canvas.getByText("1 new message")).toBeVisible(), { timeout: 3_500 })
    await waitFor(
      () =>
        expect(canvas.getByRole("button", { name: "Notifications, 0 unread notifications" })).toBeVisible(),
      { timeout: 4_000 },
    )
    await expect(canvas.getByText("You're all caught up.")).toBeVisible()
  },
}

export const RefreshesLoadedHistoryWhenCountIsUnchanged: Story = {
  args: { ...messageGroupArgs, open: true },
  render: function RefreshLoadedHistory(args) {
    const [source] = useState(() => {
      let firstPages = 0
      return {
        async load(query) {
          if (query.mode === "summary") return messageGroupCommands.load(query)
          if (query.cursor)
            return {
              ok: true as const,
              value: {
                contractVersion: "clinic-notifications-v1" as const,
                mode: "page" as const,
                serverTime: fixture.serverTime,
                view: query.view,
                items: [
                  {
                    ...fixture.items[1]!,
                    display: { eventLabel: firstPages > 1 ? "Updated older inquiry" : "Older inquiry" },
                  },
                ],
                nextCursor: null,
              },
            }
          firstPages += 1
          return {
            ok: true as const,
            value: {
              ...fixture,
              view: query.view,
              unreadCount: 2,
              items: [group],
              nextCursor: "older-page",
            },
          }
        },
        markRead: messageGroupCommands.markRead,
      } satisfies NotificationCommands
    })
    return (
      <div className="flex min-h-screen justify-end p-4">
        <NotificationCenter {...args} commands={source} />
      </div>
    )
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Load more" }))
    await expect(await canvas.findByText("Older inquiry")).toBeVisible()
    window.dispatchEvent(new Event("online"))
    await expect(await canvas.findByText("Updated older inquiry")).toBeVisible()
    await expect(canvas.getByText("2 new messages")).toBeVisible()
    await expect(canvas.getByRole("button", { name: "Notifications, 2 unread notifications" })).toBeVisible()
  },
}

export const FailedContinuationKeepsTheLastCompleteView: Story = {
  args: messageGroupArgs,
  render: function CompleteView(args) {
    const [source] = useState(() => {
      let firstPages = 0
      return {
        async load(query) {
          if (query.mode === "summary") return messageGroupCommands.load(query)
          if (!query.cursor) {
            firstPages += 1
            return {
              ok: true as const,
              value: {
                ...fixture,
                view: query.view,
                unreadCount: 2,
                items: [group],
                nextCursor: "older-page",
              },
            }
          }
          if (firstPages > 1) return { ok: false as const, error: "SERVICE_UNAVAILABLE" as const }
          return {
            ok: true as const,
            value: {
              contractVersion: "clinic-notifications-v1" as const,
              mode: "page" as const,
              serverTime: fixture.serverTime,
              view: query.view,
              items: [{ ...fixture.items[1]!, display: { eventLabel: "Older inquiry" } }],
              nextCursor: null,
            },
          }
        },
        markRead: messageGroupCommands.markRead,
      } satisfies NotificationCommands
    })
    return <NotificationCenter {...args} commands={source} />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Load more" }))
    await expect(await canvas.findByText("Older inquiry")).toBeVisible()
    window.dispatchEvent(new Event("online"))
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Notifications may be outdated")
    await expect(canvas.getByText("Older inquiry")).toBeVisible()
    await expect(canvas.getByText("2 new messages")).toBeVisible()
    await expect(
      canvas.getByRole("button", {
        name: "Notifications, 2 unread notifications, count may be outdated",
      }),
    ).toBeVisible()
  },
}

export const InvalidCursorDuringRefreshRestartsOnce: Story = {
  args: { ...messageGroupArgs, open: true },
  render: function InvalidRefreshCursorCenter(args) {
    const [source] = useState(() => {
      let firstPageLoads = 0
      return {
        async load(query) {
          if (query.mode === "summary") return messageGroupCommands.load(query)
          if (!query.cursor) {
            firstPageLoads += 1
            return {
              ok: true as const,
              value: {
                ...fixture,
                view: query.view,
                items:
                  firstPageLoads < 3
                    ? [group]
                    : [
                        { ...group, display: { ...group.display, displayName: "Updated Patient" } },
                        page.items[0]!,
                      ],
                nextCursor:
                  firstPageLoads === 1 ? "older-page" : firstPageLoads === 2 ? "invalid-refresh" : null,
              },
            }
          }
          if (query.cursor === "invalid-refresh")
            return { ok: false as const, error: "CURSOR_INVALID" as const }
          return {
            ok: true as const,
            value: {
              contractVersion: "clinic-notifications-v1" as const,
              mode: "page" as const,
              serverTime: fixture.serverTime,
              view: query.view,
              items: [page.items[0]!],
              nextCursor: null,
            },
          }
        },
        markRead: messageGroupCommands.markRead,
      } satisfies NotificationCommands
    })
    return <NotificationCenter {...args} commands={source} />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Load more" }))
    await expect(await canvas.findByText("Synthetic event")).toBeVisible()
    window.dispatchEvent(new Event("online"))
    await expect(await canvas.findByText("Updated Patient")).toBeVisible()
    await expect(canvas.getByText("Synthetic event")).toBeVisible()
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument()
  },
}

export const ResumeFromHiddenAndOfflineRefreshesTheOpenView: Story = {
  args: { ...messageGroupArgs, open: true },
  render: function ResumingView(args) {
    const [source] = useState(() => {
      let reads = 0
      return {
        async load(query) {
          if (query.mode === "summary") return messageGroupCommands.load(query)
          reads += 1
          return {
            ok: true as const,
            value: {
              ...fixture,
              view: query.view,
              items: [
                {
                  ...page.items[0]!,
                  display: {
                    eventLabel:
                      reads === 1 ? "Initial inquiry" : reads === 2 ? "Visible inquiry" : "Online inquiry",
                  },
                },
              ],
              nextCursor: null,
            },
          }
        },
        markRead: messageGroupCommands.markRead,
      } satisfies NotificationCommands
    })
    return <NotificationCenter {...args} commands={source} />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText("Initial inquiry")).toBeVisible()
    const visibility = Object.getOwnPropertyDescriptor(document, "visibilityState")
    try {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" })
      document.dispatchEvent(new Event("visibilitychange"))
      await expect(canvas.getByText("Initial inquiry")).toBeVisible()
    } finally {
      if (visibility) Object.defineProperty(document, "visibilityState", visibility)
      else Reflect.deleteProperty(document, "visibilityState")
    }
    document.dispatchEvent(new Event("visibilitychange"))
    await expect(await canvas.findByText("Visible inquiry")).toBeVisible()
    const connectivity = Object.getOwnPropertyDescriptor(navigator, "onLine")
    try {
      Object.defineProperty(navigator, "onLine", { configurable: true, value: false })
      window.dispatchEvent(new Event("online"))
      await expect(canvas.getByText("Visible inquiry")).toBeVisible()
    } finally {
      if (connectivity) Object.defineProperty(navigator, "onLine", connectivity)
      else Reflect.deleteProperty(navigator, "onLine")
    }
    window.dispatchEvent(new Event("online"))
    await expect(await canvas.findByText("Online inquiry")).toBeVisible()
  },
}

export const MultipleTriggersKeepOneFollowUpRefresh: Story = {
  args: { ...messageGroupArgs, open: true },
  render: function CoalescedRefresh(args) {
    const [source] = useState(() => {
      let reads = 0
      let release = () => {}
      return {
        commands: {
          async load(query) {
            if (query.mode === "summary") return messageGroupCommands.load(query)
            reads += 1
            if (reads === 2)
              await new Promise<void>((resolve) => {
                release = resolve
              })
            return {
              ok: true as const,
              value: {
                ...fixture,
                view: query.view,
                items: [
                  {
                    ...page.items[0]!,
                    display: {
                      eventLabel:
                        reads === 1 ? "First inquiry" : reads === 2 ? "Second inquiry" : "Third inquiry",
                    },
                  },
                ],
                nextCursor: null,
              },
            }
          },
          markRead: messageGroupCommands.markRead,
        } satisfies NotificationCommands,
        release: () => release(),
      }
    })
    return (
      <div>
        <button type="button" onClick={source.release}>
          Complete pending read
        </button>
        <NotificationCenter {...args} commands={source.commands} />
      </div>
    )
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText("First inquiry")).toBeVisible()
    window.dispatchEvent(new Event("online"))
    await expect(await canvas.findByText("Updating notifications…")).toBeVisible()
    window.dispatchEvent(new Event("online"))
    await expect(canvas.queryByText("Third inquiry")).not.toBeInTheDocument()
    await userEvent.click(canvas.getByRole("button", { name: "Complete pending read" }))
    await expect(await canvas.findByText("Third inquiry")).toBeVisible()
  },
}

export const SupersededRefreshCannotReplaceTheSelectedView: Story = {
  args: { ...messageGroupArgs, open: true },
  render: function SupersededRefresh(args) {
    const [source] = useState(() => {
      let unreadReads = 0
      return {
        async load(query, signal) {
          if (query.mode === "summary") return messageGroupCommands.load(query)
          if (query.view === "all")
            return {
              ok: true as const,
              value: {
                ...fixture,
                view: "all" as const,
                unreadCount: 2,
                items: [{ ...page.items[0]!, display: { eventLabel: "Selected All inquiry" } }],
                nextCursor: null,
              },
            }
          unreadReads += 1
          if (unreadReads === 1)
            return {
              ok: true as const,
              value: {
                ...fixture,
                view: "unread" as const,
                items: [{ ...page.items[0]!, display: { eventLabel: "Initial inquiry" } }],
                nextCursor: null,
              },
            }
          return new Promise<Awaited<ReturnType<NotificationCommands["load"]>>>((resolve) => {
            signal?.addEventListener(
              "abort",
              () =>
                resolve({
                  ok: true,
                  value: {
                    ...fixture,
                    view: "unread",
                    unreadCount: 99,
                    items: [{ ...page.items[0]!, display: { eventLabel: "Obsolete inquiry" } }],
                    nextCursor: null,
                  },
                }),
              { once: true },
            )
          })
        },
        markRead: messageGroupCommands.markRead,
      } satisfies NotificationCommands
    })
    return <NotificationCenter {...args} commands={source} />
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText("Initial inquiry")).toBeVisible()
    window.dispatchEvent(new Event("online"))
    await expect(await canvas.findByText("Updating notifications…")).toBeVisible()
    await userEvent.click(canvas.getByRole("tab", { name: "All" }))
    await expect(await canvas.findByText("Selected All inquiry")).toBeVisible()
    await expect(canvas.queryByText("Obsolete inquiry")).not.toBeInTheDocument()
    await expect(canvas.getByRole("button", { name: "Notifications, 2 unread notifications" })).toBeVisible()
  },
}

export const ObsoletePaginationIgnored: Story = {
  args: messageGroupArgs,
  render: function ObsoletePageCenter(args) {
    const [source] = useState(() => ({
      load: fn(async (query: import("./model/notifications").NotificationReadQuery, signal?: AbortSignal) => {
        if (query.mode === "summary") return messageGroupCommands.load(query)
        if (!query.cursor)
          return {
            ok: true as const,
            value: {
              ...fixture,
              view: query.view,
              items: [group],
              nextCursor: query.view === "unread" ? "unread-page-2" : null,
            },
          }
        return new Promise<Awaited<ReturnType<NotificationCommands["load"]>>>((resolve) => {
          signal?.addEventListener(
            "abort",
            () =>
              resolve({
                ok: true,
                value: {
                  contractVersion: "clinic-notifications-v1",
                  mode: "page",
                  serverTime: fixture.serverTime,
                  view: "unread",
                  items: [fixture.items[1]!],
                  nextCursor: null,
                },
              }),
            { once: true },
          )
        })
      }),
      markRead: messageGroupCommands.markRead,
    }))
    return (
      <div className="flex min-h-screen justify-end p-4">
        <NotificationCenter {...args} commands={source} />
      </div>
    )
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("button", { name: "Load more" }))
    await expect(canvas.getByRole("button", { name: "Loading older notifications…" })).toBeVisible()
    await userEvent.click(canvas.getByRole("tab", { name: "All" }))
    await expect(await canvas.findByText("2 new messages")).toBeVisible()
    await expect(canvas.queryByText("New patient message")).not.toBeInTheDocument()
    await expect(canvas.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument()
  },
}

export const PersonalClinicAttribution: Story = {
  args: { open: true },
  render: function PersonalClinics(args) {
    const [open, setOpen] = useState(true)
    const [source] = useState<NotificationCommands>(() => ({
      ...commands,
      async load(query) {
        if (page.mode !== "page") throw new Error("Expected page")
        return {
          ok: true,
          value:
            query.mode === "summary"
              ? {
                  contractVersion: "clinic-notifications-v1",
                  mode: "summary",
                  serverTime: page.serverTime,
                  unreadCount: 2,
                  nextUnreadCountChangeAt:
                    "nextUnreadCountChangeAt" in page ? page.nextUnreadCountChangeAt : null,
                }
              : {
                  ...page,
                  view: query.view,
                  unreadCount: 2,
                  items: [
                    {
                      ...page.items[0]!,
                      clinic: { id: "clinic-one", name: "Current Clinic One" },
                      presentationId: "personal-one",
                    },
                    {
                      ...updateNotificationFixtureMembers(page.items[0]!, (member) => ({
                        ...member,
                        notificationId: `second-${member.notificationId}`,
                      })),
                      clinic: { id: "clinic-two", name: "Current Clinic Two" },
                      presentationId: "personal-two",
                    },
                  ],
                },
        }
      },
    }))
    return (
      <div className="flex min-h-screen justify-end p-4">
        <NotificationCenter
          {...args}
          commands={source}
          initialState={{ status: "loading" }}
          open={open}
          onOpenChange={setOpen}
        />
      </div>
    )
  },
  play: async ({ canvasElement }) => {
    const dialog = within(await within(canvasElement).findByRole("dialog", { name: "Notifications" }))
    await expect(await dialog.findByText("Current Clinic One")).toBeVisible()
    await expect(await dialog.findByText("Current Clinic Two")).toBeVisible()
    await expect(dialog.getByRole("button", { name: "Mark 2 shown as read" })).toBeEnabled()
  },
}
export const PersonalClinicAttributionMobile: Story = {
  ...PersonalClinicAttribution,
  globals: { viewport: { value: "mobile390Tall" } },
}
export const PersonalClinicAttributionDark: Story = {
  render: PersonalClinicAttribution.render,
  args: PersonalClinicAttribution.args,
  play: async ({ canvasElement }) => {
    await expect(document.documentElement).toHaveClass("dark")
    const dialog = within(await within(canvasElement).findByRole("dialog", { name: "Notifications" }))
    await expect(await dialog.findByText("Current Clinic One")).toBeVisible()
    await expect(await dialog.findByText("Current Clinic Two")).toBeVisible()
    await expect(dialog.getByRole("button", { name: "Mark 2 shown as read" })).toBeEnabled()
  },
  globals: { viewport: { value: "mobile390Tall" }, theme: "dark" },
}
