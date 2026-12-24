import { Pencil } from "lucide-react"

import LoadFailed from "../../components/ui/load-failed"
import { useT } from "../../lib/i18n"
import { Nothing, hm, useCall } from "./shared"

interface Appointment { name: string; starts_at: string; ends_at: string; who: string; room: string; status: string; treatment: string }
interface Row {
  therapist: string; therapist_name: string; off: boolean; hours: string[] | null; breaks: string[]
  appointments: Appointment[]
}

/** Each therapist's day: off, working hours, breaks and appointments. */
export function TherapistDay({ property, day, onEdit }: { property: string; day: string; onEdit?: (therapist: string) => void }) {
  const { t } = useT()
  const { data, error, reload } = useCall<Row[]>("kamra.recreation.therapist_day", { property, day })
  if (error) return <LoadFailed onRetry={reload} />
  if (!data) return null
  if (!data.length) return <Nothing>{t("No therapists yet.")}</Nothing>
  return (
    <div className="grid items-start gap-3 @[32rem]:grid-cols-2 @[56rem]:grid-cols-3">
      {data.map((r) => (
        <div key={r.therapist} className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-medium text-zinc-900">{r.therapist_name}</h3>
            {onEdit ? (
              <button type="button" className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-brand-600"
                aria-label={t("Edit {v0}", { v0: r.therapist_name })} onClick={() => onEdit(r.therapist)}>
                <Pencil className="size-4" aria-hidden />
              </button>
            ) : null}
          </div>
          <p className="text-zinc-600">
            {r.off ? t("Day off")
              : r.hours === null ? t("No set hours")
              : r.hours.length ? t("Works {v0}", { v0: r.hours.join(", ") }) : t("Not working today")}
            {!r.off && r.breaks.length > 0 && ` · ${t("Breaks {v0}", { v0: r.breaks.join(", ") })}`}
          </p>
          <ul className="mt-2 space-y-1.5">
            {r.appointments.map((a) => (
              <li key={a.name} className="rounded-lg bg-zinc-50 px-3 py-1.5 text-zinc-900">
                <span className="tabular-nums">{hm(a.starts_at)}-{hm(a.ends_at)}</span> · {a.who}
                <span className="block text-zinc-600">{a.treatment || t("Session")} · {a.room} · {t(a.status)}</span>
              </li>
            ))}
            {!r.appointments.length && !r.off ? <li className="text-zinc-600">{t("No appointments.")}</li> : null}
          </ul>
        </div>
      ))}
    </div>
  )
}
