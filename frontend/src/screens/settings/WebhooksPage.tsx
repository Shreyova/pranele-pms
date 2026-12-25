import { useCallback, useEffect, useRef, useState } from "react"
import {
  Check, CheckCircle2, CircleX, Clock, Copy, History, Plus, RefreshCw, RotateCcw, Send, ShieldCheck, Trash2, Webhook,
  type LucideIcon,
} from "lucide-react"

import { Badge } from "../../components/ui/badge"
import { Button } from "../../components/ui/button"
import { Problem } from "../../components/ui/section-card"
import { call } from "../../lib/api"
import { useT, t as translate } from "../../lib/i18n"
import { serverError } from "../../lib/resource"
import { dayTime } from "../../lib/shortDay"
import { cn } from "../../lib/utils"
import { inputCls, Switch } from "./ModulePage"
import { Done, SettingsCard, cardBody } from "./SettingsCard"


/** Outbound webhooks: per-property endpoints that receive signed event
 *  notifications, and the delivery log. Backend: kamra.webhooks (Hotel
 *  Admin / System Manager only). Secrets are shown once, never listed. */

interface EventDef {
  event: string
  description: string
}

interface Hook {
  name: string
  label: string | null
  url: string
  active: number
  events: string[]
  has_secret: boolean
  last_status: string | null
  last_delivery_on: string | null
  consecutive_failures: number
}

interface Delivery {
  name: string
  webhook: string
  event: string
  event_id: string
  status: "Pending" | "Delivered" | "Retrying" | "Failed"
  attempts: number
  response_code: number | null
  duration_ms: number | null
  last_error: string | null
  next_retry_at: string | null
  creation: string
}

const STATUS: Record<Delivery["status"], { tone: "green" | "amber" | "rose" | "zinc"; icon: LucideIcon }> = {
  Delivered: { tone: "green", icon: CheckCircle2 },
  Retrying: { tone: "amber", icon: RotateCcw },
  Failed: { tone: "rose", icon: CircleX },
  Pending: { tone: "zinc", icon: Clock },
}

const M = "kamra.webhooks."

/** A message meant for the user as-is (serverError would hide it behind a
 *  generic "something went wrong"). */
class ShownError extends Error {}

function SecretOnce({ secret, onDone }: { secret: string; onDone: () => void }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  return (
    <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
      <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
        {t("Signing secret - copy it now. It won't be shown again.")}
      </p>
      <div className="flex items-stretch gap-2">
        <code dir="ltr" className="flex-1 select-all overflow-x-auto rounded-md bg-white px-3 py-2 font-mono text-xs text-zinc-800">
          {secret}
        </code>
        <Button
          variant="outline"
          onClick={() => {
            navigator.clipboard?.writeText(secret)
            setCopied(true)
          }}
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? t("Copied") : t("Copy")}
        </Button>
      </div>
      <Button variant="ghost" onClick={onDone}>
        {t("I've stored it")}
      </Button>
    </div>
  )
}

function HookForm({
  property, events, hook, onSaved, onCancel,
}: {
  property: string
  events: EventDef[]
  hook: Hook | null
  onSaved: (secret: string | null) => void
  onCancel: () => void
}) {
  const { t } = useT()
  const [label, setLabel] = useState(hook?.label ?? "")
  const [url, setUrl] = useState(hook?.url ?? "https://")
  const [picked, setPicked] = useState<string[]>(hook?.events ?? events.map((e) => e.event))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    setBusy(true)
    setError(null)
    try {
      const out = await call<Hook & { secret: string | null }>(`${M}save_webhook`, {
        property, url, events: picked, label, active: hook ? hook.active : 1,
        name: hook?.name,
      })
      onSaved(out.secret)
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="space-y-4 bg-zinc-50 px-5 py-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-sm font-medium text-zinc-800">{t("Label")}</span>
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t("e.g. Door lock middleware")}
            className={inputCls}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-sm font-medium text-zinc-800">{t("Endpoint URL (HTTPS)")}</span>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            dir="ltr"
            className={cn(inputCls, "font-mono text-xs leading-5")}
          />
        </label>
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-zinc-800">{t("Events")}</legend>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {events.map((ev) => (
            <label key={ev.event} className="flex items-start gap-2 rounded-md px-1 py-1 text-sm hover:bg-white">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-brand-600"
                checked={picked.includes(ev.event)}
                onChange={(e) =>
                  setPicked((p) => (e.target.checked ? [...p, ev.event] : p.filter((x) => x !== ev.event)))
                }
              />
              <span>
                <code className="font-mono text-xs text-zinc-800">{ev.event}</code>
                <span className="block text-xs text-zinc-600">{t(ev.description)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Problem text={error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !picked.length}>
          {busy ? t("Saving…") : hook ? t("Save") : t("Add webhook")}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t("Cancel")}
        </Button>
      </div>
    </form>
  )
}

