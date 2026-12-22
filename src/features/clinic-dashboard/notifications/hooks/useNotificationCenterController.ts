"use client"
import { useCallback, useMemo, useState, useSyncExternalStore } from "react"
import {
  lastNotificationMember,
  nextNotificationExpiry,
  notificationRetryAt,
  visibleNotificationItems,
  type NotificationDestinationOpen,
  type NotificationOpeningState,
  type NotificationItem,
  type NotificationCommands,
  type NotificationLoadState,
  type NotificationView,
  type NotificationMarkState,
  type NotificationPaginationState,
} from "../model/notifications"

const transientErrors = ["SERVICE_UNAVAILABLE", "SERVICE_TIMEOUT", "RATE_LIMITED"] as const
const accessErrors = ["UNAUTHENTICATED", "CLINIC_ACCESS_DENIED", "CONTENT_ACCESS_DENIED"] as const
const retryDelays = [5_000, 10_000, 20_000] as const
const maximumRetryDelay = 30_000
const isTransient = (error: string) => transientErrors.some((value) => value === error)
const isAccessLoss = (error: string) => accessErrors.some((value) => value === error)

type ClinicOwner = Readonly<{ principalId: string; clinicId: string; enabled: boolean }>
type NotificationSession = ClinicOwner &
  Readonly<{
    commands: NotificationCommands
    open: boolean
    onDestinationOpen?: NotificationDestinationOpen
  }>

function ownerKey({ principalId, clinicId, enabled }: ClinicOwner) {
  return JSON.stringify([principalId, clinicId, enabled])
}

