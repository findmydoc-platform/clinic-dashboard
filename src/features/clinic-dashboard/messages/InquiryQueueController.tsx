"use client"

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react"
import type { EditorDepartureIntent, EditorDepartureRequest } from "@/lib/editor-departure"
import { AlertDialog } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { reauthenticateClinicDashboardSession } from "@/features/clinic-dashboard/auth/public"
import { createInquiryWorkspaceApiCommands } from "./browser/inquiry-status-api"
import { InquiryQueueScreen } from "./components/organisms/InquiryQueueScreen"
import { useInquiryQueueController } from "./hooks/useInquiryQueueController"
import type { InquiryWorkspaceCommands } from "./model/inquiry-status-commands"
import type { PatientInquiryQueueSnapshot } from "./model/inquiries"

import type {
  InquiryOpeningRequest,
  InquiryOpeningResult,
  InquiryListEntryRequest,
} from "./model/inquiry-opening"

export type InquiryQueueProps = Readonly<{
  listEntryRequest?: InquiryListEntryRequest
  openingRequest?: InquiryOpeningRequest
  onOpeningResult?: (result: InquiryOpeningResult) => void
  clinicId: string
  commands?: InquiryWorkspaceCommands
  focusHeading?: boolean
  focusInquiryId?: string
  isActive: boolean
  onFocusHandled?: () => void
  onNavigationRequestChange?: (request: EditorDepartureRequest | null) => void
  onDraftPresenceChange?: (hasUnsavedDrafts: boolean) => void
  onSessionLost?: (inquiryId?: string) => void
  onAccessLost?: () => void
  onUnreadCountChange?: (unreadCount: number) => void
  snapshot: PatientInquiryQueueSnapshot
}>

