import type { Meta, StoryObj } from "@storybook/nextjs-vite"
import { useState } from "react"
import { expect, fn, userEvent, within } from "storybook/test"
import { DashboardPeriodControl } from "../molecules/DashboardPeriodControl"
import { createDashboardMetricSelection } from "../../model/dashboard-metric-selection"
import type { DashboardSelectableMetricId } from "../../model/reporting"
import {
  dashboardFixture,
  dashboardProfileProgressConflict,
  dashboardProfileProgressDraft,
  dashboardProfileProgressError,
  dashboardProfileProgressLoading,
  dashboardProfileProgressPublishReady,
  dashboardViewModel,
} from "../../testing/dashboard.fixtures"
import { DashboardScreen } from "./DashboardScreen"

const meta = {
  component: DashboardScreen,
  parameters: { layout: "fullscreen" },
  tags: ["domain:dashboard", "layer:organism", "status:prototype"],
  title: "Clinic Dashboard/Dashboard/Organisms/Dashboard Screen",
} satisfies Meta<typeof DashboardScreen>

export default meta
type Story = StoryObj<typeof meta>

function inDarkTheme(play: NonNullable<Story["play"]>, width?: number): NonNullable<Story["play"]> {
  return async (context) => {
    await expect(document.documentElement).toHaveClass("dark")
    if (width) await expect(window.innerWidth).toBe(width)
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth)
    await play(context)
  }
}

function MetricSelectionHarness(args: Story["args"]) {
  const [period, setPeriod] = useState(args.model.reporting.period)
  const [selectedMetricId, setSelectedMetricId] = useState<DashboardSelectableMetricId>(
    args.model.selectedMetric.id,
  )
  const reporting = dashboardFixture.reporting[period]

  return (
    <div className="space-y-4">
      <DashboardPeriodControl onValueChange={setPeriod} value={period} />
      <DashboardScreen
        {...args}
        actions={{
          ...args.actions,
          onMetricSelect: (metricId) => {
            args.actions.onMetricSelect(metricId)
            setSelectedMetricId(metricId)
          },
        }}
        model={{
          ...args.model,
          reporting,
          selectedMetric: createDashboardMetricSelection(reporting, selectedMetricId),
        }}
      />
    </div>
  )
}

