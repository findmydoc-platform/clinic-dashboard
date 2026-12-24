import type { ChangePair } from "../../model/doctor-treatment-contract"
import type { Meta, StoryObj } from "@storybook/nextjs-vite"
import { expect, fn, userEvent, within } from "storybook/test"
import { clinicTreatmentSnapshotFixture } from "../../testing/clinic-profile.fixtures"
import { doctorDirectoryFixture } from "../../testing/doctor-profile.fixtures"
import { TreatmentDialog } from "./TreatmentDialog"

const treatment = clinicTreatmentSnapshotFixture.offerings[0]
const availableTreatments = [clinicTreatmentSnapshotFixture.catalogue[3]] as const
const sampleOffering = {
  ...treatment,
  offerDetails: {
    summary: "In-clinic whitening with an initial assessment.",
    includedServices: ["Initial dental assessment", "Gum protection"],
    processSteps: ["Check the initial tooth shade", "Apply the whitening gel"],
    duration: "60 min",
  },
}
const longServiceDescription =
  "Gum protection before the whitening treatment, including placement of a protective barrier, isolation of soft tissue, checks throughout every application, and follow-up instructions for protecting gums at home after treatment."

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

export const EditableOfferLists: Story = {
  name: "Offer editor · Desktop",
  args: { initialTreatment: sampleOffering },
  globals: { viewport: { value: "desktop1280" } },
  play: async ({ args, canvasElement }) => {
    const editor = within(within(canvasElement).getByRole("dialog", { name: "Edit treatment" }))
    await expect(editor.getByRole("spinbutton", { name: "Price estimate (EUR)" })).toHaveValue(250)
    await expect(editor.getByLabelText("Service 1")).not.toBeVisible()
    await userEvent.click(editor.getByText("Overview and services", { exact: true }))

    const originalService = editor.getByRole("textbox", { name: "Service 1" })
    await userEvent.clear(originalService)
    await userEvent.type(originalService, "Dental assessment and shade check")
    await userEvent.click(editor.getByRole("button", { name: "Remove service 2" }))
    await expect(originalService).toHaveFocus()
    await userEvent.click(editor.getByRole("button", { name: "Add service" }))
    const addedService = editor.getByRole("textbox", { name: "Service 2" })
    await expect(addedService).toHaveFocus()
    await userEvent.type(addedService, "Take-home care guide")
    await userEvent.click(editor.getByRole("button", { name: "Save changes" }))
    await expect(args.onSave).toHaveBeenCalledWith({
      active: treatment.active,
      price: treatment.price,
      treatmentId: treatment.treatment.id,
      offerDetails: {
        ...sampleOffering.offerDetails,
        includedServices: ["Dental assessment and shade check", "Take-home care guide"],
      },
    })
  },
}

export const MobileOfferEditor: Story = {
  name: "Offer editor · Mobile",
  args: { initialTreatment: sampleOffering },
  globals: { viewport: { value: "mobile390Tall" } },
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement).getByRole("dialog", { name: "Edit treatment" })
    const editor = within(dialog)
    const process = editor.getByText("Process and care", { exact: true })
    await userEvent.click(process)
    await userEvent.click(editor.getByRole("button", { name: "Add step" }))
    const step = editor.getByRole("textbox", { name: "Step 3" })
    await expect(step).toHaveFocus()
    await userEvent.paste(longServiceDescription)
    await expect(step).toHaveValue(longServiceDescription)
    await expect(step).toHaveAccessibleErrorMessage("Shorten this entry to 200 characters or fewer.")
    await userEvent.click(process)
    await expect(step).not.toBeVisible()

    const save = editor.getByRole("button", { name: "Save changes" })
    await expect(save).toBeDisabled()
    await userEvent.click(editor.getByRole("button", { name: "Go to first error (1 field)" }))
    await expect(step).toBeVisible()
    await expect(step).toHaveFocus()
    await userEvent.clear(step)
    await userEvent.type(step, "Share aftercare instructions")
    await expect(save).toBeEnabled()
  },
}

export const OfferEditorValidation: Story = {
  name: "Offer editor · Validation",
  args: {
    initialTreatment: {
      ...sampleOffering,
      offerDetails: {
        ...sampleOffering.offerDetails,
        includedServices: ["Initial dental assessment", longServiceDescription],
      },
    },
  },
  globals: { viewport: { value: "desktop1280" } },
  play: async ({ canvasElement }) => {
    const editor = within(within(canvasElement).getByRole("dialog", { name: "Edit treatment" }))
    const service = editor.getByLabelText("Service 2")
    await expect(service).not.toBeVisible()
    const jump = editor.getByRole("button", { name: "Go to first error (1 field)" })
    jump.focus()
    await userEvent.keyboard("{Enter}")

    await expect(service).toBeVisible()
    await expect(service).toHaveFocus()
    await expect(service).toHaveAccessibleErrorMessage("Shorten this entry to 200 characters or fewer.")
  },
}

