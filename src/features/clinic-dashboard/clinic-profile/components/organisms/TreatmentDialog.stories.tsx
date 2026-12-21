import type { ChangePair } from "../../model/doctor-treatment-contract"
import type { Meta, StoryObj } from "@storybook/nextjs-vite"
import { expect, fn, userEvent, within } from "storybook/test"
import { clinicTreatmentSnapshotFixture } from "../../testing/clinic-profile.fixtures"
import { doctorDirectoryFixture } from "../../testing/doctor-profile.fixtures"
import { TreatmentDialog } from "./TreatmentDialog"

const treatment = clinicTreatmentSnapshotFixture.offerings[0]
const availableTreatments = [clinicTreatmentSnapshotFixture.catalogue[3]] as const

const meta = {
  args: {
    assignedDoctors: doctorDirectoryFixture.doctors,
    availableTreatments,
    initialTreatment: treatment,
    isBusy: false,
    isReadOnly: false,
    message: "",
    onOpenChange: fn(),
    onChangePair: fn<ChangePair>(async () => ({ clinicId: "fixture", status: "applied" as const })),
    onSave: fn(async () => true),
    onTreatmentMissing: fn(),
    open: true,
  },
  component: TreatmentDialog,
  tags: ["domain:clinic-profile", "layer:organism", "status:stable"],
  title: "Clinic Dashboard/Clinic Profile/Organisms/Treatment Dialog",
} satisfies Meta<typeof TreatmentDialog>

export default meta
type Story = StoryObj<typeof meta>

export const EditableTreatment: Story = {
  play: async ({ args, canvasElement }) => {
    const dialog = within(canvasElement).getByRole("dialog", { name: "Edit treatment" })
    const team = within(dialog).getByRole("list", { name: "Assigned doctors" })
    await expect(within(team).getAllByRole("listitem")).toHaveLength(doctorDirectoryFixture.doctors.length)
    await expect(within(dialog).getByRole("textbox", { name: "Treatment" })).toHaveAttribute("readonly")
    await expect(within(dialog).getByText(treatment.treatment.descriptionText)).toBeInTheDocument()

    const price = within(dialog).getByRole("spinbutton", { name: "Price (EUR)" })
    await userEvent.clear(price)
    await userEvent.type(price, "275.25")
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Publicly active" }))
    await expect(within(dialog).getByRole("button", { name: "Save changes" })).toBeDisabled()
    await expect(within(dialog).getByRole("alert")).toHaveTextContent(/save your edits/)
    await expect(args.onChangePair).not.toHaveBeenCalled()
    await expect(args.onSave).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Publicly active" }))
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }))
    await expect(args.onSave).toHaveBeenCalledWith({
      active: true,
      price: 275.25,
      treatmentId: treatment.treatment.id,
    })
  },
}

export const MissingAssignment: Story = {
  args: { assignedDoctors: [], initialTreatment: { ...treatment, active: false } },
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement).getByRole("dialog", { name: "Edit treatment" })
    const toggle = within(dialog).getByRole("checkbox", { name: "Publicly active" })
    await userEvent.click(toggle)
    await expect(toggle).toHaveAttribute("aria-invalid", "true")
    await expect(within(dialog).getByRole("alert")).toBeVisible()
    await expect(within(dialog).getByRole("button", { name: "Save changes" })).toBeDisabled()
    await userEvent.click(toggle)
    await expect(toggle).not.toBeChecked()
  },
}

export const AddTreatmentInactiveByDefault: Story = {
  args: { initialTreatment: undefined },
  play: async ({ args, canvasElement }) => {
    const dialog = within(canvasElement).getByRole("dialog", { name: "Add treatment" })
    const submit = within(dialog).getByRole("button", { name: "Add treatment" })

    await expect(submit).toBeDisabled()
    await expect(within(dialog).queryByRole("checkbox", { name: "Publicly active" })).not.toBeInTheDocument()
    await userEvent.selectOptions(
      within(dialog).getByRole("combobox", { name: "Treatment" }),
      availableTreatments[0].id,
    )
    await expect(within(dialog).getByText(availableTreatments[0].descriptionText)).toBeInTheDocument()
    const price = within(dialog).getByRole("spinbutton", { name: "Price (EUR)" })
    await userEvent.click(price)
    await userEvent.tab()
    await expect(price).toHaveAttribute("aria-invalid", "true")
    await expect(price).toHaveAccessibleErrorMessage(/required/i)
    await expect(submit).toBeDisabled()
    await userEvent.type(price, "0")
    await expect(price).not.toHaveAttribute("aria-invalid")
    await expect(submit).toBeEnabled()
    await userEvent.click(submit)

    await expect(args.onSave).toHaveBeenCalledWith({
      active: false,
      price: 0,
      treatmentId: availableTreatments[0].id,
    })
  },
}

