import type { Meta, StoryObj } from "@storybook/nextjs-vite"
import { expect, userEvent, waitFor, within } from "storybook/test"
import { ClinicDashboardWorkspaceHarness } from "./public"
import { clinicProfileSourceFixture } from "@/features/clinic-dashboard/clinic-profile/testing/public"
import { dashboardFixture } from "@/features/clinic-dashboard/dashboard/testing/public"

const productionArgs = {
  prototypeMode: "presentation",
} as const

const meta = {
  args: productionArgs,
  component: ClinicDashboardWorkspaceHarness,
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true } },
  tags: ["domain:workspace", "layer:page", "status:prototype"],
  title: "Clinic Dashboard/Workspace/Pages/Workspace Fixture Journeys",
} satisfies Meta<typeof ClinicDashboardWorkspaceHarness>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const RestoredDashboardTasksAndReviews: Story = {
  args: {
    profileSourceSnapshot: {
      ...clinicProfileSourceFixture,
      published: {
        ...clinicProfileSourceFixture.published,
        address: {
          ...clinicProfileSourceFixture.published.address,
          city: undefined,
          street: "",
          houseNumber: "",
          zipCode: "",
        },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await expect(canvas.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible()
    await expect(
      within(canvas.getByRole("banner")).getByRole("group", { name: "Reporting period" }),
    ).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "View details for Complete address" }))
    const task = await page.findByRole("dialog", { name: "Complete address" })
    await expect(within(task).getByText("What is missing")).toBeVisible()
    await userEvent.click(within(task).getByRole("button", { name: "Edit address" }))
    await expect(canvas.getByRole("heading", { level: 1, name: "Clinic profile" })).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Dashboard" }))
    await userEvent.click(canvas.getByRole("button", { name: "View reviews" }))
    await expect(canvas.getByRole("heading", { level: 1, name: "Reviews" })).toBeVisible()
  },
}

export const VisualReferenceLocationSwitching: Story = {
  args: { prototypeMode: "visual-reference", reportingDemo: dashboardFixture },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const header = within(canvas.getByRole("banner"))
    await expect(header.getByRole("button", { name: /Switch clinic location/ })).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Clinic profile" }))
    await expect(canvas.getByRole("heading", { level: 1, name: "Clinic profile" })).toBeVisible()
    const locationSelector = await page.findByRole("button", { name: /Switch clinic location/ })

    await userEvent.click(locationSelector)
    await userEvent.click(
      await page.findByRole("menuitem", { name: /Berlin Health Clinic — Charlottenburg/ }),
    )

    await waitFor(() =>
      expect(locationSelector).toHaveAccessibleName(
        /Current location: Demo data · Berlin Health Clinic — Charlottenburg/,
      ),
    )
    await expect(canvas.getByText("Location changed to Berlin Health Clinic — Charlottenburg.")).toBeVisible()

    await userEvent.click(canvas.getByRole("button", { name: "Inquiries" }))
    await expect(canvas.getByRole("heading", { level: 1, name: "Inquiries" })).toBeInTheDocument()
    await userEvent.click(canvas.getByRole("button", { name: "Reviews" }))
    await expect(canvas.getByText("Maya K.")).toBeInTheDocument()
    await userEvent.click(canvas.getByRole("button", { name: "Clinic profile" }))
    await expect(canvas.getByText("Medicana International Istanbul")).toBeInTheDocument()
    await expect(
      canvas.getByRole("button", { name: "Open account menu for Sarah Schmidt" }),
    ).toBeInTheDocument()
  },
}

export const PresentationLocationSwitching: Story = {
  args: { prototypeMode: "presentation", reportingDemo: dashboardFixture },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const header = within(canvas.getByRole("banner"))
    await expect(header.getByRole("button", { name: /Switch clinic location/ })).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Clinic profile" }))
    await expect(canvas.getByRole("heading", { level: 1, name: "Clinic profile" })).toBeVisible()
    const locationSelector = await page.findByRole("button", { name: /Switch clinic location/ })

    await userEvent.click(locationSelector)
    await userEvent.click(
      await page.findByRole("menuitem", { name: /Berlin Health Clinic — Charlottenburg/ }),
    )
    await waitFor(() =>
      expect(locationSelector).toHaveAccessibleName(
        /Current location: Demo data · Berlin Health Clinic — Charlottenburg/,
      ),
    )
  },
}

