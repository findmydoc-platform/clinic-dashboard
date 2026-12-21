"use client"

import { useCallback, useRef, useState, type ReactNode } from "react"
import type { EditorDepartureRequest, ProtectedEditorWork } from "@/lib/editor-departure"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { AlertDialog } from "@/components/ui/alert-dialog"
import { AddressDialog } from "./components/molecules/AddressDialog"
import { ClinicGalleryManagerDialog } from "./components/organisms/ClinicGalleryManagerDialog"
import { OpeningHoursDialog } from "./components/molecules/OpeningHoursDialog"
import { VisitInformationDialog } from "./components/molecules/VisitInformationDialog"
import {
  ClinicProfileScreen,
  type ClinicProfileScreenActions,
} from "./components/organisms/ClinicProfileScreen"
import { PublishReviewDialog } from "./components/organisms/PublishReviewDialog"
import { TreatmentDialog } from "./components/organisms/TreatmentDialog"
import { useClinicGalleryController } from "./hooks/useClinicGalleryController"
import { useClinicProfileSourceController } from "./hooks/useClinicProfileSourceController"
import { useClinicTreatmentsController } from "./hooks/useClinicTreatmentsController"
import type { ClinicGalleryCommands } from "./model/clinic-gallery-commands"
import type { ClinicGalleryLoadStatus, ClinicGallerySnapshot } from "./model/clinic-gallery"
import type { ClinicProfileFocusTarget } from "./model/clinic-profile"
import { resolveClinicProfileDraftInput } from "./model/clinic-profile-editing"
import type { ClinicProfileSnapshot } from "./model/clinic-profile-source"
import type { ClinicProfileSourceCommands } from "./model/clinic-profile-source-commands"
import type { ClinicTreatmentCommands } from "./model/clinic-treatment-commands"
import type { ClinicTreatmentsSnapshot } from "./model/clinic-treatment"
import { assignedDoctors, type DoctorDirectorySnapshot, type DoctorProfile } from "./model/doctor-profile"
import type { DoctorProfileCommands } from "./model/doctor-profile-commands"
import {
  isClinicProfileManagementInteractive,
  isClinicProfileManagementVisible,
  type ClinicProfileManagementAccess,
} from "./model/clinic-profile-management"

export type ClinicProfileProps = Readonly<{
  galleryCommands: ClinicGalleryCommands
  galleryManagement: ClinicProfileManagementAccess
  galleryStatus: ClinicGalleryLoadStatus
  gallerySnapshot?: ClinicGallerySnapshot
  doctorContextNavigation?: ReactNode
  doctorCommands: DoctorProfileCommands
  doctorDirectory: DoctorDirectorySnapshot
  doctorManagement: ClinicProfileManagementAccess
  focusTarget?: ClinicProfileFocusTarget
  initialDialog?: "treatment"
  onFocusHandled: () => void
  onGallerySaved?: (snapshot: ClinicGallerySnapshot) => void
  onNavigationRequestChange?: (request: EditorDepartureRequest | null) => void
  onGalleryNavigationRequestChange?: (request?: (continuation: () => void) => void) => void
  onPairApplied?: () => void
  onDoctorsChange?: (doctors: readonly DoctorProfile[]) => void
  onSourceProfileChanged?: (snapshot: ClinicProfileSnapshot) => void
  onTreatmentMissing?: () => void
  onTreatmentSaved?: (snapshot: ClinicTreatmentsSnapshot) => void
  sourceProfileManagement: ClinicProfileManagementAccess
  sourceCommands: ClinicProfileSourceCommands
  sourceSnapshot?: ClinicProfileSnapshot
  treatmentContextNavigation?: ReactNode
  treatmentCommands: ClinicTreatmentCommands
  treatmentManagement: ClinicProfileManagementAccess
  treatmentSnapshot: ClinicTreatmentsSnapshot
}>

