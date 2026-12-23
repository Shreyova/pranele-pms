import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { cn } from "../lib/utils"

/** One big number on a faint tint: the figure, a quiet line, and a chip for
 *  what still needs doing. Links somewhere when `to` is given. */
export default function DayCard({ tint, icon, label, value, sub, chip, to }: {
  tint: string
  icon: ReactNode
  label: string
  value: ReactNode
  sub?: string
  chip?: string
  to?: string
}) {
  const box = cn("flex min-w-0 flex-col gap-1 rounded-xl p-4", tint)
  const inside = (
    <>
      <span className="flex items-center gap-2 text-[13px] font-medium text-zinc-600">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      <span className="truncate text-xl font-semibold tracking-tight tabular-nums @md:text-2xl @3xl:text-3xl text-zinc-900">{value}</span>
      {sub ? <span className="text-xs text-zinc-600">{sub}</span> : null}
      {chip ? (
        <span className="mt-auto self-start rounded-full bg-white/70 px-2 py-0.5 text-xs font-medium text-zinc-700">{chip}</span>
      ) : null}
    </>
  )
  return to
    ? <Link to={to} className={cn(box, "transition-shadow hover:shadow-md")}>{inside}</Link>
    : <div className={box}>{inside}</div>
}
