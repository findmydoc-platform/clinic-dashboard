"use client"

import { useCallback, useRef } from "react"

const submitRecoveryForm = (form: HTMLFormElement) => form.requestSubmit()

export function useSessionRecovery(submitAction = submitRecoveryForm) {
  const hasSubmitted = useRef(false)
  return useCallback(
    (form: HTMLFormElement | null) => {
      if (!form || hasSubmitted.current) return
      hasSubmitted.current = true
      submitAction(form)
    },
    [submitAction],
  )
}
