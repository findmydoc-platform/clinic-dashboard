"use client"

import { useCallback, useRef, useState, type ReactNode } from "react"
import { Pencil, UserPlus } from "lucide-react"
import { Avatar } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import type {
  DoctorDirectorySnapshot,
  DoctorProfile,
  DoctorTreatmentOptions,
} from "../../model/doctor-profile"
import type { DoctorProfileCommands } from "../../model/doctor-profile-commands"
import { saveDoctorProfileDraft, type DoctorProfileDraft } from "../../model/doctor-profile-editor"
import { DoctorProfileDialog, type DoctorEditorDepartureRequest } from "./DoctorProfileDialog"

type DoctorDirectoryProps = Readonly<{
  contextNavigation?: ReactNode
  canManage: boolean
  commands: DoctorProfileCommands
  navigationNotice?: string
  onNavigationRequestChange?: (request: DoctorEditorDepartureRequest | null) => void
  onEditorPresenceChange?: (isOpen: boolean) => void
  onPairApplied?: () => void
  onDoctorsChange?: (doctors: readonly DoctorProfile[]) => void
  snapshot: DoctorDirectorySnapshot
  treatmentOptions?: DoctorTreatmentOptions
}>

function sortDoctors(doctors: readonly DoctorProfile[]) {
  return [...doctors].sort(
    (left, right) =>
      left.lastName.localeCompare(right.lastName, "en") ||
      left.firstName.localeCompare(right.firstName, "en"),
  )
}

function initials(doctor: DoctorProfile) {
  return `${doctor.firstName[0] ?? ""}${doctor.lastName[0] ?? ""}`.toUpperCase()
}