function createNotificationCenterStore(initialState: NotificationLoadState, initial: NotificationSession) {
  let config = initial
  let previousOwner = ownerKey(config)
  let previousPrincipal = config.principalId
  let loadedExtent:
    Readonly<{ view: NotificationView; presentationId: string; occurredAt: string }> | undefined = undefined
  let markGeneration = 0
  let intentionalOpening: Readonly<{ principalId: string; clinicId: string }> | undefined = undefined
  let blockAutomaticReads = false
  let knownAccessLoss = false
  let generation = 0
  let refreshPending = false
  let refreshFollowUp = false
  let refreshAbort: AbortController | undefined = undefined
  let failures = 0
  let pending = false
  let openingAbort: AbortController | undefined = undefined
  let paginationAbort: AbortController | undefined = undefined
  let paginationPending = false
  let mounted = false
  let openingKind: NotificationItem["destination"]["kind"] | undefined = undefined
  let openingId: string | undefined = undefined
  let opening: NotificationOpeningState = "idle"
  let marking: NotificationMarkState = { status: "idle" }
  let now: number = Date.now()
  let view: NotificationView = "unread"
  let countState: NotificationLoadState = initialState
  let feed: Readonly<{ view: NotificationView; state: NotificationLoadState }> | undefined = undefined
  let refreshState: "idle" | "updating" | "stale" = "idle"
  let readRetryAt: number | undefined = undefined
  let pagination: NotificationPaginationState = { status: "idle" }
  let readBlockedUntil: number | undefined
  let lastCountDeadline: string | null = null
  function setOpeningKind(
    value:
      | NotificationItem["destination"]["kind"]
      | undefined
      | ((
          previous: NotificationItem["destination"]["kind"] | undefined,
        ) => NotificationItem["destination"]["kind"] | undefined),
  ) {
    const next = typeof value === "function" ? value(openingKind) : value
    if (Object.is(openingKind, next)) return
    openingKind = next
    publish()
  }
  function setOpeningId(value: string | undefined | ((previous: string | undefined) => string | undefined)) {
    const next = typeof value === "function" ? value(openingId) : value
    if (Object.is(openingId, next)) return
    openingId = next
    publish()
  }
  function setOpening(
    value: NotificationOpeningState | ((previous: NotificationOpeningState) => NotificationOpeningState),
  ) {
    const next = typeof value === "function" ? value(opening) : value
    if (Object.is(opening, next)) return
    opening = next
    publish()
  }
  function setMarking(
    value: NotificationMarkState | ((previous: NotificationMarkState) => NotificationMarkState),
  ) {
    const previousRetry = getMarkRetryAt()
    const next = typeof value === "function" ? value(marking) : value
    if (Object.is(marking, next)) return
    marking = next
    if (previousRetry !== getMarkRetryAt()) readBlockedUntil = getMarkRetryAt()
    publish()
  }
  function setNow(value: number | ((previous: number) => number)) {
    const next = typeof value === "function" ? value(now) : value
    if (Object.is(now, next)) return
    now = next
    publish()
  }
  function setView(value: NotificationView | ((previous: NotificationView) => NotificationView)) {
    const next = typeof value === "function" ? value(view) : value
    if (Object.is(view, next)) return
    view = next
    publish()
  }
  function setCountState(
    value: NotificationLoadState | ((previous: NotificationLoadState) => NotificationLoadState),
  ) {
    const next = typeof value === "function" ? value(countState) : value
    if (Object.is(countState, next)) return
    countState = next
    publish()
  }
  function setFeed(
    value:
      | Readonly<{ view: NotificationView; state: NotificationLoadState }>
      | undefined
      | ((
          previous: Readonly<{ view: NotificationView; state: NotificationLoadState }> | undefined,
        ) => Readonly<{ view: NotificationView; state: NotificationLoadState }> | undefined),
  ) {
    const next = typeof value === "function" ? value(feed) : value
    if (Object.is(feed, next)) return
    feed = next
    publish()
  }
  function setRefreshState(
    value:
      | "idle"
      | "updating"
      | "stale"
      | ((previous: "idle" | "updating" | "stale") => "idle" | "updating" | "stale"),
  ) {
    const next = typeof value === "function" ? value(refreshState) : value
    if (Object.is(refreshState, next)) return
    refreshState = next
    publish()
  }
  function setReadRetryAt(
    value: number | undefined | ((previous: number | undefined) => number | undefined),
  ) {
    const next = typeof value === "function" ? value(readRetryAt) : value
    if (Object.is(readRetryAt, next)) return
    readRetryAt = next
    publish()
  }
  function setPagination(
    value:
      NotificationPaginationState | ((previous: NotificationPaginationState) => NotificationPaginationState),
  ) {
    const next = typeof value === "function" ? value(pagination) : value
    if (Object.is(pagination, next)) return
    pagination = next
    publish()
  }
  function abortRefresh() {
    refreshAbort?.abort()
    refreshAbort = undefined
    refreshPending = false
    refreshFollowUp = false
  }
  function registerOwner(next: ClinicOwner) {
    const { principalId, clinicId, enabled } = next
    const owner = ownerKey(next)
    if (!enabled) loadedExtent = undefined
    if (previousOwner === owner) return
    const previous = feed
    const tail =
      previous?.state.status === "ready" && previous.state.response.mode === "page"
        ? visibleNotificationItems(previous.state.response.items, Date.now()).at(-1)
        : undefined
    if (previousPrincipal !== principalId || !enabled || knownAccessLoss) {
      loadedExtent = undefined
    } else if (tail && previous) {
      loadedExtent = {
        view: previous.view,
        presentationId: tail.presentationId,
        occurredAt: lastNotificationMember(tail).occurredAt,
      }
    }
    previousPrincipal = principalId
    previousOwner = owner
    generation += 1
    markGeneration += 1
    abortRefresh()
    paginationAbort?.abort()
    paginationPending = false
    pending = false
    blockAutomaticReads = false
    knownAccessLoss = false
    readBlockedUntil = undefined
    failures = 0
    setFeed(undefined)
    setCountState({ status: "loading" })
    setMarking({ status: "idle" })
    setPagination({ status: "idle" })
    setReadRetryAt(undefined)
    setRefreshState("idle")
    const intentional = intentionalOpening
    if (
      !enabled ||
      !intentional ||
      intentional.principalId !== principalId ||
      intentional.clinicId !== clinicId
    ) {
      openingAbort?.abort()
      intentionalOpening = undefined
      setOpening("cancelled")
    }
  }
  function refreshNotifications() {
    const { commands, open, enabled } = config
    const activeView = view
    if (
      !mounted ||
      !enabled ||
      pending ||
      blockAutomaticReads ||
      !navigator.onLine ||
      document.visibilityState !== "visible"
    )
      return
    if (readBlockedUntil !== undefined && readBlockedUntil > Date.now()) return
    const abort = new AbortController()
    const timeout = AbortSignal.timeout(8_000)
    const signal = AbortSignal.any([abort.signal, timeout])
    const currentGeneration = ++generation
    refreshAbort = abort
    refreshPending = true
    paginationAbort?.abort()
    paginationPending = false
    const previous = feed?.view === activeView ? feed : undefined
    const previousItems =
      previous?.state.status === "ready" && previous.state.response.mode === "page"
        ? visibleNotificationItems(previous.state.response.items, Date.now())
        : []
    const tail = previousItems.at(-1)
    const previousTail = tail
      ? { presentationId: tail.presentationId, occurredAt: lastNotificationMember(tail).occurredAt }
      : loadedExtent?.view === activeView
        ? loadedExtent
        : undefined
    setRefreshState("updating")
    setPagination({ status: "idle" })
    async function read(query: Parameters<NotificationCommands["load"]>[0]) {
      return new Promise<Awaited<ReturnType<NotificationCommands["load"]>>>((resolve) => {
        let settled = false
        const finish = (result: Awaited<ReturnType<NotificationCommands["load"]>>) => {
          if (settled) return
          settled = true
          signal.removeEventListener("abort", cancelled)
          resolve(result)
        }
        const cancelled = () =>
          finish({ ok: false, error: timeout.aborted ? "SERVICE_TIMEOUT" : "SERVICE_UNAVAILABLE" })
        signal.addEventListener("abort", cancelled, { once: true })
        if (signal.aborted) return cancelled()
        void Promise.resolve()
          .then(() => commands.load(query, signal))
          .then(finish, () => finish({ ok: false, error: "SERVICE_UNAVAILABLE" }))
      })
    }
    async function refresh() {
      for (let restart = 0; restart < 2; restart += 1) {
        const first = await read(open ? { mode: "page", view: activeView } : { mode: "summary" })
        if (!first.ok) return first
        if (!open) {
          if (first.value.mode !== "summary")
            return { ok: false as const, error: "CONTRACT_INCOMPATIBLE" as const }
          return first
        }
        if (first.value.mode !== "page" || first.value.view !== activeView || !("unreadCount" in first.value))
          return { ok: false as const, error: "CONTRACT_INCOMPATIBLE" as const }
        const items = [...first.value.items]
        const ids = new Set(items.map((item) => item.presentationId))
        const cursors = new Set<string>()
        let cursor = first.value.nextCursor
        let cursorInvalid = false
        while (previousTail && cursor) {
          const tail = items.at(-1)
          if (
            items.some((item) => item.presentationId === previousTail.presentationId) ||
            (tail && lastNotificationMember(tail).occurredAt < previousTail.occurredAt)
          )
            break
          if (cursors.has(cursor)) return { ok: false as const, error: "CONTRACT_INCOMPATIBLE" as const }
          cursors.add(cursor)
          const next = await read({ mode: "page", view: activeView, cursor })
          if (!next.ok) {
            if (next.error === "CURSOR_INVALID" && restart === 0) {
              cursorInvalid = true
              break
            }
            return next
          }
          if (next.value.mode !== "page" || next.value.view !== activeView || "unreadCount" in next.value)
            return { ok: false as const, error: "CONTRACT_INCOMPATIBLE" as const }
          for (const item of next.value.items) {
            if (ids.has(item.presentationId))
              return { ok: false as const, error: "CONTRACT_INCOMPATIBLE" as const }
            ids.add(item.presentationId)
            items.push(item)
          }
          cursor = next.value.nextCursor
        }
        if (cursorInvalid) continue
        return { ok: true as const, value: { ...first.value, items, nextCursor: cursor } }
      }
      return { ok: false as const, error: "CURSOR_INVALID" as const }
    }
    void refresh()
      .then((result) => {
        if (abort.signal.aborted || currentGeneration !== generation) return
        if (result.ok) {
          knownAccessLoss = false
          failures = 0
          readBlockedUntil = undefined
          setReadRetryAt(undefined)
          setRefreshState("idle")
          const state: NotificationLoadState = { status: "ready", response: result.value }
          if ("unreadCount" in result.value) setCountState(state)
          if (open && result.value.mode === "page") setFeed({ view: activeView, state })
          setMarking((current) =>
            current.status === "refresh-failed" ? { ...current, status: "confirmed" } : current,
          )
        } else {
          const error = result.error
          const unavailable: NotificationLoadState = { status: "unavailable", error }
          if (isAccessLoss(error) || error === "CONTRACT_INCOMPATIBLE") {
            blockAutomaticReads = true
            refreshFollowUp = false
            knownAccessLoss = isAccessLoss(error)
            loadedExtent = undefined
            markGeneration += 1
            pending = false
            setCountState(unavailable)
            setFeed(open ? { view: activeView, state: unavailable } : undefined)
            openingAbort?.abort()
            setOpening("cancelled")
            if (isAccessLoss(error)) setMarking({ status: "idle" })
            setRefreshState("idle")
          } else {
            setRefreshState("stale")
            if (open && (!previous || previous.state.status !== "ready"))
              setFeed({ view: activeView, state: unavailable })
            setCountState((current) => (current.status === "ready" ? current : unavailable))
            if (isTransient(error)) {
              const delay = retryDelays[failures] ?? maximumRetryDelay
              failures += 1
              const throttledUntil = notificationRetryAt(result.retryAfter, Date.now()) ?? 0
              const next = Math.max(Date.now() + delay, throttledUntil)
              readBlockedUntil = next
              setReadRetryAt(next)
            }
          }
          setMarking((current) =>
            current.status === "confirmed" || current.status === "refresh-failed"
              ? { ...current, status: "refresh-failed" }
              : current,
          )
        }
      })
      .finally(() => {
        if (refreshAbort === abort) refreshAbort = undefined
        if (currentGeneration === generation) {
          refreshPending = false
          if (refreshFollowUp) {
            refreshFollowUp = false
            refreshNotifications()
          }
        }
      })
  }
  function automaticRefresh() {
    const { enabled } = config
    if (
      !enabled ||
      pending ||
      blockAutomaticReads ||
      (readBlockedUntil !== undefined && readBlockedUntil > Date.now()) ||
      document.visibilityState !== "visible" ||
      !navigator.onLine
    )
      return
    if (refreshPending) refreshFollowUp = true
    else refreshNotifications()
  }
  function readModel() {
    const countDeadline = getCountDeadline()
    const retryAt = getMarkRetryAt()
    const pageRetryAt = getPageRetryAt()
    const state: NotificationLoadState =
      feed?.view === view
        ? feed.state.status === "ready" && feed.state.response.mode === "page"
          ? {
              status: "ready",
              response: {
                ...feed.state.response,
                items: visibleNotificationItems(feed.state.response.items, now),
              },
            }
          : feed.state
        : { status: "loading" }
    const unreadCount =
      countState.status === "ready" &&
      "unreadCount" in countState.response &&
      (!countDeadline || Date.parse(countDeadline) > now)
        ? countState.response.unreadCount
        : undefined
    return {
      state,
      unreadCount,
      view,
      marking,
      opening,
      openingId,
      openingKind,
      isRetryBlocked: retryAt !== undefined && retryAt > now,
      isReadRetryBlocked: readRetryAt !== undefined && readRetryAt > now,
      refreshState,
      pagination,
      isPageRetryBlocked: pageRetryAt !== undefined && pageRetryAt > now,
    }
  }
  async function markRead(notificationIds: readonly string[], fromOpening = false) {
    const retryAt = getMarkRetryAt()
    const { commands } = config
    if (knownAccessLoss || pending || (retryAt !== undefined && retryAt > Date.now())) return
    if (!fromOpening) setOpening("idle")
    const selection = Object.freeze([...notificationIds])
    pending = true
    const actionGeneration = ++markGeneration
    generation += 1
    abortRefresh()
    paginationAbort?.abort()
    paginationPending = false
    setPagination({ status: "idle" })
    setMarking({ status: "pending", notificationIds: selection })
    let result
    try {
      result = await commands.markRead({ notificationIds: selection })
    } catch {
      result = { ok: false as const, error: "SERVICE_UNAVAILABLE" as const, writeOutcome: "unknown" as const }
    }
    if (!mounted || actionGeneration !== markGeneration) return
    pending = false
    if (result.ok) {
      setMarking({ status: "confirmed", notificationIds: selection })
      refreshNotifications()
    } else {
      setMarking({
        status: result.writeOutcome === "not_committed" ? "rejected" : "unknown",
        notificationIds: selection,
        error: result.error,
        retryAt: notificationRetryAt(result.retryAfter, Date.now()),
      })
      setNow(Date.now())
    }
  }
  async function openItem(item: NotificationItem) {
    const retryAt = getMarkRetryAt()
    const { onDestinationOpen, principalId } = config
    if (!onDestinationOpen || knownAccessLoss || pending || (retryAt !== undefined && retryAt > Date.now()))
      return
    openingAbort?.abort()
    const abort = new AbortController()
    openingAbort = abort
    intentionalOpening = { principalId, clinicId: item.clinic.id }
    const selection = Object.freeze(item.members.map((member) => member.notificationId))
    const requestId = crypto.randomUUID()
    setOpeningKind(item.destination.kind)
    setOpeningId(requestId)
    setOpening("pending")
    setMarking({ status: "idle" })
    let outcome
    try {
      outcome = await onDestinationOpen(
        { requestId, clinicId: item.clinic.id, destination: item.destination },
        abort.signal,
      )
    } catch {
      outcome = "unavailable" as const
    }
    if (abort.signal.aborted || !mounted || openingAbort !== abort) return
    intentionalOpening = undefined
    setOpening(outcome)
    if (outcome === "displayed") await markRead(selection, true)
  }
  async function loadMore() {
    const { commands, open } = config
    const requestedView = view
    if (
      paginationPending ||
      pending ||
      refreshPending ||
      !open ||
      pagination.status === "loading" ||
      (pagination.status === "unavailable" &&
        pagination.retryAt !== undefined &&
        pagination.retryAt > Date.now()) ||
      feed?.view !== view ||
      feed.state.status !== "ready" ||
      feed.state.response.mode !== "page" ||
      !feed.state.response.nextCursor
    )
      return
    const cursor = feed.state.response.nextCursor
    const currentGeneration = generation
    const abort = new AbortController()
    paginationAbort?.abort()
    paginationAbort = abort
    paginationPending = true
    setPagination({ status: "loading" })
    let result
    try {
      result = await commands.load({ mode: "page", view: requestedView, cursor }, abort.signal)
    } catch {
      result = { ok: false as const, error: "SERVICE_UNAVAILABLE" as const }
    }
    if (paginationAbort === abort) {
      paginationAbort = undefined
      paginationPending = false
    }
    if (abort.signal.aborted || !mounted || currentGeneration !== generation) return
    if (!result.ok) {
      if (result.error === "CURSOR_INVALID") {
        setPagination({ status: "loading" })
        refreshNotifications()
        return
      }
      if (isAccessLoss(result.error)) {
        blockAutomaticReads = true
        knownAccessLoss = true
        loadedExtent = undefined
        markGeneration += 1
        pending = false
        openingAbort?.abort()
        setOpening("cancelled")
        refreshFollowUp = false
        setCountState({ status: "unavailable", error: result.error })
        setFeed({ view: requestedView, state: { status: "unavailable", error: result.error } })
        setMarking({ status: "idle" })
        setPagination({ status: "idle" })
        return
      }
      if (result.error === "CONTRACT_INCOMPATIBLE") blockAutomaticReads = true
      const retryAt = notificationRetryAt(result.retryAfter, Date.now())
      if (retryAt !== undefined && retryAt > Date.now()) {
        readBlockedUntil = Math.max(readBlockedUntil ?? 0, retryAt)
        setReadRetryAt(readBlockedUntil)
      }
      setPagination({
        status: "unavailable",
        error: result.error,
        retryAt,
      })
      return
    }
    if (
      result.value.mode !== "page" ||
      result.value.view !== requestedView ||
      "unreadCount" in result.value ||
      result.value.nextCursor === cursor ||
      (result.value.items.length === 0 && result.value.nextCursor !== null)
    ) {
      blockAutomaticReads = true
      setPagination({ status: "unavailable", error: "CONTRACT_INCOMPATIBLE" })
      return
    }
    const page = result.value
    setFeed((current) => {
      if (
        current?.view !== requestedView ||
        current.state.status !== "ready" ||
        current.state.response.mode !== "page" ||
        current.state.response.nextCursor !== cursor
      )
        return current
      const seen = new Set(current.state.response.items.map((item) => item.presentationId))
      const older = page.items.filter((item) => !seen.has(item.presentationId))
      return {
        ...current,
        state: {
          status: "ready",
          response: {
            ...current.state.response,
            serverTime: page.serverTime,
            items: [...current.state.response.items, ...older],
            nextCursor: page.nextCursor,
          },
        },
      }
    })
    setPagination({ status: "idle" })
  }
  function invalidateReads() {
    generation += 1
    abortRefresh()
    paginationAbort?.abort()
    paginationPending = false
    setPagination({ status: "idle" })
  }
  function cancelOpening() {
    openingAbort?.abort()
    intentionalOpening = undefined
    markGeneration += 1
    pending = false
    setMarking({ status: "idle" })
    setOpening("cancelled")
  }
  const getMarkRetryAt = () => ("retryAt" in marking ? marking.retryAt : undefined)
  const getPageRetryAt = () => (pagination.status === "unavailable" ? pagination.retryAt : undefined)
  const getCountDeadline = () =>
    countState.status === "ready" && "nextUnreadCountChangeAt" in countState.response
      ? countState.response.nextUnreadCountChangeAt
      : null

  let notify: (() => void) | undefined
  let wakeTimer: number | undefined
  let refreshTimer: number | undefined

  function scheduleWake() {
    window.clearTimeout(wakeTimer)
    if (!mounted) return
    const timestamp = Date.now()
    const deadlineValue = getCountDeadline()
    const deadline =
      deadlineValue && deadlineValue !== lastCountDeadline ? Date.parse(deadlineValue) : Infinity
    const nextExpiry =
      feed?.state.status === "ready" && feed.state.response.mode === "page"
        ? (nextNotificationExpiry(feed.state.response.items, now) ?? Infinity)
        : Infinity
    const retry = readRetryAt !== undefined && readRetryAt >= timestamp ? readRetryAt + 1 : Infinity
    const wakeAt = Math.min(
      deadline,
      nextExpiry,
      retry,
      ...[getMarkRetryAt(), getPageRetryAt()].filter(
        (value): value is number => value !== undefined && value > now,
      ),
    )
    if (!Number.isFinite(wakeAt)) return
    wakeTimer = window.setTimeout(
      () => {
        const currentTime = Date.now()
        const shouldRefresh = deadline <= currentTime || retry <= currentTime
        if (deadline <= currentTime) lastCountDeadline = deadlineValue
        setNow(currentTime)
        if (shouldRefresh) automaticRefresh()
      },
      Math.min(Math.max(0, wakeAt - timestamp), 2_147_483_647),
    )
  }
  function publish() {
    snapshot = undefined
    if (notify) {
      notify()
      scheduleWake()
    }
  }

  const resume = () => {
    setNow(Date.now())
    automaticRefresh()
  }
  let snapshot: ReturnType<typeof readModel> | undefined
  const initialSnapshot = readModel()
  const loadingSnapshot = { ...initialSnapshot, unreadCount: undefined }

  function observe(next: NotificationSession, onChange: () => void) {
    const start = !mounted
    const changed =
      config.commands !== next.commands ||
      config.open !== next.open ||
      config.principalId !== next.principalId ||
      config.clinicId !== next.clinicId ||
      config.enabled !== next.enabled
    config = next
    mounted = true
    notify = onChange
    registerOwner(next)
    if (start) {
      refreshTimer = window.setInterval(automaticRefresh, 30_000)
      document.addEventListener("visibilitychange", resume)
      window.addEventListener("online", resume)
    }
    if (start || changed) {
      abortRefresh()
      refreshNotifications()
    }
    scheduleWake()
    return () => {
      if (notify !== onChange) return
      notify = undefined
      void Promise.resolve().then(() => {
        if (notify) return
        mounted = false
        generation += 1
        markGeneration += 1
        openingAbort?.abort()
        paginationAbort?.abort()
        abortRefresh()
        window.clearTimeout(wakeTimer)
        window.clearInterval(refreshTimer)
        document.removeEventListener("visibilitychange", resume)
        window.removeEventListener("online", resume)
      })
    }
  }
  const actions = {
    cancelOpening,
    openItem,
    selectView: (next: NotificationView) => {
      if (next === view) return
      blockAutomaticReads = false
      invalidateReads()
      setView(next)
      refreshNotifications()
    },
    retry: () => {
      const retryAt = getMarkRetryAt()
      if (
        (retryAt !== undefined && retryAt > Date.now()) ||
        (readRetryAt !== undefined && readRetryAt > Date.now())
      )
        return
      blockAutomaticReads = false
      invalidateReads()
      refreshNotifications()
    },
    loadMore,
    markRead,
    repeatMark: () => {
      if (marking.status === "rejected" || marking.status === "unknown")
        void markRead(marking.notificationIds)
    },
  }
  function owns(scope: string) {
    return config.enabled && previousOwner === scope
  }
  function actionsFor(scope: string) {
    function owned<Args extends unknown[]>(action: (...args: Args) => void) {
      return (...args: Args) => {
        if (owns(scope)) action(...args)
      }
    }
    function ownedAsync<Args extends unknown[]>(action: (...args: Args) => Promise<void>) {
      return (...args: Args) => (owns(scope) ? action(...args) : Promise.resolve())
    }
    return {
      cancelOpening: owned(actions.cancelOpening),
      openItem: ownedAsync(actions.openItem),
      selectView: owned(actions.selectView),
      retry: owned(actions.retry),
      loadMore: ownedAsync(actions.loadMore),
      markRead: ownedAsync(actions.markRead),
      repeatMark: owned(actions.repeatMark),
    }
  }
  return {
    actionsFor,
    observe,
    getSnapshot: (scope: string) => (owns(scope) ? (snapshot ??= readModel()) : loadingSnapshot),
    getServerSnapshot: () => (initial.enabled ? initialSnapshot : loadingSnapshot),
  }
}

