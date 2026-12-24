import type { ReactNode } from "react"
import { cn } from "../../lib/utils"

/** A figure, or its place while it loads. */
export function Figure({ ready, children, className }: { ready: boolean; children: ReactNode; className?: string }) {
  return ready ? <>{children}</> : (
    <span aria-hidden className={cn("inline-block h-[0.9em] w-16 animate-pulse rounded bg-zinc-100 align-middle", className)} />
  )
}
