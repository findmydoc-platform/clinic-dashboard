import type { Meta, StoryObj } from "@storybook/nextjs-vite"
import { expect, fn, userEvent, within } from "storybook/test"
import { VisitInformationDialog } from "./VisitInformationDialog"

const meta = {
  args: {
    onOpenChange: fn(),
    onSave: fn(),
    open: true,
  },
  component: VisitInformationDialog,
  tags: ["domain:clinic-profile", "layer:molecule", "status:stable"],
  title: "Clinic Dashboard/Clinic Profile/Molecules/Visit Information Dialog",
} satisfies Meta<typeof VisitInformationDialog>

export default meta
type Story = StoryObj<typeof meta>

export const AccessWithoutWifi: Story = {
  play: async ({ args, canvasElement }) => {
    const dialog = within(canvasElement)
    const entrance = dialog.getByRole("checkbox", { name: "Step-free entrance" })
    entrance.focus()
    await userEvent.keyboard(" ")
    const beds = dialog.getByLabelText("Inpatient beds")
    await userEvent.type(beds, "2.5")
    const apply = dialog.getByRole("button", { name: "Apply changes" })
    await userEvent.click(apply)
    await expect(beds).toHaveFocus()
    await expect(beds).toHaveAttribute("aria-invalid", "true")
    await expect(args.onSave).not.toHaveBeenCalled()
    await userEvent.clear(beds)
    await userEvent.click(apply)
    await expect(args.onSave).toHaveBeenCalledWith({
      facilities: { attributes: [], accessibility: ["stepFreeEntrance"] },
    })
    await expect(args.onOpenChange).toHaveBeenCalledWith(false)
  },
}

export const RemoveLastFacility: Story = {
  args: { visitInformation: { facilities: { attributes: ["wifi"], accessibility: [] } } },
  play: async ({ args, canvasElement }) => {
    const dialog = within(canvasElement)
    await userEvent.click(dialog.getByRole("checkbox", { name: "Guest Wi-Fi" }))
    await userEvent.click(dialog.getByRole("button", { name: "Apply changes" }))
    await expect(args.onSave).toHaveBeenCalledWith({})
  },
}
