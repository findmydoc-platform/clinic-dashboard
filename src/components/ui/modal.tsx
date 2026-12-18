"use client"

import { useCallback, useId, useRef, type ReactNode, type RefCallback, type RefObject } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type ModalProps = Readonly<{
  children: ReactNode
  contentClassName?: string
  description?: string
  footer?: ReactNode
  footerClassName?: string
  headerMeta?: ReactNode
  initialFocusRef?: RefObject<HTMLElement | null>
  onAfterClose?: () => void
  onOpenChange: (open: boolean) => void
  open: boolean
  role?: "dialog" | "alertdialog"
  panelClassName?: string
  dialogRef?: RefCallback<HTMLDialogElement>
  side?: "center" | "left"
  title: string
  triggerRef?: RefObject<HTMLButtonElement | null>
}>

export function Modal({
  children,
  contentClassName,
  description,
  footer,
  footerClassName,
  headerMeta,
  initialFocusRef,
  onOpenChange,
  onAfterClose,
  open,
  panelClassName,
  dialogRef: forwardedDialogRef,
  role = "dialog",
  side = "center",
  title,
  triggerRef,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  const openerRef = useRef<HTMLElement | null>(null)

  const attachDialog = useCallback(
    (dialog: HTMLDialogElement | null) => {
      if (!dialog) return
      dialogRef.current = dialog

      const restoreFocus = () => (triggerRef?.current ?? openerRef.current)?.focus()
      if (open && !dialog.open) {
        const activeElement = dialog.ownerDocument.activeElement
        openerRef.current = activeElement instanceof HTMLElement ? activeElement : null
        dialog.showModal()
        initialFocusRef?.current?.focus({ preventScroll: true })
      } else if (!open && dialog.open) {
        dialog.close()
        restoreFocus()
      }

      const detachDialog = forwardedDialogRef?.(dialog)
      return () => {
        if (detachDialog) detachDialog()
        else forwardedDialogRef?.(null)
        dialogRef.current = null
        queueMicrotask(() => {
          if (dialogRef.current === dialog || !dialog.open) return
          dialog.close()
          restoreFocus()
        })
      }
    },
    [forwardedDialogRef, initialFocusRef, open, triggerRef],
  )

  return (
    <dialog
      aria-describedby={description ? descriptionId : undefined}
      aria-labelledby={titleId}
      className={cn(
        "dashboard-dialog max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--background)] p-0 text-[var(--foreground)] shadow-2xl",
        side === "center" && "m-auto",
        side === "left" &&
          "dashboard-dialog-left m-0 h-dvh max-h-dvh max-w-72 rounded-none border-y-0 border-l-0",
        panelClassName,
      )}
      onCancel={(event) => {
        event.preventDefault()
        onOpenChange(false)
      }}
      onClose={(event) => {
        if (event.currentTarget.open || !event.currentTarget.isConnected) return
        if (open) onOpenChange(false)
        onAfterClose?.()
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return
        event.preventDefault()
        onOpenChange(false)
      }}
      ref={attachDialog}
      role={role}
    >
      <header className="relative shrink-0 border-b border-[var(--border)] p-5 pr-16">
        <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-[var(--secondary)]" id={titleId}>
              {title}
            </h2>
            {description ? (
              <p className="mt-1 text-sm text-[var(--foreground)]" id={descriptionId}>
                {description}
              </p>
            ) : null}
          </div>
          {headerMeta ? <div className="shrink-0 self-end sm:pt-1">{headerMeta}</div> : null}
        </div>
        <Button
          aria-label="Close"
          className="absolute top-4 right-4"
          onClick={() => onOpenChange(false)}
          size="icon"
          variant="ghost"
        >
          <X aria-hidden="true" className="size-5" />
        </Button>
      </header>
      <div
        aria-label={`${title} content`}
        className={cn("min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6", contentClassName)}
        tabIndex={0}
      >
        {children}
      </div>
      {footer ? (
        <footer
          className={cn(
            "shrink-0 border-t border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5",
            footerClassName,
          )}
        >
          {footer}
        </footer>
      ) : null}
    </dialog>
  )
}