export const ReadOnly: Story = {
  args: { isReadOnly: true },
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement).getByRole("dialog", { name: "Treatment details" })
    await expect(within(dialog).getByRole("spinbutton", { name: "Price (EUR)" })).toHaveAttribute("readonly")
    await expect(within(dialog).getByRole("checkbox", { name: "Publicly active" })).toBeDisabled()
    await expect(within(dialog).getByRole("button", { name: "Done" })).toBeEnabled()
  },
}

export const SaveFailure: Story = {
  args: {
    message: "Treatment changes could not be saved. Try again.",
  },
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement).getByRole("dialog", { name: "Edit treatment" })
    await expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Treatment changes could not be saved. Try again.",
    )
  },
}

export const InvalidPrice: Story = {
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement).getByRole("dialog", { name: "Edit treatment" })
    const price = within(dialog).getByRole("spinbutton", { name: "Price (EUR)" })
    await userEvent.clear(price)
    await userEvent.type(price, "12.345")
    await expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Enter a non-negative EUR price with at most two decimal places.",
    )
    await expect(price).toHaveAttribute("aria-invalid", "true")
  },
}

export const MobileAddTreatment: Story = {
  args: { initialTreatment: undefined },
  globals: { viewport: { value: "mobile320Short" } },
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement).getByRole("dialog", { name: "Add treatment" })
    const missingTreatment = within(dialog).getByRole("button", { name: "Treatment missing?" })
    const cancel = within(dialog).getByRole("button", { name: "Cancel" })

    expect(missingTreatment.compareDocumentPosition(cancel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    missingTreatment.focus()
    await userEvent.tab()
    await expect(cancel).toHaveFocus()
  },
}

export const DarkAddTreatment: Story = {
  args: { initialTreatment: undefined },
  globals: { theme: "dark" },
}

export const ChangedPreview: Story = {
  args: {
    onChangePair: fn<ChangePair>(async ({ confirmation }) => {
      if (!confirmation)
        return {
          code: "PAIR_CONFIRMATION_REQUIRED" as const,
          preview: {
            revision: "a".repeat(64),
            affected: [{ kind: "doctor" as const, id: "1", name: "Sarah Schmidt" }],
          },
        }
      if (confirmation === "a".repeat(64))
        return {
          code: "PAIR_CONFIRMATION_STALE" as const,
          preview: { revision: "b".repeat(64), affected: [] },
        }
      return { clinicId: "fixture", status: "applied" as const }
    }),
    onPairApplied: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole("checkbox", { name: "Publicly active" }))
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }))
    const preview = within(await canvas.findByRole("alertdialog", { name: "Review deactivations" }))
    await expect(preview.getByRole("list")).toHaveTextContent("Sarah Schmidt")
    await userEvent.click(preview.getByRole("button", { name: "Confirm changes" }))
    const stale = within(await canvas.findByRole("alertdialog", { name: "Review updated changes" }))
    await expect(stale.getByText("No other entries would become inactive.")).toBeVisible()
    await expect(stale.getByRole("button", { name: "Cancel" })).toHaveFocus()
    await expect(args.onPairApplied).not.toHaveBeenCalled()
    await userEvent.click(stale.getByRole("button", { name: "Confirm changes" }))
    await expect(args.onChangePair).toHaveBeenLastCalledWith({
      change: { kind: "deactivateOffer", offeringId: treatment.id, expectedRevision: treatment.revision },
      confirmation: "b".repeat(64),
    })
    await expect(args.onPairApplied).toHaveBeenCalledOnce()
  },
}
