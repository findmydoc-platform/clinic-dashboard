"use client"

import { useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react"
import type { InquiryOpenInventoryCommands } from "@/features/clinic-dashboard/messages/public"
import type { OperationalWorkloadCardState } from "../model/operational-workload"

type Input = Readonly<{
  scope: string
  commands: InquiryOpenInventoryCommands
  enabled: boolean
  onSessionLost?: () => void
  onAccessLost?: () => void
}>

const loading: OperationalWorkloadCardState = { status: "loading" }
const getServerSnapshot = () => loading

function createInquiryInventoryStore(commands: InquiryOpenInventoryCommands) {
  let snapshot: OperationalWorkloadCardState = loading
  const getSnapshot = () => snapshot

  function observe(onChange: () => void, accessFailure: (failure: "unauthorized" | "access-denied") => void) {
    let observing = true
    let pending: Promise<void> | undefined

    function publish(next: OperationalWorkloadCardState) {
      snapshot = next
      onChange()
    }

    function refresh() {
      if (!observing) return Promise.resolve()
      if (pending) return pending
      pending = Promise.resolve()
        .then(() => commands.loadOpenInventory())
        .catch(() => ({ ok: false, error: { code: "service-unavailable" } }) as const)
        .then((response) => {
          if (!observing) return
          if (response?.ok) {
            publish({ status: "ready", count: response.value.count, refreshState: "idle" })
            return
          }
          const failure = response?.error.code
          const lostAccess = failure === "unauthorized" || failure === "access-denied"
          publish(
            !lostAccess && snapshot.status === "ready"
              ? { ...snapshot, refreshState: "stale" }
              : { status: "unavailable" },
          )
          if (lostAccess) accessFailure(failure)
        })
        .finally(() => {
          pending = undefined
        })
      publish(
        snapshot.status === "ready"
          ? { ...snapshot, refreshState: snapshot.refreshState === "stale" ? "stale" : "updating" }
          : loading,
      )
      return pending
    }

    queueMicrotask(() => {
      if (!pending) void refresh()
    })
    return {
      refresh,
      unsubscribe() {
        observing = false
      },
    }
  }

  return { getSnapshot, observe }
}

export function useOpenInquiryInventory({ scope, commands, enabled, onSessionLost, onAccessLost }: Input) {
  const [store] = useMemo(() => [createInquiryInventoryStore(commands), scope] as const, [commands, scope])
  const callbacks = useRef({ store, enabled, onSessionLost, onAccessLost })
  useLayoutEffect(() => {
    callbacks.current = { store, enabled, onSessionLost, onAccessLost }
  }, [store, enabled, onSessionLost, onAccessLost])
  const refreshInventory = useRef<() => Promise<void>>(undefined)
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!enabled) return () => undefined
      const observation = store.observe(onChange, (failure) => {
        const owner = callbacks.current
        if (owner.store !== store || !owner.enabled) return
        if (failure === "unauthorized") owner.onSessionLost?.()
        else owner.onAccessLost?.()
      })
      refreshInventory.current = observation.refresh
      return () => {
        if (refreshInventory.current === observation.refresh) refreshInventory.current = undefined
        observation.unsubscribe()
      }
    },
    [enabled, store],
  )
  const state = useSyncExternalStore(subscribe, store.getSnapshot, getServerSnapshot)
  const refresh = useCallback(() => refreshInventory.current?.() ?? Promise.resolve(), [])
  return { state, refresh }
}
