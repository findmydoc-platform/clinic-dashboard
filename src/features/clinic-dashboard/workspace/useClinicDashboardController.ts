"use client"

import { useCallback, useReducer, useState } from "react"
import type { ClinicProfileFocusTarget } from "@/features/clinic-dashboard/clinic-profile/public"
import type { DashboardProfileTask } from "@/features/clinic-dashboard/dashboard/public"
import type { ClinicDashboardPrototypeMode } from "@/features/clinic-dashboard/prototype/public"
import type { ReviewFocusTarget } from "@/features/clinic-dashboard/reviews/public"
import { clinicDashboardLocationSelectionReducer, type ClinicDashboardLocationId } from "./model/locations"
import type { ClinicDashboardSection } from "./model/workspace"

type UseClinicDashboardControllerOptions = Readonly<{
  externalNavigation?: Readonly<{ requestId: string; section: ClinicDashboardSection }>
  initialNotificationsOpen: boolean
  initialLocationId: ClinicDashboardLocationId
  initialProfileTask?: DashboardProfileTask
  initialSection: ClinicDashboardSection
  prototypeMode: ClinicDashboardPrototypeMode
}>

export function useClinicDashboardController({
  externalNavigation,
  initialNotificationsOpen,
  initialLocationId,
  initialProfileTask,
  initialSection,
  prototypeMode,
}: UseClinicDashboardControllerOptions) {
  const [activeSection, setActiveSection] = useState(externalNavigation?.section ?? initialSection)
  const [shownRequest, setShownRequest] = useState(externalNavigation?.requestId)
  if (externalNavigation && externalNavigation.requestId !== shownRequest) {
    setShownRequest(externalNavigation.requestId)
    setActiveSection(externalNavigation.section)
  }
  const [selectedLocationId, dispatchLocationSelection] = useReducer(
    clinicDashboardLocationSelectionReducer,
    initialLocationId,
  )
  const [locationAnnouncement, setLocationAnnouncement] = useState("")
  const [locationChangeCount, setLocationChangeCount] = useState(0)
  const [notificationsOpen, setNotificationsOpen] = useState(initialNotificationsOpen)
  const [prototypeModeOverride, setPrototypeModeOverride] = useState<ClinicDashboardPrototypeMode>()
  const [profileTaskDialog, setProfileTaskDialog] = useState<
    Readonly<{
      open: boolean
      sourceTask?: DashboardProfileTask
      task?: DashboardProfileTask
    }>
  >({ open: false })
  const [profileFocusTarget, setProfileFocusTarget] = useState<ClinicProfileFocusTarget>()
  const [messageFocusTarget, setMessageFocusTarget] = useState<"heading">()
  const [reviewFocusTarget, setReviewFocusTarget] = useState<ReviewFocusTarget>()
  const [supportOpen, setSupportOpen] = useState(false)

  const activePrototypeMode = prototypeModeOverride ?? prototypeMode

  const profileTaskDialogMatchesSource = profileTaskDialog.sourceTask === initialProfileTask
  const selectedProfileTask = profileTaskDialogMatchesSource
    ? (profileTaskDialog.task ?? initialProfileTask)
    : initialProfileTask
  const profileTaskOpen =
    profileTaskDialog.open && profileTaskDialogMatchesSource && selectedProfileTask !== undefined

  const navigate = useCallback((section: ClinicDashboardSection) => {
    setActiveSection(section)
  }, [])

  const navigateToProfileTarget = useCallback((destination: ClinicProfileFocusTarget) => {
    setProfileTaskDialog((current) => ({ ...current, open: false }))
    setProfileFocusTarget(destination)
    setActiveSection("profile")
  }, [])

  const navigateToReviews = useCallback(() => {
    setReviewFocusTarget({ kind: "heading" })
    setActiveSection("reviews")
  }, [])

  const navigateToPublishedReviews = useCallback(() => {
    setReviewFocusTarget({ kind: "published" })
    setActiveSection("reviews")
  }, [])

  const openProfileTask = useCallback(
    (task: DashboardProfileTask) => {
      setProfileTaskDialog({ open: true, sourceTask: initialProfileTask, task })
    },
    [initialProfileTask],
  )

  const setProfileTaskOpen = useCallback(
    (open: boolean) => {
      setProfileTaskDialog((current) =>
        open
          ? { open: true, sourceTask: initialProfileTask, task: selectedProfileTask }
          : { ...current, open: false },
      )
    },
    [initialProfileTask, selectedProfileTask],
  )

  const openSupport = useCallback(() => setSupportOpen(true), [])

  const selectLocation = useCallback((locationId: ClinicDashboardLocationId, locationName: string) => {
    dispatchLocationSelection({ locationId, type: "location-selected" })
    setLocationAnnouncement(`Location changed to ${locationName}.`)
    setLocationChangeCount((count) => count + 1)
    setProfileTaskDialog({ open: false })
    setProfileFocusTarget(undefined)
    setMessageFocusTarget(undefined)
    setReviewFocusTarget(undefined)
    setSupportOpen(false)
  }, [])

  const clearProfileFocusRequest = useCallback(() => {
    setProfileFocusTarget(undefined)
  }, [])

  const clearMessageFocusRequest = useCallback(() => {
    setMessageFocusTarget(undefined)
  }, [])

  const clearReviewFocusRequest = useCallback(() => {
    setReviewFocusTarget(undefined)
  }, [])

  const setShowFullInterface = useCallback((show: boolean) => {
    const nextPrototypeMode: ClinicDashboardPrototypeMode = show ? "visual-reference" : "presentation"
    if (!show) setNotificationsOpen(false)

    setPrototypeModeOverride(nextPrototypeMode)
  }, [])

  return {
    actions: {
      clearProfileFocusRequest,
      clearMessageFocusRequest,
      clearReviewFocusRequest,
      navigate,
      navigateToProfileTarget,
      navigateToReviews,
      navigateToPublishedReviews,
      openProfileTask,
      openSupport,
      selectLocation,
      setNotificationsOpen,
      setProfileTaskOpen,
      setShowFullInterface,
      setSupportOpen,
    },
    model: {
      activeSection,
      activePrototypeMode,
      locationAnnouncement,
      locationChangeCount,
      messageFocusTarget,
      notificationsOpen,
      profileFocusTarget,
      profileTaskOpen,
      reviewFocusTarget,
      selectedLocationId,
      selectedProfileTask,
      supportOpen,
    },
  } as const
}
