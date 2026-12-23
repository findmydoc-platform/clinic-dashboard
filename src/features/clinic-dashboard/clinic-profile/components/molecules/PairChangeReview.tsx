"use client"

import { useLayoutEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Modal } from "@/components/ui/modal"
import type { usePairChange } from "../../hooks/usePairChange"

type Props = NonNullable<ReturnType<typeof usePairChange>["dialog"]>
const titles = {
  LAST_PAIR_REQUIRED: "Replacement required",
  PAIR_CONFIRMATION_STALE: "Review updated changes",
  PAIR_CONFIRMATION_REQUIRED: "Review deactivations",
  PAIR_CONFLICT: "Assignment or status changed",
  UNAVAILABLE: "Change unverified",
}

export function PairChangeReview({ result, description, onCancel, onConfirm, isBusy, trigger }: Props) {
  const cancel = useRef<HTMLButtonElement>(null)
  const summary = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    cancel.current?.focus({ preventScroll: true })
    summary.current?.scrollIntoView({ block: "start" })
  }, [result])
  const preview = "preview" in result ? result.preview : undefined
  return (
    <Modal
      open
      role="alertdialog"
      title={titles[result.code]}
      description={
        preview ? `${description} Additional deactivations: ${preview.affected.length}.` : description
      }
      initialFocusRef={cancel}
      triggerRef={trigger}
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
      panelClassName="max-w-md grid-cols-1"
      footer={
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button ref={cancel} onClick={onCancel} variant="outline" disabled={isBusy}>
            {preview ? "Cancel" : "Back to editing"}
          </Button>
          {preview ? (
            <Button variant="destructive" onClick={onConfirm} disabled={isBusy}>
              {isBusy ? "Saving…" : "Confirm changes"}
            </Button>
          ) : null}
        </div>
      }
    >
      <div ref={summary} className="scroll-mt-6 space-y-3 text-sm leading-5 wrap-anywhere">
        {result.code === "LAST_PAIR_REQUIRED" ? (
          <p>
            This would remove the last active pairing on your public profile. Assign another active doctor to
            an active treatment offer first.
          </p>
        ) : result.code === "PAIR_CONFLICT" ? (
          <p>
            Someone changed this entry. Reload the clinic profile and check the latest assignments before
            trying again.
          </p>
        ) : result.code === "UNAVAILABLE" ? (
          <p>
            We could not verify the outcome. Reload the clinic profile to check the current status before
            trying again.
          </p>
        ) : (
          <>
            {result.code === "PAIR_CONFIRMATION_STALE" ? (
              <p className="font-bold" role="alert">
                The assignments changed. Nothing was saved. Review the updated list before confirming.
              </p>
            ) : null}

            {preview?.affected.length ? (
              <>
                <p>These entries would also become inactive:</p>
                <ul className="divide-y divide-[var(--border)]" aria-label="Additional deactivations">
                  {preview.affected.map(({ kind, id, name }) => (
                    <li className="py-2" key={kind + id}>
                      <span className="block text-xs">
                        {kind === "doctor" ? "Doctor" : "Treatment offer"}
                      </span>
                      <strong>{name}</strong>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>No other entries would become inactive.</p>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