export function WebhooksPage({ property }: { property: string }) {
  const { t } = useT()
  const [events, setEvents] = useState<EventDef[]>([])
  const [hooks, setHooks] = useState<Hook[] | null>(null)
  const [log, setLog] = useState<Delivery[]>([])
  const [statusFilter, setStatusFilter] = useState("")
  const [editing, setEditing] = useState<Hook | "new" | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [payload, setPayload] = useState<string>("")
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // only the answer to the filter picked last counts
  const asked = useRef("")
  const load = useCallback(() => {
    asked.current = statusFilter
    call<Hook[]>(`${M}list_webhooks`, { property })
      .then(setHooks)
      .catch((e) => setError(serverError(e)))
    call<Delivery[]>(`${M}webhook_deliveries`, { property, status: statusFilter || undefined, limit: 50 })
      .then((rows) => { if (asked.current === statusFilter) setLog(rows) })
      .catch((e) => setError(serverError(e)))
  }, [property, statusFilter])

  useEffect(() => {
    call<EventDef[]>(`${M}webhook_events`).then(setEvents).catch(() => setEvents([]))
  }, [])
  useEffect(load, [load])

  const [busy, setBusy] = useState(false)
  async function act(fn: () => Promise<unknown>, done?: string) {
    setBusy(true)
    setError(null)
    setNote(null)
    try {
      await fn()
      if (done) setNote(done)
      load()
    } catch (e) {
      setError(e instanceof ShownError ? translate(e.message) : serverError(e))
    } finally {
      setBusy(false)
    }
  }

  const hookLabel = (name: string) => {
    const h = hooks?.find((x) => x.name === name)
    return h?.label || h?.url || name
  }

  async function showPayload(d: Delivery) {
    if (open === d.name) return setOpen(null)
    setError(null)
    try {
      const r = await call<{ payload: string }>(`${M}delivery_detail`, { delivery: d.name })
      try {
        setPayload(JSON.stringify(JSON.parse(r.payload), null, 2))
      } catch {
        setPayload(r.payload)
      }
      setOpen(d.name)
    } catch (e) {
      setError(serverError(e))
    }
  }

  if (!hooks) {
    if (error) return <Problem text={error} />
    return <p className="py-10 text-center text-sm text-zinc-600">{t("Loading…")}</p>
  }
  const link = "inline-flex items-center gap-1 rounded text-xs font-medium text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"

  return (
    <div className="space-y-4">
      <Problem text={error} />
      <Done>{note}</Done>
      {secret && <SecretOnce key={secret} secret={secret} onDone={() => setSecret(null)} />}

      <SettingsCard id="card-endpoints" icon={Webhook} title="Endpoints"
        tip="Kamra POSTs a signed JSON event to each endpoint. Failed deliveries are retried for about 8 hours."
        action={editing === null ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden /> {t("Add webhook")}
          </Button>
        ) : undefined}>
        {editing === "new" && (
          <HookForm
            property={property}
            events={events}
            hook={null}
            onCancel={() => setEditing(null)}
            onSaved={(s) => {
              setEditing(null)
              setSecret(s)
              load()
            }}
          />
        )}
        {hooks.length === 0 && editing === null && (
          <p className="px-5 py-4 text-sm text-zinc-600">
            {t("No webhooks yet. Add one to send bookings, check-ins, folio postings and the night audit to another system.")}
          </p>
        )}
        {hooks.map((h) =>
          editing !== null && editing !== "new" && editing.name === h.name ? (
            <HookForm
              key={h.name}
              property={property}
              events={events}
              hook={h}
              onCancel={() => setEditing(null)}
              onSaved={() => {
                setEditing(null)
                load()
              }}
            />
          ) : (
            <div key={h.name} className="px-5 py-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-zinc-900">{h.label || t("Webhook")}</p>
                  <p dir="ltr" className="font-mono text-xs text-zinc-600 [overflow-wrap:anywhere] rtl:text-end">{h.url}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {h.events.map((e) => (
                      <Badge key={e} tone="brand">{e}</Badge>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-zinc-600">
                    {h.last_status
                      ? t("Last delivery: {status}", { status: t(h.last_status) })
                      : t("Nothing sent yet")}
                    {h.consecutive_failures > 0 && (
                      <span className="ms-2 inline-flex items-center gap-1 font-medium text-rose-700">
                        <CircleX className="size-3.5" aria-hidden />
                        {t("{n} failures in a row", { n: String(h.consecutive_failures) })}
                      </span>
                    )}
                  </p>
                </div>
                <span className="flex items-center gap-2 text-xs text-zinc-600">
                  <span aria-hidden>{h.active ? t("Active") : t("Off")}</span>
                  <Switch
                    on={!!h.active}
                    label={t("Active")}
                    disabled={busy}
                    onToggle={() =>
                      act(() =>
                        call(`${M}save_webhook`, {
                          property, url: h.url, events: h.events, label: h.label,
                          active: h.active ? 0 : 1, name: h.name,
                        }),
                      )
                    }
                  />
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={!h.active || busy}
                  onClick={() =>
                    act(async () => {
                      const r = await call<{ status: string; response_code: number | null; error: string | null }>(
                        `${M}send_test_event`, { name: h.name, property },
                      )
                      if (r.status !== "Delivered")
                        throw new ShownError(`${t("Test failed")}: ${r.error ?? r.status}`)
                    }, t("Test event delivered."))
                  }
                >
                  <Send className="size-4" aria-hidden /> {t("Send test")}
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => setEditing(h)}>
                  {t("Edit")}
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    if (!confirm(t("Rotate the signing secret? The receiver must switch to the new one.")))
                      return
                    act(async () => {
                      const r = await call<{ secret: string }>(`${M}rotate_webhook_secret`, {
                        name: h.name, property,
                      })
                      setSecret(r.secret)
                    })
                  }}
                >
                  <RefreshCw className="size-4" aria-hidden /> {t("Rotate secret")}
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  className="text-rose-700!"
                  onClick={() => {
                    if (!confirm(t("Delete this webhook and its delivery log?"))) return
                    act(() => call(`${M}delete_webhook`, { name: h.name, property }))
                  }}
                >
                  <Trash2 className="size-4" aria-hidden /> {t("Delete")}
                </Button>
              </div>
            </div>
          ),
        )}
      </SettingsCard>

      <SettingsCard id="card-deliveries" icon={History} tone={1} title="Delivery log"
        action={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label={t("Filter by status")}
            className={cn(inputCls, "w-auto!")}
          >
            <option value="">{t("All")}</option>
            {(["Delivered", "Retrying", "Failed", "Pending"] as const).map((s) => (
              <option key={s} value={s}>{t(s)}</option>
            ))}
          </select>
        }>
        {log.length === 0 && <p className="px-5 py-4 text-sm text-zinc-600">{t("No deliveries yet.")}</p>}
        {log.map((d) => {
          const { tone, icon: Icon } = STATUS[d.status]
          return (
            <div key={d.name} className="px-5 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Badge tone={tone} className="gap-1"><Icon className="size-3.5" aria-hidden />{t(d.status)}</Badge>
                <code className="font-mono text-xs text-zinc-800">{d.event}</code>
                <span className="min-w-0 text-xs text-zinc-600 [overflow-wrap:anywhere]">{hookLabel(d.webhook)}</span>
                <span className="ms-auto text-xs tabular-nums text-zinc-600">
                  {dayTime(d.creation)}
                  {d.response_code ? ` · HTTP ${d.response_code}` : ""}
                  {` · ${t("{n} attempts", { n: String(d.attempts) })}`}
                </span>
              </div>
              {d.last_error && d.status !== "Delivered" && (
                <p className="mt-1 text-xs text-rose-700 [overflow-wrap:anywhere]">{d.last_error}</p>
              )}
              {d.status === "Retrying" && d.next_retry_at && (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                  {t("Next try {at}", { at: dayTime(d.next_retry_at) })}
                </p>
              )}
              <div className="mt-1.5 flex gap-4">
                <button type="button" className={link} aria-expanded={open === d.name} onClick={() => void showPayload(d)}>
                  {open === d.name ? t("Hide payload") : t("Payload")}
                </button>
                {d.status !== "Pending" && (
                  <button
                    type="button"
                    className={link}
                    disabled={busy}
                    onClick={() =>
                      act(() => call(`${M}resend_delivery`, { delivery: d.name }), t("Queued to resend."))
                    }
                  >
                    <RotateCcw className="size-3" aria-hidden /> {t("Resend")}
                  </button>
                )}
              </div>
              {open === d.name && (
                <pre dir="ltr" className="mt-2 max-h-72 overflow-auto rounded-lg bg-zinc-100 p-3 text-xs text-zinc-800">
                  {payload}
                </pre>
              )}
            </div>
          )
        })}
      </SettingsCard>

      <SettingsCard id="card-verifying" icon={ShieldCheck} tone={2} title="Verifying a delivery">
        <div className={cn(cardBody, "text-zinc-700")}>
          <p>
            {t("Each request carries X-Kamra-Event, X-Kamra-Event-Id, X-Kamra-Timestamp and X-Kamra-Signature. Recompute the signature over the raw body and reject old timestamps:")}
          </p>
          <pre dir="ltr" className="overflow-x-auto rounded-lg bg-zinc-100 p-3 text-xs leading-relaxed text-zinc-800">
{`expected = "sha256=" + HMAC_SHA256(secret, timestamp + "." + raw_body).hex()
valid = constant_time_equal(expected, X-Kamra-Signature)
        and abs(now - timestamp) < 300`}
          </pre>
          <p className="text-xs text-zinc-600">
            {t("Answer 2xx within 10 seconds. Retries keep the same event id, so ignore ids you've already processed.")}{" "}
            <a
              href="https://kamrapms.com/docs/integrations"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-brand-700 hover:underline"
            >
              {t("Integrations guide")} →
            </a>
          </p>
        </div>
      </SettingsCard>
    </div>
  )
}
