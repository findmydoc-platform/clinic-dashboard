import type { Meta, StoryObj } from "@storybook/nextjs-vite"
import { expect, userEvent, waitFor, within } from "storybook/test"
import { ReportingInformation } from "./ReportingInformation"

const meta = {
  component: ReportingInformation,
  args: {
    label: "Profile views",
    children: "Only profile views with analytics consent are measured. Repeated views count.",
  },
  tags: ["domain:dashboard", "layer:molecule", "status:stable"],
  title: "Clinic Dashboard/Dashboard/Molecules/Reporting Information",
} satisfies Meta<typeof ReportingInformation>
export default meta
type Story = StoryObj<typeof meta>

export const HoverExplanation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const page = within(document.body)
    const trigger = canvas.getByRole("button", { name: "About Profile views" })
    await userEvent.hover(trigger)
    await expect(await page.findByRole("dialog", { name: "About Profile views" })).toBeVisible()
    await userEvent.unhover(trigger)
    await waitFor(() =>
      expect(page.queryByRole("dialog", { name: "About Profile views" })).not.toBeInTheDocument(),
    )
  },
}

export const KeyboardExplanation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const page = within(document.body)
    await userEvent.tab()
    await expect(canvas.getByRole("button", { name: "About Profile views" })).toHaveFocus()
    await expect(page.getByRole("dialog", { name: "About Profile views" })).toHaveTextContent(
      "analytics consent",
    )
    await userEvent.keyboard("{Enter}")
    await userEvent.keyboard("{Escape}")
    await waitFor(() =>
      expect(page.queryByRole("dialog", { name: "About Profile views" })).not.toBeInTheDocument(),
    )
    await expect(canvas.getByRole("button", { name: "About Profile views" })).toHaveFocus()
  },
}

function explanationContrast(explanation: HTMLElement): number {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 1
  const paint = canvas.getContext("2d", { willReadFrequently: true })!
  const backgrounds: string[] = []
  for (let element: HTMLElement | null = explanation; element; element = element.parentElement) {
    backgrounds.unshift(getComputedStyle(element).backgroundColor)
  }

  function luminance() {
    const [red, green, blue, alpha] = paint.getImageData(0, 0, 1, 1).data
    expect(alpha).toBe(255)
    const linearize = (value: number) => {
      const srgb = value / 255
      return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * linearize(red) + 0.7152 * linearize(green) + 0.0722 * linearize(blue)
  }

  for (const background of backgrounds) {
    paint.fillStyle = background
    paint.fillRect(0, 0, 1, 1)
  }
  const background = luminance()
  paint.fillStyle = getComputedStyle(explanation).color
  paint.fillRect(0, 0, 1, 1)
  const foreground = luminance()
  return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05)
}

async function closeExplanation(canvasElement: HTMLElement, dark = false) {
  const page = within(document.body)
  await userEvent.click(within(canvasElement).getByRole("button", { name: "About Profile views" }))
  const popup = page.getByRole("dialog", { name: "About Profile views" })
  await expect(popup).toBeVisible()
  if (dark) {
    await expect(document.documentElement).toHaveClass("dark")
    const explanation = within(popup).getByText(/analytics consent/)
    expect(explanationContrast(explanation)).toBeGreaterThanOrEqual(4.5)
  }
  const bounds = popup.getBoundingClientRect()
  await expect(bounds.left).toBeGreaterThanOrEqual(0)
  await expect(bounds.right).toBeLessThanOrEqual(window.innerWidth)
  await expect(popup).toHaveTextContent("analytics consent")
  await userEvent.click(page.getByRole("button", { name: "Close explanation" }))
  await waitFor(() =>
    expect(page.queryByRole("dialog", { name: "About Profile views" })).not.toBeInTheDocument(),
  )
}

export const NarrowViewport: Story = {
  globals: { viewport: { value: "mobile320Short" } },
  play: async ({ canvasElement }) => closeExplanation(canvasElement),
}

export const DarkExplanation: Story = {
  globals: { theme: "dark", viewport: { value: "mobile320Short" } },
  play: async ({ canvasElement }) => closeExplanation(canvasElement, true),
}
