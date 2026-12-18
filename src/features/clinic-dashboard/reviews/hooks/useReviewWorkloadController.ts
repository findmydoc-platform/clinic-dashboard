"use client"

import { useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react"
import { ReviewSourceCommandError, type ReviewSourceCommands } from "../model/review-source-commands"
import type { ReviewWorkloadState } from "../model/review-workload"

type Input = Readonly<{
  scope: string
  commands: ReviewSourceCommands
  enabled?: boolean
  onAccessFailure?: (failure: "unauthorized" | "forbidden") => void
}>

const loading: ReviewWorkloadState = { status: "loading" }
const getServerSnapshot = () => loading

function createReviewWorkloadStore(commands: ReviewSourceCommands) {
  let snapshot = loading as ReviewWorkloadState
  let pending: { abort: AbortController; promise: Promise<void> } | undefined
  const getSnapshot = () => snapshot

  function subscribe(onChange: () => void, onAccessFailure: Input["onAccessFailure"]) {
    let observing = true
    let read: AbortController | undefined

    function publish(next: ReviewWorkloadState) {
      snapshot = next
      onChange()
    }

    function retry() {
      if (!observing) return Promise.resolve()
      if (pending) return pending.promise
      const abort = new AbortController()
      read = abort
      const promise = Promise.resolve()
        .then(() => commands.loadWorkload(abort.signal))
        .then(
          (workload) => {
            if (!abort.signal.aborted) publish({ status: "ready", workload, refreshState: "idle" })
          },
          (error: unknown) => {
            if (abort.signal.aborted) return
            const failure =
              error instanceof ReviewSourceCommandError &&
              (error.kind === "unauthorized" || error.kind === "forbidden")
                ? error.kind
                : undefined
            publish(
              !failure && snapshot.status === "ready"
                ? { ...snapshot, refreshState: "stale" }
                : { status: "unavailable" },
            )
            if (failure) onAccessFailure?.(failure)
          },
        )
        .finally(() => {
          if (pending?.abort === abort) pending = undefined
        })
      pending = { abort, promise }
      publish(
        snapshot.status === "ready"
          ? { ...snapshot, refreshState: snapshot.refreshState === "stale" ? "stale" : "updating" }
          : loading,
      )
      return promise
    }

    queueMicrotask(() => {
      if (!read) void retry()
    })
    return {
      retry,
      unsubscribe() {
        observing = false
        read?.abort()
        if (pending?.abort === read) pending = undefined
      },
    }
  }

  return { getSnapshot, subscribe }
}

export function useReviewWorkloadController({ scope, commands, enabled = true, onAccessFailure }: Input) {
  const [store] = useMemo(() => [createReviewWorkloadStore(commands), scope] as const, [commands, scope])
  const callbacks = useRef({ store, enabled, onAccessFailure })
  useLayoutEffect(() => {
    callbacks.current = { store, enabled, onAccessFailure }
  }, [store, enabled, onAccessFailure])
  const retryWorkload = useRef<() => Promise<void>>(undefined)
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!enabled) return () => undefined
      const observation = store.subscribe(onChange, (failure) => {
        const owner = callbacks.current
        if (owner.store === store && owner.enabled) owner.onAccessFailure?.(failure)
      })
      retryWorkload.current = observation.retry
      return () => {
        if (retryWorkload.current === observation.retry) retryWorkload.current = undefined
        observation.unsubscribe()
      }
    },
    [enabled, store],
  )
  const model = useSyncExternalStore(subscribe, store.getSnapshot, getServerSnapshot)
  const retry = useCallback(() => retryWorkload.current?.() ?? Promise.resolve(), [])
  return { model, actions: { retry } }
}