async function expectFullCapabilities(canvasElement: HTMLElement) {
  const canvas = within(canvasElement)

  await expect(canvas.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument()
  await expect(canvas.getByRole("button", { name: "Download profile views" })).toBeInTheDocument()
  await expect(canvas.getByRole("button", { name: "View details for Add clinic images" })).toBeInTheDocument()
  await expect(canvas.getByRole("region", { name: "Dashboard clinic location summary" })).toBeInTheDocument()
}

async function expectPresentationCapabilities(canvasElement: HTMLElement) {
  const canvas = within(canvasElement)

  await expect(canvas.getByRole("button", { name: "View details for Add clinic images" })).toBeInTheDocument()
  await expect(canvas.queryByRole("button", { name: "Download profile views" })).not.toBeInTheDocument()
  await expect(canvas.queryByRole("button", { name: "Open preview" })).not.toBeInTheDocument()
}

function getDashboardLayout(canvasElement: HTMLElement) {
  const grid = canvasElement.querySelector<HTMLElement>("[data-dashboard-content-grid]")
  const profile = canvasElement.querySelector<HTMLElement>("[data-dashboard-profile-progress]")
  const funnel = canvasElement.querySelector<HTMLElement>("[data-dashboard-funnel]")
  const metricPanel = canvasElement.querySelector<HTMLElement>("[data-dashboard-metric-panel]")
  const summary = canvasElement.querySelector<HTMLElement>("[data-dashboard-summary-column]")

  if (!grid || !profile || !funnel || !metricPanel || !summary) {
    throw new Error("Expected the responsive dashboard content grid")
  }

  return { funnel, grid, metricPanel, profile, summary }
}

function getMetricPanelLayout(canvasElement: HTMLElement) {
  const chart = canvasElement.querySelector<SVGElement>("svg[role='group']")
  const summaryItems = Array.from(
    canvasElement.querySelectorAll<HTMLElement>("[data-dashboard-summary-item]"),
  )

  if (!chart || summaryItems.length !== 4) {
    throw new Error("Expected the dashboard metric chart and four summary items")
  }

  return { chart, summaryItems }
}

export const FullCapabilities: Story = {
  args: {
    inquiryInventory: { status: "ready", refreshState: "idle", count: 9 },
    reviewWorkload: {
      status: "ready",
      refreshState: "idle",
      workload: { reviewsToAnswerCount: 4, pendingModerationCount: 2 },
    },
    actions: {
      onMetricSelect: fn(),
      onProfileProgressRetry: fn(),
      onProfileTaskOpen: fn(),
      onProfileViewsDownload: fn(),
      onReviewsOpen: fn(),
    },
    canDownloadProfileViews: true,
    model: dashboardViewModel,
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument()
    await userEvent.click(canvas.getByRole("button", { name: "View details for Add clinic images" }))
    if (dashboardViewModel.profileProgress.status !== "ready") {
      throw new Error("Expected ready dashboard fixture")
    }
    await expect(args.actions.onProfileTaskOpen).toHaveBeenCalledWith(
      dashboardViewModel.profileProgress.tasks[0],
    )
    await userEvent.click(canvas.getByRole("button", { name: "Download profile views" }))
    await expect(args.actions.onProfileViewsDownload).toHaveBeenCalledOnce()
    await userEvent.click(canvas.getByRole("button", { name: "View reviews" }))
    await expect(args.actions.onReviewsOpen).toHaveBeenCalledOnce()
  },
}

export const PresentationCapabilities: Story = {
  args: {
    actions: {
      onMetricSelect: fn(),
      onProfileProgressRetry: fn(),
      onProfileTaskOpen: fn(),
      onProfileViewsDownload: fn(),
      onReviewsOpen: fn(),
    },
    canDownloadProfileViews: false,
    model: dashboardViewModel,
  },
  play: async ({ canvasElement }) => {
    await expectPresentationCapabilities(canvasElement)
  },
}

const exerciseTopKpiScope: NonNullable<Story["play"]> = async ({ args, canvasElement }) => {
  const canvas = within(canvasElement)
  const region = canvas.getByRole("region", { name: "Dashboard metrics" })
  const metrics = within(region)
  await expect(region.children).toHaveLength(3)
  await expect(metrics.getByRole("button", { name: "Open inquiries" })).toBeVisible()
  await expect(metrics.getByRole("button", { name: "Reviews to answer" })).toBeVisible()
  await expect(metrics.getByText("Public profile completion")).toBeVisible()
  await expect(metrics.getByText("67%", { exact: true })).toBeVisible()
  await expect(metrics.queryAllByRole("button")).toHaveLength(2)
  const [completion, first, second] = Array.from(region.children, (card) => card.getBoundingClientRect())
  const bounds = region.getBoundingClientRect()
  await expect(region.firstElementChild).toHaveTextContent("Public profile completion")
  await expect(completion.left).toBeCloseTo(bounds.left, 0)
  await expect(second.right).toBeCloseTo(bounds.right, 0)
  await expect(first.width).toBeCloseTo(second.width, 0)
  if (window.innerWidth >= 640) {
    await expect(first.height).toBeCloseTo(second.height, 0)
    const inquiryTitle = metrics.getByText("Open inquiries", { exact: true }).getBoundingClientRect()
    const reviewTitle = metrics.getByText("Reviews to answer", { exact: true }).getBoundingClientRect()
    await expect(inquiryTitle.top).toBeCloseTo(reviewTitle.top, 0)
    const inquiryValue = within(metrics.getByRole("button", { name: "Open inquiries" }))
      .getByText("9", { exact: true })
      .getBoundingClientRect()
    const reviewValue = within(metrics.getByRole("button", { name: "Reviews to answer" }))
      .getByText("4", { exact: true })
      .getBoundingClientRect()
    await expect(inquiryValue.top).toBeCloseTo(reviewValue.top, 0)
    if (window.innerWidth >= 1280) {
      await expect(completion.height).toBeCloseTo(first.height, 0)
      await expect(
        metrics.getByText("Public profile completion", { exact: true }).getBoundingClientRect().top,
      ).toBeCloseTo(inquiryTitle.top, 0)
      await expect(metrics.getByText("67%", { exact: true }).getBoundingClientRect().top).toBeCloseTo(
        inquiryValue.top,
        0,
      )
    }
  }
  await expect(first.height).toBeGreaterThanOrEqual(96)
  await expect(second.height).toBeGreaterThanOrEqual(96)
  if (window.innerWidth >= 1280) {
    await expect(completion.width).toBeCloseTo(first.width, 0)
    await expect(completion.top).toBeCloseTo(first.top, 0)
    await expect(first.top).toBeCloseTo(second.top, 0)
    await expect(first.left).toBeGreaterThanOrEqual(completion.right)
    await expect(second.left).toBeGreaterThanOrEqual(first.right)
  } else if (window.innerWidth >= 640) {
    await expect(completion.width).toBeCloseTo(bounds.width, 0)
    await expect(first.top).toBeGreaterThanOrEqual(completion.bottom)
    await expect(first.top).toBeCloseTo(second.top, 0)
    await expect(first.left).toBeCloseTo(bounds.left, 0)
    await expect(second.left).toBeGreaterThanOrEqual(first.right)
  } else {
    await expect(completion.width).toBeCloseTo(bounds.width, 0)
    await expect(first.width).toBeCloseTo(bounds.width, 0)
    await expect(first.top).toBeGreaterThanOrEqual(completion.bottom)
    await expect(second.top).toBeGreaterThanOrEqual(first.bottom)
  }
  await expect(canvas.queryByRole("region", { name: "Session conversion summary" })).not.toBeInTheDocument()
  await expect(args.actions.onMetricSelect).not.toHaveBeenCalled()
  await expect(canvas.getByRole("button", { name: "Profile views 848" })).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  const profileViews = canvas.getByRole("button", { name: "Profile views 848" })
  profileViews.focus()
  await userEvent.keyboard("{Enter}")
  await expect(profileViews).toHaveFocus()
  await expect(getComputedStyle(profileViews).outlineWidth).toBe("2px")
  await expect(args.actions.onMetricSelect).toHaveBeenCalledWith("views")
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth)
}

