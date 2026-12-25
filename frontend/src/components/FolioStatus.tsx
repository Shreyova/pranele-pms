import { CircleCheck, CircleDot } from "lucide-react"

import { useT } from "../lib/i18n"
import { cn } from "../lib/utils"

/** Whether a bill is still open or closed, as a sign and the word. */
export default function FolioStatus({ status }: { status: string }) {
  const { t } = useT()
  const open = status === "Open"
  const Icon = open ? CircleDot : CircleCheck
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-zinc-700">
      <Icon className={cn("size-3.5 shrink-0", open ? "text-amber-600" : "text-emerald-600")} aria-hidden />
      {t(status)}
    </span>
  )
}
