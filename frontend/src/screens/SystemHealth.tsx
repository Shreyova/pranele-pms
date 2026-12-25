import { useCallback, useEffect, useState, type ReactNode } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  CircleArrowUp,
  ExternalLink,
  HeartPulse,
  Info,
  ListChecks,
  RefreshCw,
  XCircle,
} from "lucide-react"
import { InfoTip } from "../components/InfoTip"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { call } from "../lib/api"
import { useT } from "../lib/i18n"
import { serverError } from "../lib/resource"
import { cn } from "../lib/utils"
import { SettingsCard, cardBody } from "./settings/SettingsCard"

type CheckStatus = "passed" | "attention" | "failed" | "info"

type HealthCheck = {
  id: string
  title: string
  status: CheckStatus
  detail: string
  link?: string | null
}

type HealthPayload = {
  overall: CheckStatus
  summary: Record<CheckStatus, number>
  installed: { kamra: string; frappe: string | null; site: string }
  latest: {
    ok: boolean
    tag: string | null
    name: string | null
    url: string
    published_at: string | null
    error?: string | null
    body_preview?: string
  }
  upgrade: {
    docs: string
    releases: string
    docker_latest: string
    docker_nightly: string
    bench: string
    note: string
  }
  checks: HealthCheck[]
}

const STATUS_STYLE: Record<
  CheckStatus,
  { label: string; dot: string; text: string; Icon: typeof CheckCircle2 }
> = {
  passed: {
    label: "Passed",
    dot: "bg-emerald-500",
    text: "text-emerald-700",
    Icon: CheckCircle2,
  },
  attention: {
    label: "Needs attention",
    dot: "bg-rose-500",
    text: "text-rose-700",
    Icon: AlertTriangle,
  },
  failed: {
    label: "Failed",
    dot: "bg-rose-600",
    text: "text-rose-800",
    Icon: XCircle,
  },
  info: {
    label: "Info",
    dot: "bg-brand-600",
    text: "text-brand-700",
    Icon: Info,
  },
}

function StatusPill({ status }: { status: CheckStatus }) {
  const { t } = useT()
  const s = STATUS_STYLE[status]
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 text-xs font-medium", s.text)}>
      <span className={cn("size-2 rounded-full", s.dot)} aria-hidden />
      {t(s.label)}
    </span>
  )
}

export default function SystemHealth() {
  const { t } = useT()
  const [data, setData] = useState<HealthPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (refresh = false) => {
    setBusy(true)
    setError(null)
    try {
      const out = await call<HealthPayload>("kamra.health.system_health", {
        refresh: refresh ? 1 : 0,
      })
      setData(out)
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    void load(false)
  }, [load])

  const link = "inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
  const command = "block whitespace-pre-wrap break-all rounded-lg bg-zinc-100 px-3 py-2 font-mono text-xs text-zinc-800"
  return (
    <div className="space-y-5">
      <PageTitle>{t("System Health")}</PageTitle>
      <div className="flex items-center justify-between gap-3">
        <InfoTip label="System Health">
          {t("Check the status of this Kamra site and whether a newer open-source release is available.")}
        </InfoTip>
        <Button variant="outline" disabled={busy} onClick={() => void load(true)}>
          <RefreshCw className={cn("size-4", busy && "animate-spin")} aria-hidden />
          {t("Refresh")}
        </Button>
      </div>

      {error && <LoadFailedBanner error={error} onRetry={() => void load(true)} />}
      {!data && !error && <p className="py-10 text-center text-sm text-zinc-600">{t("Loading…")}</p>}

      {data && (
        <>
          <SettingsCard id="health-overview" icon={HeartPulse} title="Overview"
            action={<StatusPill status={data.overall === "info" ? "passed" : data.overall} />}>
            <dl className="grid divide-zinc-100 max-sm:divide-y sm:grid-cols-3 sm:divide-x rtl:divide-x-reverse">
              <Fact title={t("Installed")} value={`kamra ${data.installed.kamra || "-"}`}>
                Frappe {data.installed.frappe ?? "-"}
              </Fact>
              <Fact title={t("Latest on GitHub")} value={data.latest.tag ?? t("Unavailable")}>
                {data.latest.url && (
                  <a href={data.latest.url} target="_blank" rel="noreferrer" className={link}>
                    {t("Release notes")}<ExternalLink className="size-3" aria-hidden />
                  </a>
                )}
              </Fact>
              <Fact title={t("Site")} value={data.installed.site} />
            </dl>
          </SettingsCard>

          <SettingsCard id="health-checks" icon={ListChecks} tone={1} title="Checks">
            {data.checks.map((c) => {
              const { Icon, text } = STATUS_STYLE[c.status]
              return (
                <div key={c.id} className="flex items-start gap-3 px-5 py-3">
                  <Icon className={cn("mt-0.5 size-4 shrink-0", text)} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-sm font-medium text-zinc-800">
                      {t(c.title)}
                      {c.link && (
                        <a
                          href={c.link}
                          target={c.link.startsWith("http") ? "_blank" : undefined}
                          rel="noreferrer"
                          className="text-zinc-500 hover:text-brand-700"
                          aria-label={t("Open details")}
                        >
                          <ExternalLink className="size-3.5" aria-hidden />
                        </a>
                      )}
                    </p>
                    <p className="mt-0.5 break-words text-xs leading-relaxed text-zinc-600">{t(c.detail)}</p>
                  </div>
                  <StatusPill status={c.status} />
                </div>
              )
            })}
          </SettingsCard>

          <SettingsCard id="health-upgrade" icon={CircleArrowUp} tone={2} title="How to upgrade">
            <div className={cn(cardBody, "text-zinc-700")}>
              <p>{t(data.upgrade.note)}</p>
              <div className="space-y-1">
                <p className="font-medium text-zinc-800">{t("Docker (self-host)")}</p>
                <code dir="ltr" className={command}>docker pull {data.upgrade.docker_latest}</code>
                <p className="text-xs text-zinc-600">
                  {t("Then recreate the stack / run migrate. Nightly channel")}:{" "}
                  <code dir="ltr" className="break-all font-mono">{data.upgrade.docker_nightly}</code>
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-medium text-zinc-800">{t("Bench")}</p>
                <code dir="ltr" className={command}>{data.upgrade.bench}</code>
              </div>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 px-5 py-3 text-sm">
              {([
                ["GitHub releases", data.upgrade.releases],
                ["Self-hosting docs", data.upgrade.docs],
                ["Going back (downgrade)", "https://kamrapms.com/docs/quickstart#going-back-downgrade"],
              ]).map(([label, href]) => (
                <a key={label} href={href} target="_blank" rel="noreferrer" className={link}>
                  {t(label)}<ExternalLink className="size-3.5" aria-hidden />
                </a>
              ))}
            </div>
          </SettingsCard>
        </>
      )}
    </div>
  )
}

function Fact({ title, value, children }: { title: string; value: string; children?: ReactNode }) {
  return (
    <div className="min-w-0 px-5 py-4">
      <dt className="text-xs text-zinc-600">{title}</dt>
      <dd className="mt-0.5 truncate text-sm font-semibold text-zinc-900" title={value}>{value}</dd>
      {children ? <dd className="mt-0.5 text-xs text-zinc-600">{children}</dd> : null}
    </div>
  )
}