export function ClinicProfile({
  galleryCommands,
  galleryManagement,
  galleryStatus,
  gallerySnapshot,
  doctorContextNavigation,
  doctorCommands,
  doctorDirectory,
  doctorManagement,
  focusTarget,
  initialDialog,
  onFocusHandled,
  onGallerySaved,
  onGalleryNavigationRequestChange,
  onNavigationRequestChange,
  onPairApplied,
  onDoctorsChange,
  onSourceProfileChanged,
  onTreatmentMissing,
  onTreatmentSaved,
  sourceProfileManagement,
  sourceCommands,
  sourceSnapshot,
  treatmentCommands,
  treatmentContextNavigation,
  treatmentManagement,
  treatmentSnapshot,
}: ClinicProfileProps) {
  const doctorNavigation = useRef<EditorDepartureRequest | null>(null)
  const galleryTriggerRef = useRef<HTMLButtonElement>(null)
  const dialogNavigation = useRef<EditorDepartureRequest | null>(null)
  const setDialogNavigation = useCallback((request: EditorDepartureRequest | null) => {
    dialogNavigation.current = request
  }, [])
  const setDoctorNavigation = useCallback((request: EditorDepartureRequest | null) => {
    doctorNavigation.current = request
  }, [])
  const [isDoctorEditorOpen, setIsDoctorEditorOpen] = useState(false)
  const [navigationNotice, setNavigationNotice] = useState("")
  const handleDoctorEditorPresenceChange = useCallback((isOpen: boolean) => {
    setIsDoctorEditorOpen(isOpen)
    setNavigationNotice("")
  }, [])
  const handleGallerySaved = useCallback(
    (snapshot: ClinicGallerySnapshot) => {
      onGallerySaved?.(snapshot)
      toast.success("Gallery saved.")
    },
    [onGallerySaved],
  )
  const treatmentController = useClinicTreatmentsController({
    commands: treatmentCommands,
    initialDialog,
    initialSnapshot: treatmentSnapshot,
    management: treatmentManagement,
    onSaved: onTreatmentSaved,
  })
  const galleryController = useClinicGalleryController({
    commands: galleryCommands,
    initialSnapshot: gallerySnapshot,
    management: galleryManagement,
    onSaved: handleGallerySaved,
  })
  const source = useClinicProfileSourceController({
    commands: sourceCommands,
    initialSnapshot: sourceSnapshot,
    onSnapshotChanged: onSourceProfileChanged,
  })
  const { actions: sourceActions, model: sourceModel } = source
  const requestSourceNavigation = sourceActions.requestNavigation
  const { attachGalleryWorkspace } = galleryController
  const { protectProfileChanges } = source
  const hasBlockingDialog =
    treatmentController.model.dialogOpen || treatmentController.model.isBusy || Boolean(sourceModel.dialog)
  const requestNavigation = useCallback(
    (continuation: () => void, onCancel?: () => void, intent?: Parameters<EditorDepartureRequest>[2]) => {
      if (intent === "access-loss") {
        const work: ProtectedEditorWork[] = []
        for (const request of [requestSourceNavigation, doctorNavigation.current, dialogNavigation.current]) {
          const captured = request?.(() => {}, undefined, intent)
          if (captured) work.push(captured)
        }
        if (!work.length) return
        return {
          draft: work.map(({ draft }) => draft),
          discard: async () => {
            for (const item of work) await item.discard()
          },
        }
      }
      const continueAfterSource = () => {
        const doctor = doctorNavigation.current
        if (doctor) doctor(continuation, onCancel)
        else continuation()
      }
      if (treatmentController.model.dialogOpen && dialogNavigation.current) {
        dialogNavigation.current(
          () => requestSourceNavigation(continueAfterSource, onCancel),
          onCancel,
          intent,
        )
        return
      }
      if (hasBlockingDialog) {
        setNavigationNotice("Save or close the current editor before continuing.")
        onCancel?.()
        return
      }
      setNavigationNotice("")
      requestSourceNavigation(continueAfterSource, onCancel)
    },
    [hasBlockingDialog, requestSourceNavigation, treatmentController.model.dialogOpen],
  )
  const registerProfileWorkspace = useCallback(
    (workspace: HTMLDivElement | null) => {
      if (!workspace) return
      const releaseGallery = attachGalleryWorkspace(workspace)
      const releaseProfile = protectProfileChanges(workspace)
      const galleryOpen = galleryController.model.open
      const hasEditor =
        hasBlockingDialog ||
        isDoctorEditorOpen ||
        sourceModel.mode !== "view" ||
        sourceModel.operation !== "idle" ||
        galleryOpen
      onNavigationRequestChange?.(hasEditor ? requestNavigation : null)
      onGalleryNavigationRequestChange?.(
        galleryOpen ? galleryController.actions.requestNavigation : undefined,
      )
      return () => {
        releaseGallery?.()
        releaseProfile?.()
        onGalleryNavigationRequestChange?.(undefined)
        onNavigationRequestChange?.(null)
      }
    },
    [
      galleryController.actions.requestNavigation,
      attachGalleryWorkspace,
      galleryController.model.open,
      hasBlockingDialog,
      isDoctorEditorOpen,
      onGalleryNavigationRequestChange,
      onNavigationRequestChange,
      requestNavigation,
      protectProfileChanges,
      sourceModel.mode,
      sourceModel.operation,
    ],
  )
  const openGallery = galleryController.actions.openGallery
  const openTreatmentCreate = treatmentController.actions.openCreate
  const requestProfileReview = sourceActions.requestReview
  const setProfileDialog = sourceActions.setDialog
  const setProfileMode = sourceActions.setMode
  const startProfileEditing = sourceActions.startEditing
  const effectiveGalleryStatus = galleryController.model.snapshot ? "ready" : galleryStatus
  const publishedGalleryItems =
    galleryController.model.snapshot?.items.filter((item) => item.status === "published") ?? []
  const isSavingFromLeaveDialog = sourceModel.confirmation === "leave" && sourceModel.operation === "saving"

  const sourceDisplayFields =
    (sourceModel.mode === "edit" || sourceModel.mode === "conflict") &&
    sourceModel.workingDraft &&
    sourceModel.snapshot
      ? resolveClinicProfileDraftInput(sourceModel.workingDraft, sourceModel.snapshot.availableCities)
      : sourceModel.published
  const treatments = treatmentController.model

  const completedTarget = useRef<ClinicProfileFocusTarget | undefined>(undefined)
  const focusProfileEditor = useCallback(
    (surface: HTMLDivElement | null) => {
      if (!surface) return
      if (!focusTarget) {
        completedTarget.current = undefined
        return
      }
      if (completedTarget.current === focusTarget) return
      const finishDestination = () => {
        completedTarget.current = focusTarget
        onFocusHandled()
      }

      switch (focusTarget) {
        case "conflict":
          return
        case "basic-information":
        case "languages":
          if (!isClinicProfileManagementInteractive(sourceProfileManagement) || !sourceModel.snapshot) {
            return
          }
          if (sourceModel.mode === "view") startProfileEditing()
          if (sourceModel.mode === "review") setProfileMode("edit")
          return
        case "address":
        case "opening-hours": {
          if (!isClinicProfileManagementInteractive(sourceProfileManagement) || !sourceModel.snapshot) {
            return
          }
          if (sourceModel.mode === "view") {
            startProfileEditing()
            return
          }
          if (sourceModel.mode === "review") {
            setProfileMode("edit")
            return
          }
          if (sourceModel.mode !== "edit") return
          setProfileDialog(focusTarget === "address" ? "address" : "hours")
          finishDestination()
          return
        }
        case "gallery":
          if (!isClinicProfileManagementVisible(galleryManagement)) return
          openGallery()
          finishDestination()
          return
        case "treatments":
          if (
            !isClinicProfileManagementInteractive(treatmentManagement) ||
            treatments.snapshot.status !== "ready"
          ) {
            return
          }
          openTreatmentCreate()
          finishDestination()
          return
        case "review-publish":
          if (!isClinicProfileManagementInteractive(sourceProfileManagement) || !sourceModel.snapshot) {
            return
          }
          if (sourceModel.mode === "review") {
            finishDestination()
            return
          }
          if (sourceModel.mode !== "conflict") requestProfileReview()
          return
        default: {
          const unreachableTarget: never = focusTarget
          throw new Error(`Unknown clinic profile focus target: ${unreachableTarget}`)
        }
      }
    },
    [
      focusTarget,
      galleryManagement,
      onFocusHandled,
      openGallery,
      openTreatmentCreate,
      requestProfileReview,
      setProfileDialog,
      setProfileMode,
      sourceModel.mode,
      sourceModel.snapshot,
      sourceProfileManagement,
      startProfileEditing,
      treatmentManagement,
      treatments.snapshot.status,
    ],
  )

  const attachProfileWorkspace = useCallback(
    (workspace: HTMLDivElement | null) => {
      const unregister = registerProfileWorkspace(workspace)
      focusProfileEditor(workspace)
      return unregister
    },
    [registerProfileWorkspace, focusProfileEditor],
  )

  const screenActions: ClinicProfileScreenActions = {
    onAddressEdit: () => sourceActions.setDialog("address"),
    onDescriptionChange: sourceActions.changeDescription,
    onPairApplied,
    onDoctorsChange: (doctors) => onDoctorsChange?.(doctors),
    onFocusHandled,
    onGalleryOpen: galleryController.actions.openGallery,
    onLanguagesChange: sourceActions.changeLanguages,
    onNameChange: sourceActions.changeName,
    onOpeningHoursEdit: () => sourceActions.setDialog("hours"),
    onVisitEdit: () => sourceActions.setDialog("visit"),
    onProfileCancel: sourceActions.requestCancel,
    onProfileEdit: sourceActions.startEditing,
    onProfileReview: sourceActions.requestReview,
    onProfileSave: () => void sourceActions.saveDraft(),
    onSourceDiscard: () =>
      sourceActions.setConfirmation(sourceModel.mode === "conflict" ? "reload" : "discard"),
    onTreatmentCreate: treatmentController.actions.openCreate,
    onTreatmentOpen: treatmentController.actions.openOffering,
    onTreatmentRetry: treatmentController.actions.reload,
  }

  return (
    <div ref={attachProfileWorkspace} className="contents">
      {!galleryController.model.open ? (
        <ClinicProfileScreen
          doctorContextNavigation={doctorContextNavigation}
          actions={screenActions}
          galleryTriggerRef={galleryTriggerRef}
          navigationNotice={navigationNotice}
          onDoctorEditorPresenceChange={handleDoctorEditorPresenceChange}
          onDoctorNavigationRequestChange={setDoctorNavigation}
          model={{
            doctorCommands,
            doctorDirectory,
            doctorManagement,
            focusTarget,
            gallery: publishedGalleryItems.slice(0, 5).map((item, index) => ({
              alt: item.alt,
              id: item.id,
              isCover: index === 0,
              src: item.thumbnailUrl ?? item.url,
            })),
            galleryStatus: effectiveGalleryStatus,
            galleryTotal: publishedGalleryItems.length,
            sourceProfileManagement,
            source: {
              changeSet: sourceModel.changeSet,
              displayFields: sourceDisplayFields,
              hasSavedChanges: sourceModel.hasSavedChanges,
              hasSavedDraft: Boolean(sourceModel.snapshot?.draft),
              isDirty: sourceModel.isDirty,
              mode: sourceModel.mode,
              operation: sourceModel.operation,
              snapshot: sourceModel.snapshot,
              statusMessage: sourceModel.statusMessage,
              validationErrors: sourceModel.validationErrors,
              workingDraft: sourceModel.workingDraft,
            },
            treatmentManagement,
            treatmentSnapshot: treatments.snapshot,
            treatmentStatusMessage: treatments.statusMessage,
            treatmentsBusy: treatments.isBusy,
          }}
        />
      ) : null}

      {sourceModel.dialog === "address" && sourceModel.workingDraft && sourceModel.snapshot ? (
        <AddressDialog
          onNavigationRequestChange={setDialogNavigation}
          navigationNotice={navigationNotice}
          address={sourceModel.workingDraft.address}
          cities={sourceModel.snapshot.availableCities}
          errors={sourceModel.validationErrors}
          onOpenChange={(open) => {
            if (!open) setNavigationNotice("")
            sourceActions.setDialog(open ? "address" : null)
          }}
          onSave={sourceActions.saveAddress}
          open
        />
      ) : null}
      {sourceModel.dialog === "hours" && sourceModel.workingDraft ? (
        <OpeningHoursDialog
          onNavigationRequestChange={setDialogNavigation}
          navigationNotice={navigationNotice}
          entries={sourceModel.workingDraft.openingHours}
          errors={sourceModel.validationErrors}
          onOpenChange={(open) => {
            if (!open) setNavigationNotice("")
            sourceActions.setDialog(open ? "hours" : null)
          }}
          onSave={sourceActions.saveOpeningHours}
          open
        />
      ) : null}
      {sourceModel.dialog === "visit" && sourceModel.workingDraft ? (
        <VisitInformationDialog
          navigationNotice={navigationNotice}
          onNavigationRequestChange={setDialogNavigation}
          onOpenChange={(open) => {
            if (!open) setNavigationNotice("")
            sourceActions.setDialog(open ? "visit" : null)
          }}
          onSave={sourceActions.saveVisitInformation}
          open
          visitInformation={sourceModel.workingDraft.visitInformation}
        />
      ) : null}

      <ClinicGalleryManagerDialog controller={galleryController} triggerRef={galleryTriggerRef} />
      {treatments.dialogOpen &&
      isClinicProfileManagementVisible(treatmentManagement) &&
      (treatments.selectedOffering || isClinicProfileManagementInteractive(treatmentManagement)) ? (
        <TreatmentDialog
          onNavigationRequestChange={setDialogNavigation}
          availableTreatments={treatments.availableTreatments}
          onPairApplied={onPairApplied}
          onChangePair={doctorCommands.changePair}
          initialTreatment={treatments.selectedOffering}
          assignedDoctors={
            treatments.selectedOffering
              ? assignedDoctors(doctorDirectory, treatments.selectedOffering.id)
              : undefined
          }
          isBusy={treatments.isBusy}
          isReadOnly={!isClinicProfileManagementInteractive(treatmentManagement)}
          message={treatments.dialogMessage}
          navigationNotice={navigationNotice}
          onOpenChange={(open) => {
            if (!open) setNavigationNotice("")
            treatmentController.actions.setDialogOpen(open)
          }}
          contextNavigation={treatmentContextNavigation}
          onSave={(input) => treatmentController.actions.save(input, false)}
          onTreatmentMissing={onTreatmentMissing}
          open
        />
      ) : null}

      {sourceModel.mode === "review" && sourceModel.changeSet ? (
        <PublishReviewDialog
          changeSet={sourceModel.changeSet}
          errors={sourceModel.validationErrors}
          isResolvingOutcome={sourceModel.operation === "loading"}
          isPublishing={sourceModel.operation === "publishing"}
          onBack={() => sourceActions.setMode("edit")}
          onPublish={sourceActions.publishDraft}
          onResolveOutcome={sourceActions.resolvePublishOutcome}
          open
          outcomeUnresolved={sourceModel.publishOutcomeUnresolved}
          statusMessage={sourceModel.statusMessage}
        />
      ) : null}

      <AlertDialog
        actions={
          <>
            <Button
              disabled={isSavingFromLeaveDialog}
              onClick={() => sourceActions.setConfirmation(null)}
              variant="outline"
            >
              Keep editing
            </Button>
            <Button
              disabled={isSavingFromLeaveDialog}
              onClick={sourceActions.leaveWithoutSaving}
              variant="destructive"
            >
              Leave without saving
            </Button>
            <Button disabled={isSavingFromLeaveDialog} onClick={() => void sourceActions.saveDraft(true)}>
              {isSavingFromLeaveDialog ? "Saving…" : "Save draft and leave"}
            </Button>
          </>
        }
        description={
          <span className="grid gap-3">
            <span>You have local changes that have not been saved as a draft.</span>
            {sourceModel.confirmation === "leave" && sourceModel.statusMessage ? (
              <span
                className="border-l-4 border-[var(--warning)] bg-[color-mix(in_srgb,var(--warning)_28%,var(--background))] px-3 py-2 text-[var(--secondary)]"
                role="alert"
              >
                {sourceModel.statusMessage}
              </span>
            ) : null}
          </span>
        }
        onOpenChange={(open) => {
          if (!open && !isSavingFromLeaveDialog) sourceActions.setConfirmation(null)
        }}
        open={sourceModel.confirmation === "leave"}
        title="Leave profile editing?"
      />
      <AlertDialog
        actions={
          <>
            <Button onClick={() => sourceActions.setConfirmation(null)} variant="outline">
              Keep draft
            </Button>
            <Button onClick={sourceActions.discardDraft} variant="destructive">
              Discard draft
            </Button>
          </>
        }
        description="This permanently removes the saved draft. The published profile remains unchanged."
        onOpenChange={(open) => {
          if (!open) sourceActions.setConfirmation(null)
        }}
        open={sourceModel.confirmation === "discard"}
        title="Discard saved draft?"
      />
      <AlertDialog
        actions={
          <>
            <Button onClick={() => sourceActions.setConfirmation(null)} variant="outline">
              Keep local values
            </Button>
            <Button onClick={sourceActions.reloadLatest} variant="destructive">
              Reload latest
            </Button>
          </>
        }
        description="Reloading replaces the local values shown here with the latest saved profile and draft."
        onOpenChange={(open) => {
          if (!open) sourceActions.setConfirmation(null)
        }}
        open={sourceModel.confirmation === "reload"}
        title="Replace local values?"
      />
    </div>
  )
}