export const TopKpiScope: Story = {
  args: FullCapabilities.args,
  globals: { viewport: { value: "desktop1440" } },
  play: exerciseTopKpiScope,
}

export const Desktop1440Layout: Story = {
  args: FullCapabilities.args,
  globals: { viewport: { value: "desktop1440" } },
  play: async ({ canvasElement }) => {
    await expectFullCapabilities(canvasElement)

    const { funnel, grid, metricPanel, profile, summary } = getDashboardLayout(canvasElement)
    const lowerColumns = [profile, metricPanel, summary].map((column) => column.getBoundingClientRect())
    const [leftColumn, chartColumn, rightColumn] = lowerColumns

    const columnBottoms = lowerColumns.map((column) => column.bottom)
    const { chart, summaryItems } = getMetricPanelLayout(canvasElement)

    await expect(getComputedStyle(grid).alignItems).toBe("stretch")
    await expect(profile.getBoundingClientRect().top).toBeGreaterThan(funnel.getBoundingClientRect().bottom)
    await expect(Math.abs(chartColumn.top - leftColumn.top)).toBeLessThanOrEqual(0.5)
    await expect(Math.abs(rightColumn.top - leftColumn.top)).toBeLessThanOrEqual(0.5)
    await expect(Math.max(...columnBottoms) - Math.min(...columnBottoms)).toBeLessThanOrEqual(0.5)
    await expect(chartColumn.width / leftColumn.width).toBeGreaterThanOrEqual(2)
    await expect(chartColumn.width / rightColumn.width).toBeGreaterThanOrEqual(2)
    await expect(chart.getBoundingClientRect().height).toBeGreaterThanOrEqual(415.5)

    for (const summaryItem of summaryItems) {
      const styles = getComputedStyle(summaryItem)

      await expect(styles.alignItems).toBe("center")
      await expect(styles.justifyContent).toBe("center")
      await expect(styles.textAlign).toBe("center")
    }
  },
}

export const NarrowViewport: Story = {
  args: FullCapabilities.args,
  globals: { viewport: { value: "mobile320Short" } },
  play: async ({ canvasElement }) => {
    await expectFullCapabilities(canvasElement)

    const canvas = within(canvasElement)
    const metrics = canvas.getByRole("region", { name: "Dashboard metrics" }).getBoundingClientRect()
    const { funnel, grid, metricPanel, profile, summary } = getDashboardLayout(canvasElement)
    const profileColumn = profile.getBoundingClientRect()
    const funnelColumn = funnel.getBoundingClientRect()
    const chartColumn = metricPanel.getBoundingClientRect()
    const summaryColumn = summary.getBoundingClientRect()

    await expect(profileColumn.top).toBeGreaterThan(metrics.bottom)
    await expect(funnelColumn.top).toBeGreaterThan(profileColumn.bottom)
    await expect(chartColumn.top).toBeGreaterThan(funnelColumn.bottom)
    await expect(summaryColumn.top).toBeGreaterThan(chartColumn.bottom)
    await expect(grid.scrollWidth).toBeLessThanOrEqual(grid.clientWidth)
    const chartViewport = canvasElement.querySelector<HTMLElement>("[data-chart-viewport]")
    const pointHitTarget = canvasElement.querySelector<SVGRectElement>("[data-chart-point-hit-target]")

    if (!chartViewport || !pointHitTarget) throw new Error("Expected the dashboard chart viewport")

    await expect(
      within(canvasElement).queryByText("Swipe or scroll to view every date."),
    ).not.toBeInTheDocument()
    await expect(chartViewport.scrollWidth).toBeLessThanOrEqual(chartViewport.clientWidth)
    await expect(pointHitTarget.getBoundingClientRect().height).toBeGreaterThanOrEqual(415.5)
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth)
  },
}