export const LocationSwitchingAt320: Story = {
  args: { prototypeMode: "visual-reference", reportingDemo: dashboardFixture },
  globals: { viewport: { value: "mobile320Short" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByRole("button", { name: "Open navigation" }))
    const navigation = await canvas.findByRole("dialog", { name: "Clinic navigation" })
    await userEvent.click(within(navigation).getByRole("button", { name: "Clinic profile" }))
    await expect(canvas.getByRole("heading", { level: 1, name: "Clinic profile" })).toBeVisible()
    const locationSelector = await page.findByRole("button", { name: /Switch clinic location/ })

    await userEvent.click(locationSelector)
    await userEvent.click(
      await page.findByRole("menuitem", { name: /Berlin Health Clinic — Charlottenburg/ }),
    )
    await waitFor(() =>
      expect(locationSelector).toHaveAccessibleName(
        /Current location: Demo data · Berlin Health Clinic — Charlottenburg/,
      ),
    )
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth)
  },
}

export const Mobile: Story = {
  args: { prototypeMode: "visual-reference" },
  globals: { viewport: { value: "mobile390Tall" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument()
    await expect(canvas.queryByRole("button", { name: /Switch clinic location/ })).not.toBeInTheDocument()
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth)
    await userEvent.click(canvas.getByRole("button", { name: "Open navigation" }))
    await userEvent.click(
      within(canvas.getByRole("dialog", { name: "Clinic navigation" })).getByRole("button", {
        name: "Inquiries",
      }),
    )
    await expect(await canvas.findByRole("heading", { level: 1, name: "Inquiries" })).toBeInTheDocument()
  },
}

export const VisualReferenceSubscriptions: Story = {
  args: { prototypeMode: "visual-reference" },
  render: () => <ClinicDashboardWorkspaceHarness prototypeMode="visual-reference" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const subscriptions = canvas.getByRole("button", { name: "Subscriptions" })

    await userEvent.click(subscriptions)

    await expect(subscriptions).toHaveAttribute("aria-current", "page")
    await expect(canvas.getByRole("heading", { level: 1, name: "Subscriptions" })).toBeInTheDocument()
    await expect(
      canvas.getByText(
        "This area is a visual placeholder only. Subscription details and actions are not available in this demo.",
      ),
    ).toBeInTheDocument()
  },
}

export const PresentationSubscriptionsPlaceholder: Story = {
  args: { prototypeMode: "presentation" },
  render: () => (
    <ClinicDashboardWorkspaceHarness prototypeMode="presentation" start={{ section: "subscriptions" }} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByRole("button", { name: "Subscriptions" })).toHaveAttribute(
      "aria-current",
      "page",
    )
    await expect(canvas.getByRole("heading", { level: 1, name: "Subscriptions" })).toBeInTheDocument()
    const region = canvas.getByRole("region", { name: "Subscriptions" })
    await expect(within(region).queryByRole("button")).not.toBeInTheDocument()
    await expect(within(region).queryByRole("link")).not.toBeInTheDocument()
  },
}

export const SubscriptionsAt320: Story = {
  args: { prototypeMode: "visual-reference" },
  globals: { viewport: { value: "mobile320Short" } },
  render: () => (
    <ClinicDashboardWorkspaceHarness prototypeMode="visual-reference" start={{ section: "subscriptions" }} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const region = canvas.getByRole("region", { name: "Subscriptions" })

    await expect(within(region).getByRole("heading", { level: 1, name: "Subscriptions" })).toBeInTheDocument()
    await expect(within(region).queryByRole("button")).not.toBeInTheDocument()
    await expect(within(region).queryByRole("link")).not.toBeInTheDocument()
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth)
  },
}

