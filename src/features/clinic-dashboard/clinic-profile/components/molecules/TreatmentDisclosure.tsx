import { ChevronDown } from "lucide-react"
import type { ReactNode } from "react"

export function TreatmentDisclosure({
  children,
  label,
  preview,
  secondary = false,
}: Readonly<{
  children: ReactNode
  label: string
  preview?: string
  secondary?: boolean
}>) {
  return (
    <details className="group min-w-0">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-sm py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] [&::-webkit-details-marker]:hidden">
        <span
          className={
            secondary ? "flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5" : "grid min-w-0 gap-0.5"
          }
        >
          <span
            className={
              secondary
                ? "text-sm font-bold text-[var(--primary)]"
                : "text-sm font-semibold text-[var(--foreground)]"
            }
          >
            {label}
          </span>
          {preview ? (
            <span className={secondary ? "text-sm" : "truncate text-sm group-open:hidden"}>{preview}</span>
          ) : null}
        </span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180" />
      </summary>
      <div className="grid gap-4 pb-4">{children}</div>
    </details>
  )
}
