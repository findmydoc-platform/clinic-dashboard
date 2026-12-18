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
  const headingRef = useRef<HTMLHeadingElement>(null)
  const handledFocus = useRef<ReviewFocusTarget>(undefined)
  const controller = useReviewsController({ commands, onSessionLost, showManagement, snapshot })
  const [loadedOpening, setLoadedOpening] = useState<ReviewOpeningRequest>()
  const { cancelExactReviewRead, loadExactReview, attachReviewWorkspace } = controller
  const bindWorkspace = useCallback(
    (workspace: HTMLDivElement | null) => {
      if (workspace) return attachReviewWorkspace(workspace)
    },
    [attachReviewWorkspace],
  )
  const loadRequestedReview = useCallback(
    (screen: HTMLDivElement | null) => {
      if (!screen || !openingRequest || !isActive) return
      const abort = new AbortController()
      void Promise.resolve()
        .then(() => {
          if (abort.signal.aborted) return false
          return loadExactReview(openingRequest.reviewId, abort.signal)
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
    [openingRequest, isActive, onOpeningResult, cancelExactReviewRead, loadExactReview],
  )
  const closeExactReview = () => {
    controller.closeExactReview()
    headingRef.current?.focus()
    if (openingRequest)
      onOpeningResult?.({
        requestId: openingRequest.requestId,
        reviewId: openingRequest.reviewId,
        status: "cancelled",
      })
  }
  const { focusReview, openPublishedReviews } = controller
  const focusedReviewId =
    focusTarget?.kind === "review" && focusReview(focusTarget.reviewId) ? focusTarget.reviewId : undefined
  const focusRequestedReview = useCallback(
    (reviewHeading: HTMLHeadingElement | null) => {
      headingRef.current = reviewHeading
      if (!focusTarget) handledFocus.current = undefined
      if (!reviewHeading || !focusTarget || focusedReviewId || handledFocus.current === focusTarget) return
      handledFocus.current = focusTarget
      if (focusTarget.kind === "published") openPublishedReviews()
      reviewHeading.focus()
      onFocusHandled?.()
    },
    [focusTarget, focusedReviewId, onFocusHandled, openPublishedReviews],
  )
  const focusReviewCard = useCallback(
    (review: HTMLElement | null) => {
      if (!review || !focusTarget || handledFocus.current === focusTarget) return
      handledFocus.current = focusTarget
      review.scrollIntoView({ block: "center" })
      review.focus()
      onFocusHandled?.()
    },
    [focusTarget, onFocusHandled],
  )

  return (
    <div ref={bindWorkspace}>
      <ReviewsScreen
        focusedReviewId={focusedReviewId}
        headingRef={focusRequestedReview}
        reviewCardRef={focusReviewCard}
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
