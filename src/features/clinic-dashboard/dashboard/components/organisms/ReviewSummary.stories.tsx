import type { Meta, StoryObj } from "@storybook/nextjs-vite"
import { expect, fn, userEvent, within } from "storybook/test"
import { dashboardViewModel } from "../../testing/dashboard.fixtures"
import { ReviewSummary } from "./ReviewSummary"

const meta = {
  component: ReviewSummary,
  tags: ["domain:dashboard", "layer:organism", "status:prototype"],
  title: "Clinic Dashboard/Dashboard/Organisms/Review Summary",
} satisfies Meta<typeof ReviewSummary>

export default meta
type Story = StoryObj<typeof meta>

const defaultArgs = {
  onOpen: fn(),
  rating: dashboardViewModel.rating,
  reviewActivity: dashboardViewModel.reporting.reviewActivity,
} satisfies Story["args"]

const verifyReviewEntry: NonNullable<Story["play"]> = async ({ args, canvasElement }) => {
  const canvas = within(canvasElement)

  await expect(canvas.getByRole("heading", { level: 2, name: "Reviews" })).toBeVisible()
  await expect(canvas.getByText("(1,248 total reviews)")).toBeVisible()
  await expect(canvas.getByText("1 response pending")).toBeVisible()
  const viewReviews = canvas.getByRole("button", { name: "View reviews" })
  await expect(viewReviews).toBeVisible()
  await userEvent.click(viewReviews)
  await expect(args.onOpen).toHaveBeenCalledOnce()
}

export const ManagementEntry: Story = {
  args: defaultArgs,
  play: verifyReviewEntry,
}

export const DarkTheme: Story = {
  args: defaultArgs,
  play: async (context) => {
    await expect(document.documentElement).toHaveClass("dark")
    await verifyReviewEntry(context)
  },
  globals: { theme: "dark" },
}
