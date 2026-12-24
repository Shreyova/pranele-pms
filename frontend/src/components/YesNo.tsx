import { CircleCheck, CircleSlash } from "lucide-react"
import { t } from "../lib/i18n"
import { cn } from "../lib/utils"

/** A 0/1 field in a list: Yes or No with a sign, instead of the number. */
export default function YesNo({ on }: { on: boolean }) {
  const Icon = on ? CircleCheck : CircleSlash
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-zinc-700">
      <Icon className={cn("size-3.5 shrink-0", on ? "text-emerald-600" : "text-zinc-400")} aria-hidden />
      {t(on ? "Yes" : "No")}
    </span>
  )
}
