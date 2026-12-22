import type { Meta, StoryObj } from "@storybook/nextjs-vite"
import { act } from "@testing-library/react"
import { expect, fn, mocked, within } from "storybook/test"
import { ClinicDashboardWorkspaceHarness } from "@/features/clinic-dashboard/workspace/testing/public"
import { dashboardFixture } from "@/features/clinic-dashboard/dashboard/testing/public"
import { createReviewSourceCommandsFixture } from "@/features/clinic-dashboard/reviews/testing/public"

const meta = {
  component: ClinicDashboardWorkspaceHarness,
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true } },
  tags: ["domain:workspace", "layer:page", "status:prototype"],
  title: "Clinic Dashboard/Journeys/Pages/Silent Workload Refresh",
} satisfies Meta<typeof ClinicDashboardWorkspaceHarness>
export default meta
type Story = StoryObj<typeof meta>

const inquiryResponse = { ok: true as const, value: { count: 5 } }
const reviewResponse = { reviewsToAnswerCount: 4, pendingModerationCount: 2 }

function holdResponse<T>(response: T) {
  let release!: () => void
  const promise = new Promise<T>((resolve) => {
    release = () => resolve(response)
  })
  return { promise, release }
}

async function verifyHeldRefresh(
  { args, canvasElement }: Parameters<NonNullable<Story["play"]>>[0],
  repeat = true,
) {
  const canvas = within(canvasElement)
  const inquiry = canvas.getByRole("button", { name: "Open inquiries" })
  const review = canvas.getByRole("button", { name: "Reviews to answer" })
  expect(await within(inquiry).findByText("5")).toBeVisible()
  expect(await within(review).findByText("4")).toBeVisible()
  await document.fonts.ready
  const measure = () => {
    const funnel = canvasElement.querySelector<HTMLElement>("[data-dashboard-funnel]")!
    return [
      inquiry.parentElement!,
      review.parentElement!,
      within(inquiry).getByText("5"),
      within(review).getByText("4"),
      within(inquiry).getByText("View open inquiries"),
      within(review).getByText("View published reviews"),
      funnel,
    ].map((element) => {
      const rect = element.getBoundingClientRect()
      return {
        top: rect.top + window.scrollY,
        left: rect.left + window.scrollX,
        width: rect.width,
        height: rect.height,
      }
    })
  }
  const loadInquiry = mocked(args.inquiryInventoryCommands!.loadOpenInventory)
  const loadReview = mocked(args.reviewCommands!.loadWorkload)

  async function startHeldRefresh(read: number) {
    const inquiryRead = holdResponse(inquiryResponse)
    const reviewRead = holdResponse(reviewResponse)
    loadInquiry.mockReturnValueOnce(inquiryRead.promise)
    loadReview.mockReturnValueOnce(reviewRead.promise)
    await act(async () => {
      window.dispatchEvent(new Event("focus"))
    })
    expect(loadInquiry.mock.results[read - 1]?.value).toBe(inquiryRead.promise)
    expect(loadReview.mock.results[read - 1]?.value).toBe(reviewRead.promise)
    return async () => {
      await act(async () => {
        inquiryRead.release()
        reviewRead.release()
        await Promise.all([inquiryRead.promise, reviewRead.promise])
      })
    }
  }

  expect(loadInquiry).toHaveBeenCalledTimes(1)
  expect(loadReview).toHaveBeenCalledTimes(1)
  const before = measure()
  const finishRefresh = await startHeldRefresh(2)
  expect(within(inquiry).getByText("5")).toBeVisible()
  expect(within(inquiry).getByText("Current total")).toBeVisible()
  expect(within(review).getByText("4")).toBeVisible()
  expect(within(review).getByText("Public reviews without a submitted response")).toBeVisible()
  expect(within(review).getByText("2 responses pending moderation")).toBeVisible()
  expect(canvas.queryByRole("status", { name: "Loading Open inquiries" })).not.toBeInTheDocument()
  expect(canvas.queryByRole("status", { name: "Loading Reviews to answer" })).not.toBeInTheDocument()
  expect(measure()).toEqual(before)
  await finishRefresh()
  const after = measure()

  const finishNextRefresh = await startHeldRefresh(3)
  expect(after).toEqual(before)
  if (repeat) expect(measure()).toEqual(before)
  await finishNextRefresh()
}

export const NormalHeldRefresh: Story = {
  args: {
    prototypeMode: "presentation",
    overviewRefreshClock: { schedule: () => () => undefined },
    inquiryInventoryCommands: { loadOpenInventory: fn(async () => inquiryResponse) },
    reviewCommands: {
      ...createReviewSourceCommandsFixture(),
      loadWorkload: fn(async () => reviewResponse),
    },
  },
  globals: { viewport: { value: "desktop1440" } },
  play: verifyHeldRefresh,
}
export const DemoHeldRefresh: Story = {
  ...NormalHeldRefresh,
  args: { ...NormalHeldRefresh.args, reportingDemo: dashboardFixture },
}
export const NormalHeldRefreshMobile: Story = {
  ...NormalHeldRefresh,
  globals: { viewport: { value: "mobile390Tall" } },
}
export const DemoHeldRefreshMobile: Story = {
  ...DemoHeldRefresh,
  globals: { viewport: { value: "mobile390Tall" } },
}
export const NormalHeldRefreshDark: Story = {
  ...NormalHeldRefresh,
  play: async (context) => {
    await expect(document.documentElement).toHaveClass("dark")
    await verifyHeldRefresh(context, false)
  },
  globals: { theme: "dark", viewport: { value: "desktop1440" } },
}
export const DemoHeldRefreshDark: Story = {
  ...DemoHeldRefresh,
  play: async (context) => {
    await expect(document.documentElement).toHaveClass("dark")
    await verifyHeldRefresh(context, false)
  },
  globals: { theme: "dark", viewport: { value: "desktop1440" } },
}
