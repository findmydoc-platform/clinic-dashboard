"use client"

import { useLayoutEffect, useRef, useState } from "react"
import type { ChangePair, PairRequest, PairResult } from "../model/doctor-treatment-contract"

type Intent = Readonly<{
  change: PairRequest["change"]
  description: string
  onApplied: () => void
  onCancel: () => void
}>

type Review = Intent & { result: Exclude<PairResult, { status: "applied" }> | { code: "UNAVAILABLE" } }

export function usePairChange(command?: ChangePair) {
  const [review, setReview] = useState<Review>()
  const [isBusy, setBusy] = useState(false)
  const trigger = useRef<HTMLElement>(null)
  const mounted = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  async function submit(intent: Intent, confirmation?: string) {
    if (!command || isBusy) return
    if (!confirmation)
      trigger.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null
    setBusy(true)
    const result = await command({ change: intent.change, confirmation }).catch(
      () => ({ code: "UNAVAILABLE" }) as const,
    )
    if (!mounted.current) return
    setBusy(false)
    if ("status" in result) {
      setReview(undefined)
      intent.onApplied()
    } else setReview({ ...intent, result })
  }
  function cancel() {
    if (isBusy || !review) return
    setReview(undefined)
    review.onCancel()
  }
  function confirm() {
    if (review && "preview" in review.result) void submit(review, review.result.preview.revision)
  }
  return {
    isBusy,
    submit,
    dialog: review
      ? {
          isBusy,
          trigger,
          description: review.description,
          result: review.result,
          onCancel: cancel,
          onConfirm: confirm,
        }
      : undefined,
  }
}
