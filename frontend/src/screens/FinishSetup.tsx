/** Finish setting up: what is done and what is left for this property,
 *  with a link to do each and one to its guide. Reached from Quick setup
 *  and from the banner until everything is done. */
import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Check } from "lucide-react"
import { InfoTip } from "../components/InfoTip"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { call, getCurrentProperty } from "../lib/api"
import { useT } from "../lib/i18n"
import { serverError } from "../lib/resource"
import { cn } from "../lib/utils"
import { UsageSetupCard } from "./settings/UsageReportingPage"

export interface ChecklistItem {
  key: string
  label: string
  done: boolean
  detail: string
  to: string
  doc: string | null
}

export interface Checklist {
  items: ChecklistItem[]
  done: number
  total: number
  percent: number
}

export default function FinishSetup() {
  const { t } = useT()
  const [data, setData] = useState<Checklist | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const load = useCallback(() => {
    setErr(null)
    call<Checklist>("kamra.onboarding.setup_checklist", { property: getCurrentProperty() })
      .then(setData)
      .catch((e) => setErr(serverError(e)))
  }, [])
  useEffect(load, [load])

  return (
    <div className="space-y-5">
      <PageTitle>{t("Finish setting up")}</PageTitle>
      {err && <LoadFailedBanner error={err} onRetry={load} />}
      {!data && !err && <p className="py-10 text-center text-sm text-zinc-600">{t("Loading…")}</p>}
      {data && (
        <section aria-labelledby="setup-progress" className="rounded-xl border border-zinc-200 bg-white shadow-sm">
          <header className="rounded-t-xl border-b border-zinc-200 bg-blue-50/70 px-5 py-3 dark:bg-blue-500/10">
            <div className="flex items-center gap-1.5">
              <h2 id="setup-progress" className="text-sm font-semibold text-zinc-900">
                {t("{done} of {total} done", { done: data.done, total: data.total })}
              </h2>
              <InfoTip label="Finish setting up">
                {t("Your property is created. These are the things still to do, in any order. Each one links to where you do it.")}
              </InfoTip>
              <span className="ms-auto text-sm font-semibold tabular-nums text-brand-700">{data.percent}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-200" aria-hidden>
              <div className="h-full rounded-full bg-brand-600" style={{ width: `${data.percent}%` }} />
            </div>
          </header>
          <ul className="divide-y divide-zinc-100">
            {data.items.map((i) => (
              <li key={i.key} className="flex items-center gap-3 px-5 py-3">
                <span
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-full",
                    i.done ? "bg-emerald-600 text-white" : "border-2 border-zinc-300",
                  )}
                >
                  {i.done && <Check className="size-3.5" aria-label={t("Done")} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <span className={i.done ? "text-zinc-500 line-through" : "text-zinc-900"}>{t(i.label)}</span>
                    {i.doc && <InfoTip doc={i.doc}>{t(i.detail)}</InfoTip>}
                  </p>
                  <p className="text-xs text-zinc-600">{t(i.detail)}</p>
                </div>
                {!i.done && (
                  <Link to={i.to} aria-label={`${t("Do it")}: ${t(i.label)}`}
                    className="shrink-0 rounded-lg bg-brand-50 px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-100">
                    {t("Do it")} <span className="inline-block rtl:-scale-x-100" aria-hidden>→</span>
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <UsageSetupCard prefill={{}} />
    </div>
  )
}
