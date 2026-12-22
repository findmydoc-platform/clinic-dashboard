import { doctorProfileFieldLimits } from "./doctor-profile"
import type {
  DoctorGender,
  DoctorLanguage,
  DoctorProfile,
  DoctorProfileFields,
  DoctorSpecializationLevel,
  DoctorTreatmentInput,
  DoctorTitle,
} from "./doctor-profile"
import { DoctorProfileCommandError, type DoctorProfileCommands } from "./doctor-profile-commands"

export type DoctorSpecialtyDraft = Readonly<{
  assignmentId?: string
  clientId: string
  medicalSpecialtyId: string
  specializationLevel: DoctorSpecializationLevel | ""
}>

export type DoctorTreatmentDraft = Readonly<{
  clientId: string
  offeringId: string
  specializationLevel: DoctorTreatmentInput["specializationLevel"] | ""
}>

export type DoctorProfileDraft = Readonly<{
  active: boolean
  activationPending: boolean
  biography: string
  creationStatus: "ready" | "unknown"
  doctorId?: string
  experienceYears: string
  firstName: string
  gender: DoctorGender | ""
  imageFile?: File
  languages: readonly DoctorLanguage[]
  lastName: string
  qualifications: string
  specialties: readonly DoctorSpecialtyDraft[]
  pendingTreatments: readonly DoctorTreatmentDraft[]
  title: DoctorTitle | ""
}>

export type DoctorProfileSaveResult = Readonly<{
  doctor?: DoctorProfile
  draft: DoctorProfileDraft
  failedSteps: readonly DoctorProfileSaveFailure[]
  status: "failed" | "partial" | "saved"
}>

export type DoctorProfileSaveFailure =
  | Readonly<{
      kind:
        | "assignment-required"
        | "activation"
        | "image"
        | "image-cleanup"
        | "profile"
        | "profile-uncertain"
        | "treatments"
        | "validation"
    }>
  | Readonly<{
      clientId: string
      kind: "specialty"
    }>

export type DoctorProfileDraftErrors = Readonly<
  Partial<
    Record<
      | "active"
      | "experienceYears"
      | "firstName"
      | "gender"
      | "languages"
      | "lastName"
      | "biography"
      | "qualifications"
      | "pendingTreatments"
      | "specialties",
      string
    >
  >
>

function profileFieldsFromDraft(draft: DoctorProfileDraft): DoctorProfileFields {
  const experienceYears = draft.experienceYears.trim()
  return {
    biography: draft.biography.trim() || undefined,
    experienceYears: experienceYears ? Number(experienceYears) : undefined,
    firstName: draft.firstName.trim(),
    gender: draft.gender || "female",
    languages: [...draft.languages],
    lastName: draft.lastName.trim(),
    qualifications: draft.qualifications
      .split("\n")
      .map((value) => value.trim())
      .filter(Boolean),
    title: draft.title || undefined,
  }
}

function mergeSpecialty(
  specialties: readonly DoctorProfile["specialties"][number][],
  assignment: DoctorProfile["specialties"][number],
) {
  const withoutAssignment = specialties.filter(({ id }) => id !== assignment.id)
  return [...withoutAssignment, assignment]
}