const exerciseFunnelControlsChart: NonNullable<Story["play"]> = async ({ args, canvasElement }) => {
  const canvas = within(canvasElement)
  const metricCards = within(canvas.getByRole("region", { name: "Dashboard metrics" }))
  const funnel = within(canvas.getByRole("list", { name: "Conversion stages" }))
  const profileViewsButton = funnel.getByRole("button", { name: "Profile views 848" })

  await expect(metricCards.queryAllByRole("button")).toHaveLength(2)
  await expect(metricCards.getByText("Public profile completion").closest("button")).toBeNull()
  await expect(metricCards.queryByText("Profile views")).not.toBeInTheDocument()
  await expect(getMetricPanelLayout(canvasElement).chart).toBeVisible()
  await expect(profileViewsButton).toHaveAttribute("aria-pressed", "true")
  await expect(canvas.getByRole("heading", { level: 2, name: "Profile views over time" })).toBeVisible()
  await expect(canvas.getByRole("button", { name: "Download profile views" })).toBeVisible()

  await userEvent.click(funnel.getByRole("button", { name: "Impressions 4,680" }))
  await expect(args.actions.onMetricSelect).toHaveBeenLastCalledWith("impressions")
  await expect(canvas.getByRole("heading", { level: 2, name: "Impressions over time" })).toBeVisible()
  await expect(canvas.getByLabelText("Impressions, selected metric")).toBeVisible()
  await expect(
    canvas.getByText(/Consent-eligible clinic search results actually visible in the active browser window/),
  ).toBeVisible()
  await expect(canvas.queryByRole("button", { name: "Download profile views" })).not.toBeInTheDocument()

  await userEvent.click(funnel.getByRole("button", { name: "Unique visitors 543" }))
  await expect(args.actions.onMetricSelect).toHaveBeenLastCalledWith("uniqueVisitors")
  await expect(canvas.getByRole("heading", { level: 2, name: "Unique visitors over time" })).toBeVisible()
  await expect(canvas.getByText("Recognized browser visitors in the selected period")).toBeVisible()

  await userEvent.hover(
    funnel.getByRole("button", {
      name: "About Profile views to Unique visitors",
    }),
  )
  await expect(canvas.getByRole("tooltip")).toHaveTextContent("not another action")
  await expect(canvas.queryByText("64.0% of profile views")).not.toBeInTheDocument()

  const inquiriesButton = funnel.getByRole("button", { name: "Inquiries 5" })
  inquiriesButton.focus()
  await expect(inquiriesButton).toHaveFocus()
  await userEvent.keyboard("{Enter}")
  await expect(args.actions.onMetricSelect).toHaveBeenLastCalledWith("inquiries")
  await expect(canvas.getByRole("heading", { level: 2, name: "Inquiries over time" })).toBeVisible()

  await userEvent.click(canvas.getByRole("button", { name: "30 days" }))
  await expect(canvas.getAllByText("67%")).toHaveLength(2)
  await expect(inquiriesButton).toHaveAttribute("aria-pressed", "true")
  await expect(canvas.getByText("+8.4% vs. previous 30 days")).toBeVisible()
  await userEvent.click(canvas.getByRole("button", { name: "90 days" }))
  await expect(canvas.getAllByText("67%")).toHaveLength(2)
  await expect(inquiriesButton).toHaveAttribute("aria-pressed", "true")
  await expect(canvas.getByText("+6.7% vs. previous 90 days")).toBeVisible()
}

export const FunnelControlsChart: Story = {
  args: FullCapabilities.args,
  render: (args) => <MetricSelectionHarness {...args} />,
  play: exerciseFunnelControlsChart,
}

export const DarkFunnelSelection: Story = {
  ...FunnelControlsChart,
  globals: { theme: "dark" },

  play: inDarkTheme(exerciseFunnelControlsChart),
}

export const CompleteProfileDraft: Story = {
  args: {
    ...FullCapabilities.args,
    model: { ...dashboardViewModel, profileProgress: dashboardProfileProgressDraft },
  },
}