export function useNotificationCenterController(
  commands: NotificationCommands,
  initialState: NotificationLoadState,
  open: boolean,
  onDestinationOpen?: NotificationDestinationOpen,
  context?: Readonly<{ principalId: string; clinicId: string; enabled?: boolean }>,
) {
  const enabled = context?.enabled !== false
  const principalId = context?.principalId ?? "isolated"
  const clinicId = context?.clinicId ?? "isolated"
  const scope = ownerKey({ principalId, clinicId, enabled })
  const [store] = useState(() =>
    createNotificationCenterStore(initialState, {
      commands,
      open,
      onDestinationOpen,
      principalId,
      clinicId,
      enabled,
    }),
  )
  const subscribe = useCallback(
    (onChange: () => void) =>
      store.observe({ commands, open, onDestinationOpen, principalId, clinicId, enabled }, onChange),
    [store, commands, open, onDestinationOpen, principalId, clinicId, enabled],
  )
  const getSnapshot = useCallback(() => store.getSnapshot(scope), [scope, store])
  const model = useSyncExternalStore(subscribe, getSnapshot, store.getServerSnapshot)
  const actions = useMemo(() => store.actionsFor(scope), [scope, store])
  return {
    model,
    actions: { ...actions, openItem: onDestinationOpen ? actions.openItem : undefined },
  }
}