export function DoctorDirectory({
  canManage,
  contextNavigation,
  commands,
  onPairApplied,
  onDoctorsChange,
  snapshot,
  treatmentOptions,
  navigationNotice,
  onEditorPresenceChange,
  onNavigationRequestChange,
}: DoctorDirectoryProps) {
  const generation = useRef(0)
  const activeCommands = useRef<DoctorProfileCommands | undefined>(undefined)
  const attachDirectory = useCallback(
    (directory: HTMLElement | null) => {
      if (!directory) return
      const token = generation.current + 1
      activeCommands.current = commands
      generation.current = token
      return () => {
        activeCommands.current = undefined
        generation.current = token + 1
      }
    },
    [commands],
  )
  const [savedDirectory, setSavedDirectory] = useState<{
    source: DoctorDirectorySnapshot
    doctors: readonly DoctorProfile[]
  }>()
  const doctors = savedDirectory?.source === snapshot ? savedDirectory.doctors : sortDoctors(snapshot.doctors)
  const [selectedDoctor, setSelectedDoctor] = useState<DoctorProfile>()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogSession, setDialogSession] = useState(0)
  const [statusMessage, setStatusMessage] = useState("")
  const isReady = snapshot.status === "ready"

  const openDoctor = (doctor?: DoctorProfile) => {
    if (!canManage || !isReady) return
    setSelectedDoctor(doctor)
    setDialogSession((session) => session + 1)
    setDialogOpen(true)
  }

  const saveDoctor = async (draft: DoctorProfileDraft, persistedDoctor?: DoctorProfile) => {
    const current = generation.current
    const result = await saveDoctorProfileDraft(
      commands,
      draft,
      persistedDoctor,
      () => current === generation.current && activeCommands.current === commands,
    )
    if (current !== generation.current || activeCommands.current !== commands)
      throw new Error("The doctor editor context changed.")
    if (result.doctor) {
      const nextDoctors = sortDoctors([
        ...doctors.filter(({ id }) => id !== result.doctor?.id),
        result.doctor,
      ])
      setSavedDirectory({ source: snapshot, doctors: nextDoctors })
      onDoctorsChange?.(nextDoctors)
    }
    if (result.status === "saved") {
      setStatusMessage(
        result.doctor ? `${result.doctor.firstName} ${result.doctor.lastName} saved.` : "Doctor saved.",
      )
    } else if (result.status === "partial") {
      setStatusMessage("Some doctor changes were saved. Complete the retry in the open dialog.")
    } else {
      setStatusMessage("Doctor could not be saved.")
    }
    return result
  }

  return (
    <>
      <Card aria-labelledby="doctor-directory-heading" ref={attachDirectory}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-5">
          <div>
            <h2 className="text-xl font-bold text-[var(--secondary)]" id="doctor-directory-heading">
              Doctors
            </h2>
            <p className="mt-1 text-sm text-[var(--foreground)]">
              Active and inactive doctor profiles for this clinic.
            </p>
          </div>
          {canManage ? (
            <Button disabled={!isReady} onClick={() => openDoctor()} variant="ghost">
              <UserPlus aria-hidden="true" className="size-4" />
              Add doctor
            </Button>
          ) : null}
        </div>

        <p aria-live="polite" className="sr-only" role="status">
          {statusMessage}
        </p>

        {!isReady ? (
          <div className="p-5">
            <p className="font-bold text-[var(--secondary)]">Doctors are temporarily unavailable.</p>
            <p className="mt-1 text-sm text-[var(--foreground)]">
              No profile changes can be made until the directory is available again.
            </p>
          </div>
        ) : doctors.length === 0 ? (
          <div className="p-8 text-center">
            <p className="font-bold text-[var(--secondary)]">No doctors yet</p>
            <p className="mt-1 text-sm text-[var(--foreground)]">
              Add the first doctor profile for this clinic.
            </p>
          </div>
        ) : (
          <div>
            {doctors.map((doctor) => {
              const fullName = `${doctor.firstName} ${doctor.lastName}`
              return (
                <div
                  className="flex items-center gap-4 border-b border-[var(--border)] p-5 last:border-0"
                  key={doctor.id}
                >
                  <Avatar
                    className="size-14"
                    initials={initials(doctor)}
                    key={doctor.image?.id}
                    src={doctor.image?.url}
                    unoptimized
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <strong>{fullName}</strong>
                      <span
                        className={
                          doctor.active
                            ? "rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-bold text-[var(--secondary)]"
                            : "rounded-full border border-[var(--border)] px-2 py-0.5 text-xs font-bold"
                        }
                      >
                        {doctor.active ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm text-[var(--foreground)]">
                      {doctor.specialties.length
                        ? doctor.specialties
                            .map(
                              ({ medicalSpecialtyName, specializationLevel }) =>
                                `${medicalSpecialtyName} · ${specializationLevel}`,
                            )
                            .join(", ")
                        : "No specialty assigned"}
                    </p>
                  </div>
                  {canManage ? (
                    <Button
                      aria-label={`Edit ${fullName}`}
                      onClick={() => openDoctor(doctor)}
                      size="icon"
                      title={`Edit ${fullName}`}
                      variant="ghost"
                    >
                      <Pencil aria-hidden="true" className="size-4" />
                    </Button>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </Card>

      {dialogOpen && isReady ? (
        <DoctorProfileDialog
          contextNavigation={contextNavigation}
          onPairApplied={onPairApplied}
          onChangePair={
            treatmentOptions?.status === "ready" && treatmentOptions.canAssign
              ? commands.changePair
              : undefined
          }
          initialDoctor={selectedDoctor}
          navigationNotice={navigationNotice}
          key={dialogSession}
          medicalSpecialties={snapshot.medicalSpecialties}
          treatmentOptions={treatmentOptions}
          onOpenChange={(open) => {
            if (!open) generation.current += 1
            setDialogOpen(open)
          }}
          onEditorPresenceChange={onEditorPresenceChange}
          onNavigationRequestChange={onNavigationRequestChange}
          onSave={saveDoctor}
          open
        />
      ) : null}
    </>
  )
}
