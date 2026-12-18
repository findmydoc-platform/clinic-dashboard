import type { Ref } from "react"
import type { ReviewOpeningRequest, ReviewOpeningResult } from "../../model/review-opening"
import { ReviewDetailPanel } from "./ReviewDetailPanel"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { PageHeading } from "@/components/ui/page-heading"
import type { ReviewsActions, ReviewsViewModel } from "../../model/reviews-view-model"
import { RatingSummary } from "../molecules/RatingSummary"
import { ReviewCard } from "../molecules/ReviewCard"
import { ReviewFilters } from "../molecules/ReviewFilters"
import { ReviewPagination } from "../molecules/ReviewPagination"
import { ReviewAppealDialog } from "./ReviewAppealDialog"
import { ReviewHistoryDialog } from "./ReviewHistoryDialog"
import { ReviewResponseDialog } from "./ReviewResponseDialog"

type NavigationRegistration = (
  request: ((continuation: () => void, onCancel?: () => void) => void) | null,
) => void

function DialogSlot({
  actions,
  dialog,
  onNavigationRequestChange,
}: Pick<ReviewsViewModel, "dialog"> & {
  actions: ReviewsActions
  onNavigationRequestChange?: NavigationRegistration
}) {
  if (dialog.kind === "appeal") {
    return (
      <ReviewAppealDialog
        onClose={actions.closeReviewDialog}
        onNavigationRequestChange={onNavigationRequestChange}
        onSubmit={actions.submitReviewAppeal}
        review={dialog.review}
      />
    )
  }
  if (dialog.kind === "response") {
    return (
      <ReviewResponseDialog
        onClose={actions.closeReviewDialog}
        onNavigationRequestChange={onNavigationRequestChange}
        onSubmit={actions.submitReviewResponse}
        review={dialog.review}
      />
    )
  }
  if (dialog.kind === "history") {
    return (
      <ReviewHistoryDialog
        dialog={dialog}
        onClose={actions.closeReviewDialog}
        onLoadOlder={actions.loadOlderHistory}
        onNavigationRequestChange={onNavigationRequestChange}
      />
    )
  }
  return null
}

export function ReviewsScreen({
  actions,
  model,
  openingRequest,
  screenRef,
  headingRef,
  focusedReviewId,
  reviewCardRef,
  onOpeningResult,
  onExactReviewClose,
  onNavigationRequestChange,
}: Readonly<{
  actions: ReviewsActions
  model: ReviewsViewModel
  openingRequest?: ReviewOpeningRequest
  screenRef?: Ref<HTMLDivElement>
  headingRef?: Ref<HTMLHeadingElement>
  focusedReviewId?: string
  reviewCardRef?: Ref<HTMLElement>
  onOpeningResult?: (result: ReviewOpeningResult) => void
  onExactReviewClose?: () => void
  onNavigationRequestChange?: NavigationRegistration
}>) {
  return (
    <div ref={screenRef} className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <PageHeading
          data-reviews-heading
          ref={headingRef}
          description="Read patient feedback and manage clinic responses and appeals."
          tabIndex={-1}
        >
          Reviews
        </PageHeading>
        <Button disabled={model.isLoading} onClick={actions.refreshReviews} variant="outline">
          {model.isLoading ? "Refreshing…" : "Refresh"}
        </Button>
      </div>

      {model.exactReview ? (
        <ReviewDetailPanel
          detail={model.exactReview}
          actions={actions}
          showManagement={model.showManagement}
          openingRequest={openingRequest}
          onOpeningResult={onOpeningResult}
          onClose={onExactReviewClose}
        />
      ) : null}
      {model.summary ? (
        <section aria-label="Review summary" className="grid gap-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
          <Card>
            <RatingSummary count={model.summary.total} value={model.summary.rating} />
          </Card>
          <Card className="p-6">
            <h2 className="text-xl font-bold text-[var(--secondary)]">Rating distribution</h2>
            <dl className="mt-5 space-y-3">
              {model.summary.distribution.map((entry) => (
                <div className="grid grid-cols-[2rem_1fr_4rem] items-center gap-3" key={entry.stars}>
                  <dt className="text-sm font-bold">{entry.stars} ★</dt>
                  <dd>
                    <div
                      aria-label={`${entry.stars} stars: ${entry.percent}%`}
                      aria-valuemax={100}
                      aria-valuemin={0}
                      aria-valuenow={entry.percent}
                      className="h-2 overflow-hidden rounded-full bg-[var(--surface)]"
                      role="progressbar"
                    >
                      <div
                        className="h-full rounded-full bg-[var(--primary)]"
                        style={{ width: `${entry.percent}%` }}
                      />
                    </div>
                  </dd>
                  <dd className="text-right text-sm text-[var(--foreground)]">
                    {entry.count.toLocaleString("en-US")}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
        </section>
      ) : null}

      {model.showManagement ? (
        <ReviewFilters
          filters={model.filters.draft}
          isDirty={model.filters.isDirty}
          isMobileOpen={model.filters.isMobileOpen}
          onApply={actions.applyFilters}
          onChange={actions.changeDraftFilters}
          onMobileOpenChange={actions.changeMobileFiltersOpen}
          treatmentOptions={model.filters.treatmentOptions}
        />
      ) : null}

      <p aria-live="polite" className="min-h-5 text-sm text-[var(--foreground)]" role="status">
        {model.statusMessage}
      </p>

      <section aria-busy={model.isLoading} aria-label="Review list" className="space-y-4">
        {model.list?.items.length ? (
          model.list.items.map((review, index) => (
            <ReviewCard
              accessibleLabel={
                (model.list?.items.filter(
                  (item) => item.author === review.author && item.treatment.label === review.treatment.label,
                ).length ?? 0) > 1
                  ? `Review by ${review.author}, ${review.treatment.label}, item ${index + 1}`
                  : undefined
              }
              focusRef={review.id === focusedReviewId ? reviewCardRef : undefined}
              key={review.id}
              onAppealOpen={actions.openReviewAppeal}
              onHistoryOpen={actions.openReviewHistory}
              onResponseOpen={actions.openReviewResponse}
              review={review}
              showManagement={model.showManagement}
            />
          ))
        ) : (
          <Card className="p-8 text-center">
            <h2 className="text-xl font-bold text-[var(--secondary)]">
              {model.isListStale
                ? "Review list needs refresh"
                : model.list
                  ? "No matching reviews"
                  : "Reviews unavailable"}
            </h2>
            <p className="mt-2 text-sm text-[var(--foreground)]">
              {model.isListStale
                ? "Refresh to load the current review list."
                : model.list
                  ? "Adjust the filters to show reviews."
                  : "Refresh to try loading clinic reviews again."}
            </p>
          </Card>
        )}
      </section>

      {model.list && !model.isListStale ? (
        <ReviewPagination
          onPageChange={actions.changePage}
          page={model.list.page}
          pageCount={model.list.pageCount}
          pageSize={model.list.limit}
          total={model.list.total}
        />
      ) : null}
      <DialogSlot
        actions={actions}
        dialog={model.dialog}
        onNavigationRequestChange={onNavigationRequestChange}
      />
    </div>
  )
}
