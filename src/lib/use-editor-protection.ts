"use client"

import { useCallback } from "react"
import type { EditorDepartureRequest } from "./editor-departure"

export function useEditorProtection({
  open,
  dirty,
  draft,
  discard,
  register,
}: {
  open: boolean
  dirty: boolean
  draft: unknown
  discard: () => void | Promise<void>
  register?: (request: EditorDepartureRequest | null) => void
}) {
  return useCallback(
    (dialog: HTMLDialogElement | null) => {
      if (!dialog || !open) return
      register?.((_continue, _cancel, intent) => {
        if (intent === "access-loss" && dirty) return { draft, discard }
      })
      return () => register?.(null)
    },
    [open, dirty, draft, discard, register],
  )
}