export const SubscriptionsDark: Story = {
  args: { prototypeMode: "visual-reference" },
  globals: { theme: "dark" },
  render: () => (
    <ClinicDashboardWorkspaceHarness prototypeMode="visual-reference" start={{ section: "subscriptions" }} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvasElement.ownerDocument.documentElement).toHaveClass("dark")

    await expect(canvas.getByRole("heading", { level: 1, name: "Subscriptions" })).toBeVisible()
  },
}

export const VisualReferenceCertificatesAndAccreditations: Story = {
  args: { prototypeMode: "visual-reference" },
  render: () => <ClinicDashboardWorkspaceHarness prototypeMode="visual-reference" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const destination = canvas.getByRole("button", { name: "Credentials" })

    await userEvent.click(destination)

    await expect(destination).toHaveAttribute("aria-current", "page")
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Certificates and accreditations" }),
    ).toBeInTheDocument()
    await expect(
      canvas.getByText(
        "This area is a visual placeholder only. Certificate and accreditation details and actions are not available in this demo.",
      ),
    ).toBeInTheDocument()
  },
}

export const PresentationCredentialsPlaceholder: Story = {
  args: { prototypeMode: "presentation" },
  render: () => (
    <ClinicDashboardWorkspaceHarness
      prototypeMode="presentation"
      start={{ section: "certificates-accreditations" }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByRole("button", { name: "Credentials" })).toHaveAttribute("aria-current", "page")
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Certificates and accreditations" }),
    ).toBeInTheDocument()
    const region = canvas.getByRole("region", { name: "Certificates and accreditations" })
    await expect(within(region).queryByRole("button")).not.toBeInTheDocument()
    await expect(within(region).queryByRole("link")).not.toBeInTheDocument()
  },
}

export const CertificatesAndAccreditationsAt320: Story = {
  args: { prototypeMode: "visual-reference" },
  globals: { viewport: { value: "mobile320Short" } },
  render: () => (
    <ClinicDashboardWorkspaceHarness
      prototypeMode="visual-reference"
      start={{ section: "certificates-accreditations" }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(
      canvas.getByRole("heading", { level: 1, name: "Certificates and accreditations" }),
    ).toBeInTheDocument()
    await userEvent.click(canvas.getByRole("button", { name: "Open navigation" }))

    const navigation = within(canvas.getByRole("dialog", { name: "Clinic navigation" }))
    const destination = navigation.getByRole("button", { name: "Credentials" })
    const label = within(destination).getByText("Credentials")

    await expect(destination).toHaveAttribute("aria-current", "page")
    await expect(destination.scrollWidth).toBeLessThanOrEqual(destination.clientWidth)
    await expect(destination.scrollHeight).toBeLessThanOrEqual(destination.clientHeight)
    await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth)
    await expect(label).toBeVisible()
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth)
  },
}

export const CertificatesAndAccreditationsDark: Story = {
  args: { prototypeMode: "visual-reference" },
  globals: { theme: "dark" },
  render: () => (
    <ClinicDashboardWorkspaceHarness
      prototypeMode="visual-reference"
      start={{ section: "certificates-accreditations" }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvasElement.ownerDocument.documentElement).toHaveClass("dark")

    await expect(
      canvas.getByRole("heading", { level: 1, name: "Certificates and accreditations" }),
    ).toBeVisible()
  },
}

export const PotsdamWorkspaceContent: Story = {
  args: { prototypeMode: "visual-reference", reportingDemo: dashboardFixture },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByRole("button", { name: "Clinic profile" }))
    const locationSelector = canvas.getByRole("button", { name: /Switch clinic location/ })

    await userEvent.click(locationSelector)
    await userEvent.click(await page.findByRole("menuitem", { name: /Berlin Health Clinic — Potsdam/ }))

    await userEvent.click(canvas.getByRole("button", { name: "Inquiries" }))
    await expect(canvas.getByRole("heading", { level: 1, name: "Inquiries" })).toBeInTheDocument()
    await userEvent.click(canvas.getByRole("button", { name: "Reviews" }))
    await expect(canvas.getByText("Maya K.")).toBeInTheDocument()
    await userEvent.click(canvas.getByRole("button", { name: "Clinic profile" }))
    await expect(canvas.getByText("Medicana International Istanbul")).toBeInTheDocument()
  },
}

