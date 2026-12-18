"use client"

import { useCallback, useState, useSyncExternalStore } from "react"
import type {
  ClinicDashboardReporting,
  ClinicDashboardReportingLoadState,
  ClinicDashboardReportingPeriodDays,
} from "../model/clinic-dashboard-reporting"

export type ClinicDashboardReportingViewState =
  | Readonly<{
      periodDays: ClinicDashboardReportingPeriodDays
      reporting: ClinicDashboardReporting
      status: "ready"
    }>
  | Readonly<{
      periodDays: ClinicDashboardReportingPeriodDays
      status: "loading" | "temporarily-unavailable"
    }>

type UseClinicDashboardReportingControllerInput = Readonly<{
  initialReporting: ClinicDashboardReportingLoadState
  selectedPeriodDays?: ClinicDashboardReportingPeriodDays
  loadReporting: (
    periodDays: ClinicDashboardReportingPeriodDays,
  ) => Promise<ClinicDashboardReporting | undefined>
}>

function initialModel(
  initialReporting: ClinicDashboardReportingLoadState,
): ClinicDashboardReportingViewState {
  return initialReporting.status === "ready"
    ? {
        periodDays: initialReporting.reporting.period.days,
        reporting: initialReporting.reporting,
        status: "ready",
      }
    : { periodDays: 30, status: "temporarily-unavailable" }
}

type ReportingSelection = Readonly<{
  model: ClinicDashboardReportingViewState
  snapshotKey: string
}>

function createReportingReadStore(initial: ReportingSelection) {
  let snapshot = initial
  let requestId = 0
  const listeners = new Set<() => void>()

  function publish(value: ReportingSelection) {
    snapshot = value
    for (const listener of listeners) listener()
  }

  return {
    subscribe(onChange: () => void) {
      listeners.add(onChange)
      return () => {
        listeners.delete(onChange)
      }
    },
    getSnapshot: () => snapshot,
    getInitialSnapshot: () => initial,
    load(
      periodDays: ClinicDashboardReportingPeriodDays,
      snapshotKey: string,
      loadReporting: UseClinicDashboardReportingControllerInput["loadReporting"],
    ) {
      const currentRequest = ++requestId
      const previous = snapshot
      let settled = false
      publish({ model: { periodDays, status: "loading" }, snapshotKey })
      const done = loadReporting(periodDays)
        .catch(() => undefined)
        .then((reporting) => {
          settled = true
          if (currentRequest !== requestId) return
          publish({
            model: reporting
              ? { periodDays, reporting, status: "ready" }
              : { periodDays, status: "temporarily-unavailable" },
            snapshotKey,
          })
        })
      return {
        done,
        invalidate() {
          if (settled || currentRequest !== requestId) return
          requestId += 1
          publish(previous)
        },
      }
    },
  }
}

export function useClinicDashboardReportingController({
  initialReporting,
  loadReporting,
  selectedPeriodDays,
}: UseClinicDashboardReportingControllerInput) {
  const snapshotKey = JSON.stringify(initialReporting)
  const serverPeriod = initialReporting.status === "ready" ? initialReporting.reporting.period.days : 30
  const [store] = useState(() =>
    createReportingReadStore({
      model: initialModel(initialReporting),
      snapshotKey,
    }),
  )

  const subscribe = useCallback(
    (onChange: () => void) => {
      const unsubscribe = store.subscribe(onChange)
      const current = store.getSnapshot()
      const periodDays = selectedPeriodDays ?? current.model.periodDays
      const load =
        periodDays !== current.model.periodDays ||
        (current.snapshotKey !== snapshotKey && periodDays !== serverPeriod)
          ? store.load(periodDays, snapshotKey, loadReporting)
          : undefined
      return () => {
        unsubscribe()
        load?.invalidate()
      }
    },
    [store, selectedPeriodDays, snapshotKey, serverPeriod, loadReporting],
  )
  const state = useSyncExternalStore(subscribe, store.getSnapshot, store.getInitialSnapshot)
  const periodDays = selectedPeriodDays ?? state.model.periodDays
  const model: ClinicDashboardReportingViewState =
    state.model.periodDays !== periodDays
      ? { periodDays, status: "loading" }
      : state.snapshotKey === snapshotKey
        ? state.model
        : periodDays === serverPeriod
          ? initialModel(initialReporting)
          : { periodDays, status: "loading" }

  const changePeriodDays = useCallback(
    (days: ClinicDashboardReportingPeriodDays) => store.load(days, snapshotKey, loadReporting).done,
    [store, snapshotKey, loadReporting],
  )
  return { actions: { changePeriodDays }, model } as const
}
