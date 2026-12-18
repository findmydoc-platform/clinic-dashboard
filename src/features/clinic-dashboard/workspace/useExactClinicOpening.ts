"use client"

import { useCallback, useState, useSyncExternalStore } from "react"
import { createClinicDashboardExactTargetPath } from "@/features/clinic-dashboard/auth/public"
import type {
  NotificationDestinationOpen,
  NotificationOpeningOutcome,
  NotificationOpeningRequest,
} from "@/features/clinic-dashboard/notifications/public"

type Options = Readonly<{
  principalId: string
  clinicId: string
  authorizedClinics?: readonly Readonly<{ id: string }>[]
  requestDeparture: (
    intent: "destination" | "context-change",
    proceed: () => void,
    cancel: () => void,
  ) => void
  navigate: (path: string) => void
}>
type DisplayResult = Readonly<{
  requestId: string
  kind: "inquiry" | "review"
  recordId: string
  status: NotificationOpeningOutcome
}>
type Pending = {
  request: NotificationOpeningRequest
  principalId: string
  generation: number
  accepted: boolean
  finish: (outcome: NotificationOpeningOutcome) => void
}

const noOpenRequest = () => undefined

function createClinicOpeningStore(initial: Pick<Options, "principalId" | "clinicId">) {
  let generation = 0
  let pending: Pending | undefined
  let owner = initial
  let request: NotificationOpeningRequest | undefined
  let listener: (() => void) | undefined
  const getSnapshot = () => request

  function setRequest(value: NotificationOpeningRequest | undefined) {
    request = value
    listener?.()
  }
  function cancel() {
    generation += 1
    pending?.finish("cancelled")
    setRequest(undefined)
  }
  function trackClinic(
    principalId: string,
    clinicId: string,
    authorizedClinics: Options["authorizedClinics"],
    onChange: () => void,
  ) {
    listener = onChange
    const changed = owner.principalId !== principalId || owner.clinicId !== clinicId
    owner = { principalId, clinicId }
    const current = pending
    if (
      current &&
      (current.principalId !== principalId ||
        (changed && (!current.accepted || current.request.clinicId !== clinicId)) ||
        (authorizedClinics && !authorizedClinics.some((clinic) => clinic.id === current.request.clinicId)))
    )
      cancel()
    return () => {
      if (listener !== onChange) return
      listener = undefined
      queueMicrotask(() => {
        if (!listener) cancel()
      })
    }
  }

  function open(
    next: NotificationOpeningRequest,
    signal: AbortSignal,
    { principalId, authorizedClinics, requestDeparture, navigate }: Options,
  ): ReturnType<NotificationDestinationOpen> {
    cancel()
    if (signal.aborted) return Promise.resolve("cancelled")
    const destination = next.destination
    const path = createClinicDashboardExactTargetPath({
      clinicId: next.clinicId,
      kind: destination.kind,
      recordId: destination.kind === "inquiry" ? destination.inquiryId : destination.reviewId,
    })
    if (!path || (authorizedClinics && !authorizedClinics.some((clinic) => clinic.id === next.clinicId)))
      return Promise.resolve("unavailable")
    return new Promise((resolve) => {
      const current: Pending = {
        request: next,
        principalId,
        generation: generation,
        accepted: false,
        finish: (outcome) => {
          signal.removeEventListener("abort", aborted)
          if (pending === current) {
            pending = undefined
            if (outcome === "cancelled") setRequest(undefined)
          }
          resolve(outcome)
        },
      }
      const aborted = () => current.finish("cancelled")
      pending = current
      signal.addEventListener("abort", aborted, { once: true })
      requestDeparture(
        next.clinicId === owner.clinicId ? "destination" : "context-change",
        () => {
          if (
            pending !== current ||
            signal.aborted ||
            current.generation !== generation ||
            owner.principalId !== principalId
          )
            return
          current.accepted = true
          setRequest(next)
          navigate(path)
        },
        () => current.finish("cancelled"),
      )
    })
  }
  function complete(result: DisplayResult) {
    const current = pending
    if (
      !current ||
      !current.accepted ||
      current.generation !== generation ||
      current.principalId !== owner.principalId ||
      current.request.clinicId !== owner.clinicId ||
      current.request.requestId !== result.requestId
    )
      return
    const destination = current.request.destination
    const recordId = destination.kind === "inquiry" ? destination.inquiryId : destination.reviewId
    if (destination.kind !== result.kind || recordId !== result.recordId) return
    current.finish(result.status)
  }
  return { open, complete, cancel, trackClinic, getSnapshot }
}

export function useExactClinicOpening(options: Options) {
  const { principalId, clinicId, authorizedClinics, requestDeparture, navigate } = options
  const [store] = useState(() => createClinicOpeningStore({ principalId, clinicId }))
  const subscribe = useCallback(
    (onChange: () => void) => store.trackClinic(principalId, clinicId, authorizedClinics, onChange),
    [store, principalId, clinicId, authorizedClinics],
  )
  const request = useSyncExternalStore(subscribe, store.getSnapshot, noOpenRequest)
  const open = useCallback<NotificationDestinationOpen>(
    (next, signal) =>
      store.open(next, signal, { principalId, clinicId, authorizedClinics, requestDeparture, navigate }),
    [store, principalId, clinicId, authorizedClinics, requestDeparture, navigate],
  )
  return {
    open,
    complete: store.complete,
    cancel: store.cancel,
    request: request?.clinicId === clinicId ? request : undefined,
  }
}