function valuesEqual(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

function profileMatchesDraft(doctor: DoctorProfile, fields: DoctorProfileFields) {
  return (
    (doctor.biography ?? "") === (fields.biography ?? "") &&
    doctor.experienceYears === fields.experienceYears &&
    doctor.firstName === fields.firstName &&
    doctor.gender === fields.gender &&
    valuesEqual(doctor.languages, fields.languages) &&
    doctor.lastName === fields.lastName &&
    valuesEqual(doctor.qualifications, fields.qualifications) &&
    doctor.title === fields.title
  )
}

export function createDoctorProfileDraft(doctor?: DoctorProfile): DoctorProfileDraft {
  return {
    active: doctor?.active ?? false,
    activationPending: false,
    biography: doctor?.biography ?? "",
    creationStatus: "ready",
    doctorId: doctor?.id,
    experienceYears: doctor?.experienceYears?.toString() ?? "",
    firstName: doctor?.firstName ?? "",
    gender: doctor?.gender ?? "",
    languages: doctor?.languages ?? [],
    lastName: doctor?.lastName ?? "",
    qualifications: doctor?.qualifications.join("\n") ?? "",
    pendingTreatments: [],
    specialties:
      doctor?.specialties.map((specialty) => ({
        assignmentId: specialty.id,
        clientId: specialty.id,
        medicalSpecialtyId: specialty.medicalSpecialtyId,
        specializationLevel: specialty.specializationLevel,
      })) ?? [],
    title: doctor?.title ?? "",
  }
}

export function getDoctorProfileDraftErrors(
  draft: DoctorProfileDraft,
  doctor?: DoctorProfile,
): DoctorProfileDraftErrors {
  const errors: Partial<Record<keyof DoctorProfileDraftErrors, string>> = {}
  const firstName = draft.firstName.trim()
  const lastName = draft.lastName.trim()
  const biography = draft.biography.trim()
  const qualifications = profileFieldsFromDraft(draft).qualifications
  if (!firstName) {
    errors.firstName = "Enter a first name."
  } else if (firstName.length > doctorProfileFieldLimits.shortTextLength) {
    errors.firstName = `First name must be ${doctorProfileFieldLimits.shortTextLength} characters or fewer.`
  }
  if (!lastName) {
    errors.lastName = "Enter a last name."
  } else if (lastName.length > doctorProfileFieldLimits.shortTextLength) {
    errors.lastName = `Last name must be ${doctorProfileFieldLimits.shortTextLength} characters or fewer.`
  }
  if (!draft.gender) errors.gender = "Select a gender."
  if (draft.languages.length === 0) {
    errors.languages = "Select at least one language."
  } else if (new Set(draft.languages).size !== draft.languages.length) {
    errors.languages = "Each language can only be selected once."
  }
  if (biography.length > doctorProfileFieldLimits.biographyLength) {
    errors.biography = `Biography must be ${doctorProfileFieldLimits.biographyLength.toLocaleString(
      "en",
    )} characters or fewer.`
  }
  if (!qualifications.length) {
    errors.qualifications = "Enter at least one qualification."
  } else if (qualifications.length > doctorProfileFieldLimits.qualificationCount) {
    errors.qualifications = `Enter no more than ${doctorProfileFieldLimits.qualificationCount} qualifications.`
  } else if (
    qualifications.some((qualification) => qualification.length > doctorProfileFieldLimits.shortTextLength)
  ) {
    errors.qualifications = `Each qualification must be ${doctorProfileFieldLimits.shortTextLength} characters or fewer.`
  }
  if (
    draft.experienceYears.trim() &&
    (!Number.isInteger(Number(draft.experienceYears)) || Number(draft.experienceYears) < 0)
  ) {
    errors.experienceYears = "Enter a non-negative whole number."
  }
  if (draft.specialties.some(({ medicalSpecialtyId }) => !medicalSpecialtyId)) {
    errors.specialties = "Select a specialty for every added row."
  } else if (draft.specialties.some(({ specializationLevel }) => !specializationLevel)) {
    errors.specialties = "Select a specialization level for every added row."
  } else {
    const specialtyIds = draft.specialties.map(({ medicalSpecialtyId }) => medicalSpecialtyId)
    if (new Set(specialtyIds).size !== specialtyIds.length) {
      errors.specialties = "Each specialty can only be assigned once."
    }
  }
  if (draft.pendingTreatments.some(({ offeringId }) => !offeringId)) {
    errors.pendingTreatments = "Select a treatment offer or discard the row."
  } else if (draft.pendingTreatments.some(({ specializationLevel }) => !specializationLevel)) {
    errors.pendingTreatments = "Select a specialization level for each treatment offer."
  }
  if (draft.active && !doctor?.active && !doctor?.treatments?.length && !draft.pendingTreatments.length) {
    errors.active = "Assign a treatment offer before activating this doctor."
  }
  return errors
}

export function getDoctorProfileDraftError(draft: DoctorProfileDraft, doctor?: DoctorProfile) {
  return Object.values(getDoctorProfileDraftErrors(draft, doctor))[0]
}

export async function saveDoctorProfileDraft(
  commands: DoctorProfileCommands,
  draft: DoctorProfileDraft,
  initialDoctor?: DoctorProfile,
  isCurrent: () => boolean = () => true,
): Promise<DoctorProfileSaveResult> {
  const ensureCurrent = () => {
    if (!isCurrent()) throw new Error("The doctor editor context changed.")
  }
  ensureCurrent()
  if ((initialDoctor?.active && !draft.active) || getDoctorProfileDraftError(draft, initialDoctor)) {
    return { draft, failedSteps: [{ kind: "validation" }], status: "failed" }
  }
  if (draft.creationStatus === "unknown") {
    return { draft, failedSteps: [{ kind: "profile-uncertain" }], status: "failed" }
  }

  const fields = profileFieldsFromDraft(draft)
  let doctor = initialDoctor

  if (!draft.doctorId) {
    try {
      const created = await commands.createDoctor(fields)
      doctor = { ...created, treatments: created.treatments ?? [] }
    } catch (error) {
      if (error instanceof DoctorProfileCommandError && error.outcome === "rejected") {
        return {
          draft,
          failedSteps: [{ kind: "profile" }],
          status: "failed",
        }
      }
      return {
        draft: { ...draft, creationStatus: "unknown" },
        failedSteps: [{ kind: "profile-uncertain" }],
        status: "failed",
      }
    }
  }

  ensureCurrent()
  const doctorId = draft.doctorId ?? doctor?.id
  if (!doctorId || !doctor) {
    return { draft, failedSteps: [{ kind: "profile" }], status: "failed" }
  }

  const nextDraft: DoctorProfileDraft = {
    ...draft,
    activationPending: draft.activationPending || (draft.active && !doctor.active),
    creationStatus: "ready",
    doctorId,
  }
  const operations: Array<
    Readonly<{
      failure: DoctorProfileSaveFailure
      request: Promise<
        | Readonly<{
            cleanupPending: boolean
            kind: "image"
            profile: DoctorProfile
          }>
        | Readonly<{
            assignment: DoctorProfile["specialties"][number]
            clientId: string
            kind: "specialty"
          }>
        | Readonly<{ kind: "profile"; profile: DoctorProfile }>
      >
    }>
  > = []

  if (draft.doctorId && !profileMatchesDraft(doctor, fields)) {
    operations.push({
      failure: { kind: "profile" },
      request: commands
        .updateDoctor(doctorId, {
          ...fields,
          biography: fields.biography ?? null,
          experienceYears: fields.experienceYears ?? null,
          title: fields.title ?? null,
        })
        .then((profile) => ({ kind: "profile" as const, profile })),
    })
  }
  if (draft.imageFile) {
    operations.push({
      failure: { kind: "image" },
      request: commands
        .replaceImage(doctorId, {
          alt: `Portrait of ${fields.firstName} ${fields.lastName}`,
          file: draft.imageFile,
        })
        .then(({ cleanupPending, profile }) => ({
          cleanupPending,
          kind: "image" as const,
          profile,
        })),
    })
  }
  for (const specialty of draft.specialties) {
    if (!specialty.medicalSpecialtyId || !specialty.specializationLevel) continue
    const persistedSpecialty = specialty.assignmentId
      ? doctor.specialties.find(({ id }) => id === specialty.assignmentId)
      : undefined
    if (
      persistedSpecialty?.medicalSpecialtyId === specialty.medicalSpecialtyId &&
      persistedSpecialty.specializationLevel === specialty.specializationLevel
    ) {
      continue
    }
    const input = {
      medicalSpecialtyId: specialty.medicalSpecialtyId,
      specializationLevel: specialty.specializationLevel,
    }
    const request = specialty.assignmentId
      ? commands.updateSpecialty(doctorId, specialty.assignmentId, input)
      : commands.createSpecialty(doctorId, input)
    operations.push({
      failure: { clientId: specialty.clientId, kind: "specialty" },
      request: request.then((assignment) => ({
        assignment,
        clientId: specialty.clientId,
        kind: "specialty" as const,
      })),
    })
  }

  const results = await Promise.allSettled(operations.map(({ request }) => request))
  let changed = !draft.doctorId
  const failedSteps: DoctorProfileSaveFailure[] = []
  let updatedDraft = nextDraft

  for (const [index, result] of results.entries()) {
    if (result.status === "rejected") {
      const operation = operations[index]
      if (operation) failedSteps.push(operation.failure)
      continue
    }
    changed = true
    if (result.value.kind === "profile") {
      doctor = {
        ...result.value.profile,
        specialties: doctor.specialties,
        treatments: doctor.treatments,
      }
      continue
    }
    if (result.value.kind === "image") {
      doctor = { ...doctor, image: result.value.profile.image }
      updatedDraft = { ...updatedDraft, imageFile: undefined }
      if (result.value.cleanupPending) failedSteps.push({ kind: "image-cleanup" })
      continue
    }
    const specialtyResult = result.value

    doctor = {
      ...doctor,
      specialties: mergeSpecialty(doctor.specialties, specialtyResult.assignment),
    }
    updatedDraft = {
      ...updatedDraft,
      specialties: updatedDraft.specialties.map((specialty) =>
        specialty.clientId === specialtyResult.clientId
          ? { ...specialty, assignmentId: specialtyResult.assignment.id }
          : specialty,
      ),
    }
  }

  ensureCurrent()
  if (!updatedDraft.activationPending) updatedDraft = { ...updatedDraft, active: doctor.active }
  if (
    draft.pendingTreatments.length &&
    !(doctor.active && failedSteps.some(({ kind }) => kind !== "image-cleanup"))
  ) {
    try {
      const additions = draft.pendingTreatments.flatMap(({ offeringId, specializationLevel }) =>
        specializationLevel ? [{ offeringId, specializationLevel }] : [],
      )
      const treatments = await commands.assignTreatments(doctorId, additions)
      ensureCurrent()
      if (
        additions.some(
          (row) =>
            !treatments.some(
              (link) =>
                link.offeringId === row.offeringId && link.specializationLevel === row.specializationLevel,
            ),
        )
      ) {
        throw new Error("The saved specialization does not match the requested assignment.")
      }
      doctor = { ...doctor, treatments }
      updatedDraft = { ...updatedDraft, pendingTreatments: [] }
      changed = true
    } catch {
      failedSteps.push({ kind: "treatments" })
    }
  }

  ensureCurrent()
  const hasBlockingFollowUpFailure = failedSteps.some(({ kind }) => kind !== "image-cleanup")
  if (updatedDraft.activationPending && !updatedDraft.active) {
    updatedDraft = { ...updatedDraft, activationPending: false }
  } else if (updatedDraft.activationPending && updatedDraft.active && !hasBlockingFollowUpFailure) {
    try {
      const activatedDoctor = await commands.updateDoctor(doctorId, { active: true })
      changed = true
      doctor = {
        ...activatedDoctor,
        image: doctor.image,
        specialties: doctor.specialties,
        treatments: doctor.treatments,
      }
      updatedDraft = { ...updatedDraft, activationPending: false }
    } catch (error) {
      failedSteps.push({
        kind:
          error instanceof DoctorProfileCommandError && error.outcome === "assignment-required"
            ? "assignment-required"
            : "activation",
      })
    }
  }

  if (failedSteps.length > 0) {
    return { doctor, draft: updatedDraft, failedSteps, status: changed ? "partial" : "failed" }
  }
  return { doctor, draft: updatedDraft, failedSteps: [], status: "saved" }
}
