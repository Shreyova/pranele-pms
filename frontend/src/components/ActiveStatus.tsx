import { CircleCheck, CircleSlash } from "lucide-react"
import { useT } from "../lib/i18n"

/** Active or Disabled, for a list of rules that can be switched off. */
export default function ActiveStatus({ disabled }: { disabled: unknown }) {
  const { t } = useT()
  const off = Number(disabled) > 0
  const Icon = off ? CircleSlash : CircleCheck
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap align-middle text-zinc-700">
      <Icon className={off ? "size-3.5 shrink-0 text-zinc-400" : "size-3.5 shrink-0 text-emerald-600"} aria-hidden />
      {t(off ? "Disabled" : "Active")}
    </span>
  )
}
