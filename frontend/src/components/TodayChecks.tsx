import { useEffect, useState, type ReactNode } from "react"
import { CircleCheck, Globe, Moon, TriangleAlert } from "lucide-react"
import { Link } from "react-router-dom"

import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useT, uiDateLocale } from "../lib/i18n"
import { arrivalTime } from "../lib/timeChoices"

interface Connection {
  name: string
  provider: string
  active: 0 | 1
  last_push: string
  last_push_status: string | null
}

function Tile({ to, icon, title, sub, end }: {
  to: string
  icon: ReactNode
  title: string
  sub: string
  end?: ReactNode
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-sm transition-colors hover:border-brand-300"
    >
      <span className="shrink-0 text-zinc-500">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-zinc-900">{title}</span>
        <span className="block truncate text-xs text-zinc-500">{sub}</span>
      </span>
      {end}
    </Link>
  )
}

/** Two things that run by themselves, each with whether it is fine: the
 *  channel manager and the Daily close. Only for who may open them. */
export default function TodayChecks({ refreshKey }: { refreshKey: number }) {
  const { t } = useT()
  const { allowed } = useAuth()
  const seesChannels = allowed("Channel Manager Connection", "view_channels")
  const seesClose = allowed("Night Audit Run", "schedule_audit")
  const [channels, setChannels] = useState<Connection[]>([])
  const [close, setClose] = useState<{ next_run: string | null } | null>(null)

  useEffect(() => {
    let live = true
    const property = getCurrentProperty()
    if (seesChannels)
      call<Connection[]>("kamra.channel_manager.connection_status", { property })
        .then((r) => live && setChannels(r.filter((c) => c.active)))
        .catch(() => live && setChannels([]))
    if (seesClose)
      call<{ next_run: string | null }>("kamra.night_audit.night_audit_schedule", { property })
        .then((r) => live && setClose(r))
        .catch(() => live && setClose(null))
    return () => {
      live = false
    }
  }, [seesChannels, seesClose, refreshKey])

  if (!channels.length && !close) return null
  const failed = channels.filter((c) => c.last_push_status?.startsWith("FAILED"))
  const waiting = channels.filter((c) => !c.last_push)
  const lastPush = channels.map((c) => c.last_push).filter(Boolean).sort().pop()
  const when = lastPush
    ? new Date(lastPush.replace(" ", "T")).toLocaleString(uiDateLocale(undefined), {
        day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
      })
    : ""
  return (
    <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]">
      {channels.length ? (
        <Tile
          to="/channel-manager"
          icon={<Globe className="size-5" aria-hidden />}
          title={failed.length ? t("Channels need a look") : waiting.length ? t("Channels not sent yet") : t("Channels in sync")}
          sub={[[...new Set((failed.length ? failed : channels).map((c) => c.provider))].join(", "), when].filter(Boolean).join(" · ")}
          end={failed.length || waiting.length
            ? <TriangleAlert className="size-5 shrink-0 text-amber-600" aria-hidden />
            : <CircleCheck className="size-5 shrink-0 text-emerald-600" aria-hidden />}
        />
      ) : null}
      {close ? (
        <Tile
          to="/end-of-day"
          icon={<Moon className="size-5" aria-hidden />}
          title={t("Daily close")}
          sub={close.next_run
            ? t("Runs by itself at {time}", { time: arrivalTime(close.next_run.slice(11, 16), uiDateLocale(undefined)) })
            : t("Manual only")}
          end={<span className="text-sm font-medium text-brand-700">{t("Review")}</span>}
        />
      ) : null}
    </div>
  )
}