export const AuthorizedNotificationsShowPermittedNames: Story = {
  args: { prototypeMode: "visual-reference" },
  render: () => (
    <ClinicDashboardWorkspaceHarness notificationState={{ isOpen: true }} prototypeMode="visual-reference" />
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    const notificationList = await page.findByRole("list", { name: "Notifications" })

    await expect(within(notificationList).getByText("Ada Patient")).toBeInTheDocument()
    await expect(within(notificationList).getByText("Jamie Carter")).toBeInTheDocument()
  },
}

export const GallerySaveReturnsWithToast: Story = {
  args: { prototypeMode: "visual-reference" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(canvas.getByRole("button", { name: "Clinic profile" }))
    const manageGallery = canvas.getByRole("button", { name: "Manage gallery" })
    await expect(manageGallery).toBeVisible()
    await userEvent.click(manageGallery)

    const editor = await page.findByRole("region", { name: "Manage gallery" })
    const imageOrder = within(editor).getByRole("list", { name: "Gallery image order" })
    await expect(within(imageOrder).getAllByRole("listitem")).toHaveLength(4)
    await userEvent.type(
      within(editor).getByRole("textbox", { name: "Caption (optional)" }),
      "A welcoming reception for patients.",
    )
    await userEvent.click(within(editor).getByRole("button", { name: "Save and return" }))

    await expect(canvas.getByRole("heading", { name: "Clinic profile" })).toBeVisible()
    await waitFor(() =>
      expect(page.getAllByText("Gallery saved.").some((element) => element.getClientRects().length > 0)).toBe(
        true,
      ),
    )
  },
}

export const GalleryLocationSwitchUsesLeaveGuard: Story = {
  args: { prototypeMode: "visual-reference", reportingDemo: dashboardFixture },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(canvas.getByRole("button", { name: "Clinic profile" }))
    const locationSelector = canvas.getByRole("button", { name: /Switch clinic location/ })
    await userEvent.click(canvas.getByRole("button", { name: "Manage gallery" }))
    const editor = await page.findByRole("region", { name: "Manage gallery" })
    await userEvent.type(
      within(editor).getByRole("textbox", { name: "Caption (optional)" }),
      "Unsaved location-specific caption",
    )
    await waitFor(() => expect(within(editor).getByRole("button", { name: "Save and return" })).toBeEnabled())

    await userEvent.click(locationSelector)
    await userEvent.click(
      await page.findByRole("menuitem", { name: /Berlin Health Clinic — Charlottenburg/ }),
    )

    const leaveDialog = await page.findByRole("alertdialog", { name: "Save changes before leaving?" })
    await waitFor(() => expect(leaveDialog).toBeVisible())
    await expect(within(leaveDialog).getByText(/Continue only after saving or discarding them/)).toBeVisible()
    await expect(locationSelector).toHaveAccessibleName(
      /Current location: Demo data · Berlin Health Clinic — Mitte/,
    )

    await userEvent.click(within(leaveDialog).getByRole("button", { name: "Discard changes" }))
    await waitFor(() =>
      expect(locationSelector).toHaveAccessibleName(
        /Current location: Demo data · Berlin Health Clinic — Charlottenburg/,
      ),
    )
  },
}

export const FourImageGalleryDark: Story = {
  args: { prototypeMode: "visual-reference" },
  globals: { theme: "dark" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)

    await userEvent.click(canvas.getByRole("button", { name: "Clinic profile" }))
    await userEvent.click(canvas.getByRole("button", { name: "Manage gallery" }))

    const editor = await page.findByRole("region", { name: "Manage gallery" })
    await expect(canvasElement.ownerDocument.documentElement).toHaveClass("dark")
    const imageOrder = within(editor).getByRole("list", { name: "Gallery image order" })
    await expect(within(imageOrder).getAllByRole("listitem")).toHaveLength(4)
    await expect(within(editor).getAllByText("Main image")[0]).toBeVisible()
    await expect(within(editor).getByRole("button", { name: "More image actions" })).toBeVisible()
    await expect(within(editor).getByRole("button", { name: "Save and return" })).toBeDisabled()
  },
}
