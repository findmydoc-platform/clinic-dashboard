import type { Meta, StoryObj } from "@storybook/nextjs-vite"
import { expect, fn, userEvent, within } from "storybook/test"
import { PairChangeReview } from "./PairChangeReview"

const meta = {
  component: PairChangeReview,
  title: "Clinic Dashboard/Clinic Profile/Molecules/Pair Change Review",
  tags: ["domain:clinic-profile", "layer:molecule", "status:stable"],
  args: {
    result: {
      code: "PAIR_CONFIRMATION_REQUIRED",
      preview: {
        revision: "a".repeat(64),
        affected: [
          { kind: "doctor", id: "1", name: "Sarah Schmidt" },
          { kind: "offer", id: "2", name: "Laser treatment" },
        ],
      },
    },
    description: "Unlink Laser treatment from Sarah Schmidt?",
    isBusy: false,
    trigger: { current: null },
    onCancel: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof PairChangeReview>
export default meta
type Story = StoryObj<typeof meta>
export const BothEntries: Story = {
  play: async ({ canvasElement, args }) => {
    await expect(within(canvasElement).getByRole("alertdialog")).toHaveAccessibleDescription(
      /Additional deactivations: 2/,
    )
    const dialog = within(within(canvasElement).getByRole("alertdialog"))
    await expect(dialog.getAllByRole("listitem")).toHaveLength(2)
    await expect(dialog.getByRole("button", { name: "Cancel" })).toHaveFocus()
    await userEvent.keyboard("{Escape}")
    await expect(args.onCancel).toHaveBeenCalledOnce()
    await expect(args.onConfirm).not.toHaveBeenCalled()
  },
}
export const LastPair: Story = { args: { result: { code: "LAST_PAIR_REQUIRED" } } }
export const ShortDark: Story = { globals: { theme: "dark", viewport: { value: "mobile320Short" } } }