export const EditableTreatment: Story = {
  play: async ({ args, canvasElement }) => {
    const dialog = within(canvasElement).getByRole("dialog", { name: "Edit treatment" })
    const editor = within(dialog)
    await expect(editor.getByRole("checkbox", { name: "Offer active" })).toHaveAccessibleDescription(
      "Patients see this offer when the clinic is public and the offer and at least one assigned doctor are active.",
    )
    await userEvent.click(editor.getByText("Assigned doctors", { exact: true }))
    const team = editor.getByRole("list", { name: "Assigned doctors" })
    await expect(within(team).getAllByRole("listitem")).toHaveLength(doctorDirectoryFixture.doctors.length)
    await expect(dialog).toHaveAccessibleDescription(treatment.treatment.name)
    await userEvent.click(editor.getByText("Catalogue description", { exact: true }))
    await expect(editor.getByText(treatment.treatment.descriptionText)).toBeVisible()

    const price = within(dialog).getByRole("spinbutton", { name: "Price estimate (EUR)" })
    await userEvent.clear(price)
    await userEvent.type(price, "275.25")
    await userEvent.click(editor.getByRole("checkbox", { name: "Offer active" }))
    await expect(editor.getByRole("checkbox", { name: "Inactive after saving" })).not.toBeChecked()
    await expect(within(dialog).getByRole("button", { name: "Save changes" })).toBeDisabled()
    await expect(within(dialog).getByRole("alert")).toHaveTextContent(/save your edits/)
    await expect(args.onChangePair).not.toHaveBeenCalled()
    await expect(args.onSave).not.toHaveBeenCalled()
    await userEvent.click(editor.getByRole("checkbox", { name: "Inactive after saving" }))
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }))
    await expect(args.onSave).toHaveBeenCalledWith({
      active: true,
      price: 275.25,
      treatmentId: treatment.treatment.id,
    })
  },
}

export const ListEditsBeforeDeactivation: Story = {
  args: { initialTreatment: sampleOffering },
  play: async ({ args, canvasElement }) => {
    const editor = within(within(canvasElement).getByRole("dialog", { name: "Edit treatment" }))
    await userEvent.click(editor.getByText("Overview and services", { exact: true }))
    await userEvent.click(editor.getByRole("button", { name: "Remove service 2" }))
    await userEvent.click(editor.getByRole("checkbox", { name: "Offer active" }))
    await expect(editor.getByRole("button", { name: "Save changes" })).toBeDisabled()
    await expect(editor.getByRole("alert")).toHaveTextContent(/save your edits/)
    await expect(args.onChangePair).not.toHaveBeenCalled()
    await expect(args.onSave).not.toHaveBeenCalled()

    await userEvent.click(editor.getByRole("checkbox", { name: "Inactive after saving" }))
    await userEvent.click(editor.getByRole("button", { name: "Save changes" }))
    await expect(args.onSave).toHaveBeenCalledWith({
      active: true,
      price: treatment.price,
      treatmentId: treatment.treatment.id,
      offerDetails: { ...sampleOffering.offerDetails, includedServices: ["Initial dental assessment"] },
    })
  },
}

export const MissingAssignment: Story = {
  args: { assignedDoctors: [], initialTreatment: { ...treatment, active: false } },
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement).getByRole("dialog", { name: "Edit treatment" })
    const editor = within(dialog)
    await userEvent.click(editor.getByRole("checkbox", { name: "Offer inactive" }))
    const toggle = editor.getByRole("checkbox", { name: "Active after saving" })
    await expect(toggle).toHaveAttribute("aria-invalid", "true")
    await expect(within(dialog).getByRole("alert")).toBeVisible()
    await expect(within(dialog).getByRole("button", { name: "Save changes" })).toBeDisabled()
    await userEvent.click(toggle)
    await expect(editor.getByRole("checkbox", { name: "Offer inactive" })).not.toBeChecked()
  },
}

export const AddTreatmentInactiveByDefault: Story = {
  args: { initialTreatment: undefined },
  play: async ({ args, canvasElement }) => {
    const dialog = within(canvasElement).getByRole("dialog", { name: "Add treatment" })
    const submit = within(dialog).getByRole("button", { name: "Add treatment" })

    await expect(submit).toBeDisabled()
    await expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument()
    await userEvent.selectOptions(
      within(dialog).getByRole("combobox", { name: "Treatment" }),
      availableTreatments[0].id,
    )
    await userEvent.click(within(dialog).getByText("Catalogue description", { exact: true }))
    await expect(within(dialog).getByText(availableTreatments[0].descriptionText)).toBeVisible()
    const price = within(dialog).getByRole("spinbutton", { name: "Price estimate (EUR)" })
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
  args: { initialTreatment: sampleOffering, isReadOnly: true },
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement).getByRole("dialog", { name: "Treatment details" })
    await expect(within(dialog).getByRole("spinbutton", { name: "Price estimate (EUR)" })).toHaveAttribute(
      "readonly",
    )
    await expect(within(dialog).getByRole("checkbox", { name: "Offer active" })).toBeDisabled()
    await userEvent.click(within(dialog).getByText("Overview and services", { exact: true }))
    await expect(within(dialog).getByRole("textbox", { name: "Service 1" })).toHaveAttribute("readonly")
    await expect(within(dialog).queryByRole("button", { name: "Add service" })).not.toBeInTheDocument()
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
    const price = within(dialog).getByRole("spinbutton", { name: "Price estimate (EUR)" })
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
    await userEvent.click(canvas.getByRole("checkbox", { name: "Offer active" }))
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
