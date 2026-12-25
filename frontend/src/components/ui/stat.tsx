import type { ReactNode } from "react"
import { cn } from "../../lib/utils"

/** One figure at the top of a page, on a tint of its own. */
export function Stat({ tint, label, action, children }: { tint: string; label: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className={cn("min-w-0 rounded-xl px-4 py-3", tint)}>
      <div className="flex min-h-6 items-center justify-between gap-2">
        <p className="text-[13px] text-zinc-600">{label}</p>
        {action}
      </div>
      <p className="mt-0.5 text-lg font-semibold tabular-nums text-zinc-900">{children}</p>
    </div>
  )
}