export function InquiryQueue({
  commands,
  clinicId,
  listEntryRequest,
  openingRequest,
  onOpeningResult,
  focusHeading,
  focusInquiryId,
  isActive,
  onFocusHandled,
  onDraftPresenceChange,
  onNavigationRequestChange,
  onSessionLost,
  onAccessLost,
  onUnreadCountChange,
  snapshot,
}: InquiryQueueProps) {
  const liveCommands = useMemo(() => createInquiryWorkspaceApiCommands(clinicId), [clinicId])
  const controller = useInquiryQueueController({
    clinicId,
    commands: commands ?? liveCommands,
    isActive,
    onSessionLost,
    onAccessLost,
    reauthenticateSession: reauthenticateClinicDashboardSession,
    snapshot,
  })
  const [focusedListEntry, setFocusedListEntry] = useState<string>()
  const handledListEntry = useRef<string | undefined>(undefined)
  const enterOpenInventory = controller.enterOpenInventory
  useLayoutEffect(() => {
    if (!listEntryRequest || handledListEntry.current === listEntryRequest.requestId) return
    handledListEntry.current = listEntryRequest.requestId
    enterOpenInventory()
  }, [listEntryRequest, enterOpenInventory])
  const [departureOpen, setDepartureOpen] = useState(false)
  const focusDepartureCancel = useCallback(
    (button: HTMLButtonElement | null) => {
      if (!button || !departureOpen) return
      const frame = requestAnimationFrame(() => button.focus())
      return () => cancelAnimationFrame(frame)
    },
    [departureOpen],
  )
  const pendingDeparture = useRef<{ continuation: () => void; onCancel?: () => void } | undefined>(undefined)
  const cancelDeparture = useCallback(() => {
    const pending = pendingDeparture.current
    pendingDeparture.current = undefined
    setDepartureOpen(false)
    pending?.onCancel?.()
  }, [])
  const protectUnfinishedWork = controller.protectUnfinishedWork
  const requestNavigation = useCallback(
    (continuation: () => void, onCancel?: () => void, intent?: EditorDepartureIntent) => {
      if (intent === "access-loss") return protectUnfinishedWork()
      cancelDeparture()
      if (!controller.model.hasUnsavedDrafts) {
        continuation()
        return
      }
      if (intent !== "context-change") {
        if (
          window.confirm(
            "Open this destination? Your unsent replies, internal notes and attachments will be kept.",
          )
        )
          continuation()
        else onCancel?.()
        return
      }
      pendingDeparture.current = { continuation, onCancel }
      setDepartureOpen(true)
    },
    [cancelDeparture, controller.model.hasUnsavedDrafts, protectUnfinishedWork],
  )
  const { mountInquiryWorkspace, observeInquiryList, observeInquiryDetail, openInquiry } = controller
  const bindInquiryWorkspace = useCallback(
    (workspace: HTMLDivElement | null) => {
      if (!workspace) return
      const detachWorkspace = mountInquiryWorkspace(workspace)
      onNavigationRequestChange?.(requestNavigation)
      return () => {
        detachWorkspace?.()
        onNavigationRequestChange?.(null)
        queueMicrotask(() => {
          if (workspace.isConnected) return
          pendingDeparture.current?.onCancel?.()
          pendingDeparture.current = undefined
        })
      }
    },
    [mountInquiryWorkspace, onNavigationRequestChange, requestNavigation],
  )
  const discardAndContinue = () => {
    if (!controller.discardUnfinishedWork()) return
    const pending = pendingDeparture.current
    pendingDeparture.current = undefined
    setDepartureOpen(false)
    pending?.continuation()
  }
  const [loadedOpening, setLoadedOpening] = useState<InquiryOpeningRequest>()
  const openingGenerationRef = useRef(0)
  const handledTarget = useRef<string | undefined>(undefined)
  const showRequestedInquiry = useCallback(
    (destination: HTMLDivElement | null) => {
      if (!destination) return
      if (!focusInquiryId) handledTarget.current = undefined
      if (!openingRequest || !isActive) {
        if (focusInquiryId && handledTarget.current !== focusInquiryId) {
          handledTarget.current = focusInquiryId
          void openInquiry(focusInquiryId)
        }
        return
      }
      const generation = ++openingGenerationRef.current
      if (openingRequest.clinicId && openingRequest.clinicId !== clinicId) {
        onOpeningResult?.({ ...openingRequest, status: "unavailable" })
        return
      }

      void openInquiry(openingRequest.inquiryId)
        .then((loaded) => {
          if (generation !== openingGenerationRef.current) return
          if (loaded) setLoadedOpening(openingRequest)
          else onOpeningResult?.({ ...openingRequest, status: "unavailable" })
        })
        .catch(() => {
          if (generation === openingGenerationRef.current) {
            onOpeningResult?.({ ...openingRequest, status: "unavailable" })
          }
        })
      return () => {
        openingGenerationRef.current += 1
      }
    },
    [openingRequest, isActive, onOpeningResult, clinicId, focusInquiryId, openInquiry],
  )

  const { hasUnsavedDrafts, totalUnreadCount } = controller.model
  const bindInquiryList = useCallback(
    (list: HTMLElement | null) => {
      if (!list) return
      const detachList = observeInquiryList(list)
      onDraftPresenceChange?.(hasUnsavedDrafts)
      onUnreadCountChange?.(totalUnreadCount)
      return () => {
        detachList?.()
        queueMicrotask(() => {
          if (!list.isConnected) onDraftPresenceChange?.(false)
        })
      }
    },
    [observeInquiryList, hasUnsavedDrafts, totalUnreadCount, onDraftPresenceChange, onUnreadCountChange],
  )

  return (
    <>
      <InquiryQueueScreen
        workspaceRef={bindInquiryWorkspace}
        listRef={bindInquiryList}
        destinationRef={showRequestedInquiry}
        detailRef={observeInquiryDetail}
        actions={controller.actions}
        focusHeading={
          focusHeading ||
          (isActive && Boolean(listEntryRequest && focusedListEntry !== listEntryRequest.requestId))
        }
        focusInquiryId={focusInquiryId}
        model={controller.model}
        onFocusHandled={() => {
          if (listEntryRequest) setFocusedListEntry(listEntryRequest.requestId)
          onFocusHandled?.()
        }}
        openingRequest={
          isActive && loadedOpening?.requestId === openingRequest?.requestId ? loadedOpening : undefined
        }
        onOpeningResult={onOpeningResult}
      />
      <AlertDialog
        open={departureOpen}
        onOpenChange={(open) => {
          if (!open) cancelDeparture()
        }}
        title="Leave unfinished inquiries?"
        description="Unsent replies, internal notes and pending attachments belong to the current clinic. Stay to finish them, or discard them before continuing."
        actions={
          <>
            <Button ref={focusDepartureCancel} onClick={cancelDeparture} variant="outline">
              Keep editing
            </Button>
            <Button onClick={discardAndContinue} variant="destructive">
              Discard and continue
            </Button>
          </>
        }
      />
    </>
  )
}
