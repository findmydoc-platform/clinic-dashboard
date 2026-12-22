import type { Meta, StoryObj } from "@storybook/nextjs-vite"
import { expect, userEvent, waitFor, within } from "storybook/test"
import { toast } from "sonner"
import { Button } from "./button"
import { Toaster } from "./sonner"

function SonnerStory() {
  return (
    <>
      <Button onClick={() => toast.success("Profile published.")}>Show success</Button>
      <Toaster />
    </>
  )
}

const meta = {
  component: Toaster,
  parameters: { layout: "centered" },
  render: () => <SonnerStory />,
  tags: ["domain:shared", "layer:atom", "status:stable"],
  title: "Shared/Atoms/Toaster",
} satisfies Meta<typeof Toaster>

export default meta
type Story = StoryObj<typeof meta>

export const Success: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const document = within(canvasElement.ownerDocument.body)
    await expect(document.queryByText("Profile published.")).not.toBeInTheDocument()
    await userEvent.click(canvas.getByRole("button", { name: "Show success" }))
    await waitFor(() => expect(document.getByText("Profile published.")).toBeVisible())
  },
}
