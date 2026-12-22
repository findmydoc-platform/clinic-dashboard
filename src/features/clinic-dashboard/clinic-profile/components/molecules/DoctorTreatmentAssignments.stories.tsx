import { useState, type ComponentProps } from "react"
import type { Meta, StoryObj } from "@storybook/nextjs-vite"
import { expect, fn, userEvent, within } from "storybook/test"
import { clinicTreatmentSnapshotFixture } from "../../testing/clinic-profile.fixtures"
import { DoctorTreatmentAssignments } from "./DoctorTreatmentAssignments"

const { offerings } = clinicTreatmentSnapshotFixture

function Editor(props: ComponentProps<typeof DoctorTreatmentAssignments>) {
  const [pending, setPending] = useState(props.pending)
  return (
    <DoctorTreatmentAssignments
      {...props}
      pending={pending}
      onChange={(rows) => {
        setPending(rows)
        props.onChange(rows)
      }}
    />
  )
}

const meta = {
  args: {
    assigned: [{ id: "saved", offeringId: offerings[0].id, specializationLevel: "specialist" }],
    options: { status: "ready", canAssign: true, offerings },
    pending: [],
    onChange: fn(),
  },
  component: DoctorTreatmentAssignments,
  render: (args) => <Editor {...args} />,
  tags: ["domain:clinic-profile", "layer:molecule", "status:stable"],
  title: "Clinic Dashboard/Clinic Profile/Molecules/Doctor Treatment Assignments",
} satisfies Meta<typeof DoctorTreatmentAssignments>

export default meta
type Story = StoryObj<typeof meta>

export const MultipleOffers: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const add = canvas.getByRole("button", { name: "Add treatment offer" })
    await userEvent.click(add)
    const first = canvas.getByRole("combobox", { name: "Treatment offer 1" })
    await expect(first).toHaveFocus()
    await expect(within(first).queryByRole("option", { name: offerings[0].treatment.name })).toBeNull()
    await userEvent.selectOptions(first, offerings[2].id)
    const level = canvas.getByRole("combobox", { name: /^Treatment specialization 1/u })
    await expect(level).toHaveValue("")
    await expect(add).toBeDisabled()
    await userEvent.selectOptions(level, "general_practice")
    await userEvent.click(add)
    const second = canvas.getByRole("combobox", { name: "Treatment offer 2" })
    await expect(within(second).getAllByRole("option")).toHaveLength(2)
    await userEvent.selectOptions(second, offerings[1].id)
    await userEvent.selectOptions(
      canvas.getByRole("combobox", { name: /^Treatment specialization 2/u }),
      "specialist",
    )
    await expect(add).toBeDisabled()
    await userEvent.click(canvas.getByRole("button", { name: "Discard treatment row 1" }))
    await expect(add).toHaveFocus()
    await expect(canvas.getByRole("combobox", { name: "Treatment offer 1" })).toHaveValue(offerings[1].id)
    await expect(canvas.getByRole("listitem")).toHaveTextContent(offerings[0].treatment.name)
  },
}

export const LargeCatalogue: Story = {
  args: {
    options: {
      status: "ready",
      canAssign: true,
      offerings: [
        ...offerings,
        ...Array.from({ length: 37 }, (_, index) => ({
          ...offerings[0],
          id: `offer-${index}`,
          treatment: {
            ...offerings[0].treatment,
            id: `treatment-${index}`,
            name: `Additional treatment ${index + 1}`,
          },
        })),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getAllByRole("listitem")).toHaveLength(1)
    await userEvent.click(canvas.getByRole("button", { name: "Add treatment offer" }))
    await expect(canvas.getAllByRole("combobox")).toHaveLength(2)
    await expect(
      within(canvas.getByRole("combobox", { name: "Treatment offer 1" })).getAllByRole("option"),
    ).toHaveLength(40)
  },
}
