"use client"

import { useCallback, useRef, useState } from "react"
import type { ReviewOpeningRequest, ReviewOpeningResult } from "./model/review-opening"
import { ReviewsScreen } from "./components/organisms/ReviewsScreen"
import { useReviewsController } from "./hooks/useReviewsController"
import type { ReviewSourceCommands } from "./model/review-source-commands"
import type { ReviewsSourceSnapshot } from "./model/review-source"

export type ReviewsProps = Readonly<{
  openingRequest?: ReviewOpeningRequest
  onOpeningResult?: (result: ReviewOpeningResult) => void
  onSessionLost?: (failure?: "unauthorized" | "forbidden") => void
  isActive?: boolean
  commands: ReviewSourceCommands
  focusTarget?: ReviewFocusTarget
  onNavigationRequestChange?: (
    request: ((continuation: () => void, onCancel?: () => void) => void) | null,
  ) => void
  onFocusHandled?: () => void
  showManagement: boolean
  snapshot?: ReviewsSourceSnapshot
}>

export type ReviewFocusTarget =
  | Readonly<{ kind: "heading" }>
  | Readonly<{ kind: "published" }>
  | Readonly<{ kind: "review"; reviewId: string }>

export function Reviews({
  commands,
  openingRequest,
  onOpeningResult,
  isActive = true,
  onSessionLost,
  focusTarget,
  onFocusHandled,
  onNavigationRequestChange,
  showManagement,
  snapshot,
}: ReviewsProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const controller = useReviewsController({ commands, onSessionLost, showManagement, snapshot })
  const [loadedOpening, setLoadedOpening] = useState<ReviewOpeningRequest>()
  const { cancelExactReviewRead, loadExactReview, attachReviewWorkspace } = controller
  const bindWorkspace = useCallback(
    (workspace: HTMLDivElement | null) => {
      rootRef.current = workspace
      if (!workspace) return
      const dispose = attachReviewWorkspace(workspace)
      return () => {
        rootRef.current = null
        dispose?.()
      }
    },
    [attachReviewWorkspace],
  )
  const reviewReader = useRef(loadExactReview)
  const bindReviewReader = useCallback(
    (listHeader: HTMLDivElement | null) => {
      if (listHeader) reviewReader.current = loadExactReview
    },
    [loadExactReview],
  )
  const loadRequestedReview = useCallback(
    (screen: HTMLDivElement | null) => {
      if (!screen || !openingRequest || !isActive) return
      const abort = new AbortController()
      void Promise.resolve()
        .then(() => {
          if (abort.signal.aborted) return false
          return reviewReader.current(openingRequest.reviewId, abort.signal)
        })
        .then((loaded) => {
          if (abort.signal.aborted) return
          if (loaded) setLoadedOpening(openingRequest)
          else
            onOpeningResult?.({
              requestId: openingRequest.requestId,
              reviewId: openingRequest.reviewId,
              status: "unavailable",
            })
        })
      return () => {
        abort.abort()
        cancelExactReviewRead()
      }
    },
    [openingRequest, isActive, onOpeningResult, cancelExactReviewRead],
  )
  const closeExactReview = () => {
    controller.closeExactReview()
    requestAnimationFrame(() =>
      rootRef.current?.querySelector<HTMLElement>("[data-reviews-heading]")?.focus(),
    )
    if (openingRequest)
      onOpeningResult?.({
        requestId: openingRequest.requestId,
        reviewId: openingRequest.reviewId,
        status: "cancelled",
      })
  }
  const { focusReview, openPublishedReviews } = controller
  const focusRequestedReview = useCallback(
    (reviewHeading: HTMLHeadingElement | null) => {
      if (!reviewHeading) return
      if (!focusTarget) return

      if (focusTarget.kind === "heading" || focusTarget.kind === "published") {
        if (focusTarget.kind === "published") openPublishedReviews()
        const frame = requestAnimationFrame(() => {
          reviewHeading.focus()
          onFocusHandled?.()
        })

        return () => cancelAnimationFrame(frame)
      }

      const reviewId = focusTarget.reviewId
      if (!reviewId || !focusReview(reviewId)) {
        const frame = requestAnimationFrame(() => {
          reviewHeading.focus()
          onFocusHandled?.()
        })
        return () => cancelAnimationFrame(frame)
      }

      let afterPaint = 0
      const frame = requestAnimationFrame(() => {
        afterPaint = requestAnimationFrame(() => {
          const review = [...(rootRef.current?.querySelectorAll<HTMLElement>("[data-review-id]") ?? [])].find(
            (element) => element.dataset.reviewId === reviewId,
          )
          review?.scrollIntoView({ block: "center" })
          review?.focus()
          if (review) onFocusHandled?.()
        })
      })

      return () => {
        cancelAnimationFrame(frame)
        cancelAnimationFrame(afterPaint)
      }
    },
    [focusReview, focusTarget, onFocusHandled, openPublishedReviews],
  )

  return (
    <div ref={bindWorkspace}>
      <ReviewsScreen
        headingRef={focusRequestedReview}
        listHeaderRef={bindReviewReader}
        screenRef={loadRequestedReview}
        actions={controller.actions}
        model={controller.model}
        onNavigationRequestChange={onNavigationRequestChange}
        openingRequest={
          isActive && loadedOpening?.requestId === openingRequest?.requestId ? loadedOpening : undefined
        }
        onOpeningResult={onOpeningResult}
        onExactReviewClose={closeExactReview}
      />
    </div>
  )
}