export const PublishProfileChanges: Story = {
  args: {
    ...FullCapabilities.args,
    model: { ...dashboardViewModel, profileProgress: dashboardProfileProgressPublishReady },
  },
}

export const ReviewProfileChanges: Story = {
  args: {
    ...FullCapabilities.args,
    model: { ...dashboardViewModel, profileProgress: dashboardProfileProgressConflict },
  },
  globals: { theme: "dark" },
}

export const ProfileProgressLoading: Story = {
  args: {
    ...FullCapabilities.args,
    model: { ...dashboardViewModel, profileProgress: dashboardProfileProgressLoading },
  },
}

const exerciseProfileProgressError: NonNullable<Story["play"]> = async ({ args, canvasElement }) => {
  const canvas = within(canvasElement)
  const metricCards = within(canvas.getByRole("region", { name: "Dashboard metrics" }))

  await expect(canvas.getByText("Public profile completion")).toBeVisible()
  await expect(canvas.getAllByText("—")).toHaveLength(2)
  await expect(metricCards.getByRole("button", { name: "Open inquiries" })).toBeVisible()
  await expect(metricCards.getByRole("button", { name: "Reviews to answer" })).toBeVisible()
  await expect(canvas.getByRole("button", { name: "Profile views 848" })).toBeVisible()
  const message = within(canvas.getByRole("alert")).getByText(dashboardProfileProgressError.message)
  await expect(message).toBeVisible()
  await expect(message.scrollWidth).toBeLessThanOrEqual(message.clientWidth)
  await expect(message.scrollHeight).toBeLessThanOrEqual(message.clientHeight)
  await userEvent.click(canvas.getByRole("button", { name: "Retry" }))
  await expect(args.actions.onProfileProgressRetry).toHaveBeenCalledOnce()
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth)
}

export const ProfileProgressError: Story = {
  args: {
    ...FullCapabilities.args,
    model: { ...dashboardViewModel, profileProgress: dashboardProfileProgressError },
  },
  play: exerciseProfileProgressError,
}

export const TopKpiDark1440: Story = {
  ...TopKpiScope,
  globals: { theme: "dark", viewport: { value: "desktop1440" } },

  play: inDarkTheme(exerciseTopKpiScope, 1440),
}
export const TopKpi390: Story = { ...TopKpiScope, globals: { viewport: { value: "mobile390Tall" } } }
export const TopKpiDark390: Story = {
  ...TopKpiScope,
  globals: { theme: "dark", viewport: { value: "mobile390Tall" } },

  play: inDarkTheme(exerciseTopKpiScope, 390),
}
export const TopKpi320: Story = { ...TopKpiScope, globals: { viewport: { value: "mobile320Short" } } }
export const TopKpiDark320: Story = {
  ...TopKpiScope,
  globals: { theme: "dark", viewport: { value: "mobile320Short" } },

  play: inDarkTheme(exerciseTopKpiScope, 320),
}
export const ProfileError1440: Story = {
  ...ProfileProgressError,
  globals: { viewport: { value: "desktop1440" } },
}
export const ProfileErrorDark1440: Story = {
  ...ProfileProgressError,
  globals: { theme: "dark", viewport: { value: "desktop1440" } },

  play: inDarkTheme(exerciseProfileProgressError, 1440),
}
export const ProfileError390: Story = {
  ...ProfileProgressError,
  globals: { viewport: { value: "mobile390Tall" } },
}
export const ProfileErrorDark390: Story = {
  ...ProfileProgressError,
  globals: { theme: "dark", viewport: { value: "mobile390Tall" } },

  play: inDarkTheme(exerciseProfileProgressError, 390),
}
export const ProfileError320: Story = {
  ...ProfileProgressError,
  globals: { viewport: { value: "mobile320Short" } },
}
export const ProfileErrorDark320: Story = {
  ...ProfileProgressError,
  globals: { theme: "dark", viewport: { value: "mobile320Short" } },

  play: inDarkTheme(exerciseProfileProgressError, 320),
}

export const TopKpiTablet768: Story = {
  ...TopKpiScope,
  globals: { viewport: { value: "tablet768" } },
}
export const TopKpiDark768: Story = {
  ...TopKpiScope,
  globals: { theme: "dark", viewport: { value: "tablet768" } },

  play: inDarkTheme(exerciseTopKpiScope, 768),
}
export const TopKpiTablet1279: Story = {
  ...TopKpiScope,
  globals: { viewport: { value: "desktop1279" } },
}
export const TopKpiDesktop1280: Story = {
  ...TopKpiScope,
  globals: { viewport: { value: "desktop1280" } },
}
