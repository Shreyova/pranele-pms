import { useCallback, useEffect, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { Bot, CheckCircle2, CircleX, CreditCard, FileCheck2, PlugZap, TriangleAlert, type LucideIcon } from "lucide-react"
import { call } from "../../lib/api"
import {
  createResource,
  listResource,
  serverError,
  updateResource,
} from "../../lib/resource"
import { getTheme, setTheme, type Theme } from "../../lib/theme"
import { getLang, setLang, langDef, type Lang } from "../../lib/dir"
import { useOfferedLanguages, useT, t as translateUI } from "../../lib/i18n"
import { Button } from "../../components/ui/button"
import ImageField from "../../components/ImageField"
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card"
import { Problem } from "../../components/ui/section-card"
import { useLocale } from "../../lib/money"
import { cn } from "../../lib/utils"
import { SettingsCard, cardBody } from "./SettingsCard"


/** Self-contained cards the settings hub (./SettingsHub) places on its
 * module and integration pages: payments, AI, ZATCA, Verify. */

type Doc = Record<string, unknown>

const loading = "py-10 text-center text-sm text-zinc-600"
const inputCls =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

interface Spec {
  field: string
  label: string
  type?: "text" | "number" | "time" | "check" | "select" | "textarea" | "password" | "image"
  options?: string[]
  hint?: string
}

function Field(props: {
  spec: Spec
  value: unknown
  /** something is saved already: an empty password field leaves it alone */
  keep: boolean
  onChange: (v: unknown) => void
}) {
  const { t } = useT()
  const { spec, value, keep, onChange } = props
  if (spec.type === "image")
    return (
      <ImageField
        label={t(spec.label)}
        hint={(spec.hint ? t(spec.hint) : "")}
        value={String(value ?? "")}
        onChange={onChange}
      />
    )
  if (spec.type === "check")
    return (
      <label className="flex items-start gap-2.5 text-sm font-medium text-zinc-800 sm:col-span-2">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-brand-600"
          checked={Boolean(Number(value ?? 0))}
          onChange={(e) => onChange(e.target.checked ? 1 : 0)}
        />
        <span>
          {t(spec.label)}
          {spec.hint && <span className="mt-0.5 block text-xs font-normal text-zinc-600">{t(spec.hint)}</span>}
        </span>
      </label>
    )
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-zinc-800">
        {t(spec.label)}
      </span>
      {spec.type === "select" ? (
        <select
          className={inputCls}
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
        >
          {spec.options?.map((o) => (
            <option key={o} value={o}>
              {o ? t(o) : "-"}
            </option>
          ))}
        </select>
      ) : spec.type === "textarea" ? (
        <textarea
          className={`${inputCls} min-h-20`}
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          className={inputCls}
          type={spec.type ?? "text"}
          autoComplete={spec.type === "password" ? "new-password" : undefined}
          placeholder={spec.type === "password" && keep ? t("unchanged") : undefined}
          value={String(value ?? "")}
          onChange={(e) =>
            onChange(
              spec.type === "number"
                ? e.target.value === ""
                  ? null
                  : Number(e.target.value)
                : e.target.value,
            )
          }
        />
      )}
      {spec.hint && (
        <span className="mt-1 block text-xs text-zinc-600">{t(spec.hint)}</span>
      )}
    </label>
  )
}

/** Save, and what came of it, at the end of a form. */
function SaveBar({ busy, idle, state, onSave, children }: {
  busy: boolean
  /** nothing to save */
  idle?: boolean
  state: "idle" | "saved" | string
  onSave: () => void
  children?: ReactNode
}) {
  const { t } = useT()
  return (
    <div className="flex flex-wrap items-center gap-2 px-5 py-3">
      <Button disabled={busy || idle} onClick={onSave}>{busy ? t("Saving…") : t("Save")}</Button>
      {children}
      {state === "saved" && (
        <span role="status" className="inline-flex items-center gap-1 text-sm text-emerald-700">
          <CheckCircle2 className="size-4" aria-hidden />{t("Saved")}
        </span>
      )}
      {state !== "idle" && state !== "saved" && (
        <div className="min-w-0 flex-1 [&>p]:mb-0"><Problem text={state} /></div>
      )}
    </div>
  )
}

function FormCard(props: {
  id: string
  icon: LucideIcon
  title: string
  description: string
  specs: Spec[]
  doc: Doc
  onSave: (changes: Doc) => Promise<void>
}) {
  const [draft, setDraft] = useState<Doc>({})
  const [busy, setBusy] = useState(false)
  const [state, setState] = useState<"idle" | "saved" | string>("idle")

  const value = (f: string) => (f in draft ? draft[f] : props.doc[f])

  async function save() {
    setBusy(true)
    setState("idle")
    try {
      await props.onSave(draft)
      setDraft({})
      setState("saved")
    } catch (e) {
      setState(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsCard id={props.id} icon={props.icon} title={props.title} tip={props.description}>
      <div className="grid gap-x-6 gap-y-4 px-5 py-4 sm:grid-cols-2">
        {props.specs.map((s) => (
          <Field
            key={s.field}
            spec={s}
            value={value(s.field)}
            keep={!!props.doc.name}
            onChange={(v) => {
              setState("idle")
              setDraft((d) => ({ ...d, [s.field]: v }))
            }}
          />
        ))}
      </div>
      <SaveBar busy={busy} idle={Object.keys(draft).length === 0} state={state} onSave={save} />
    </SettingsCard>
  )
}

export const TIMEZONES = [
  "America/Managua",
  "America/Noronha",
  "America/Sao_Paulo",
  "America/Fortaleza",
  "America/Belem",
  "America/Manaus",
  "America/Cuiaba",
  "America/Rio_Branco",
  "Asia/Aden",
  "Asia/Riyadh",
  "Asia/Dubai",
  "Asia/Muscat",
  "Asia/Kolkata",
  "Asia/Jakarta",
  "Asia/Bangkok",
  "Asia/Singapore",
  "Europe/London",
  "Europe/Paris",
  "Africa/Cairo",
  "Africa/Nairobi",
  "America/New_York",
  "America/Los_Angeles",
  "UTC",
]

const ZATCA_SPECS: Spec[] = [
  { field: "enabled", label: "Generate e-invoices", type: "check",
    hint: "QR code, UBL XML and hash chain on every invoice, credit note and paid outlet bill." },
  { field: "seller_name", label: "Seller name (as registered)" },
  { field: "vat_number", label: "VAT registration number", hint: "15 digits, starts and ends with 3." },
  { field: "cr_number", label: "Commercial Registration (CRN)" },
  { field: "building_number", label: "Building number", hint: "4 digits" },
  { field: "street_name", label: "Street" },
  { field: "district", label: "District" },
  { field: "city_name", label: "City" },
  { field: "postal_code", label: "Postal code", hint: "5 digits" },
  { field: "additional_number", label: "Additional number" },
  { field: "environment", label: "Environment (Phase 2)", type: "select",
    options: ["Sandbox", "Simulation", "Production"] },
  { field: "egs_serial", label: "EGS serial (Phase 2)", hint: "1-Kamra|2-PMS|3-<unit serial>" },
]

/** Saudi e-invoicing (ZATCA / FATOORA): seller details the XML needs, what
 *  is still missing, and how far the invoice chain has run. */
export function ZatcaCard({ property }: { property: string }) {
  const { t } = useT()
  const [info, setInfo] = useState<{
    name: string
    missing: string[]
    issued: number
    last_icv: number
    onboarding_status: string
  } | null>(null)
  const [doc, setDoc] = useState<Doc | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    call<NonNullable<typeof info>>("kamra.api.zatca_settings", { property })
      .then(async (i) => {
        setInfo(i)
        const rows = await listResource("ZATCA Settings", {
          fields: ["name", ...ZATCA_SPECS.map((s) => s.field)],
          filters: [["name", "=", i.name]],
        })
        setDoc(rows[0] ?? {})
      })
      .catch((e) => setError(serverError(e)))
  }, [property])
  useEffect(load, [load])
  if (error) return <Problem text={error} />
  if (!info || !doc) return <p className={loading}>{t("Loading…")}</p>
  const ready = !info.missing.length
  const Sign = ready ? CheckCircle2 : TriangleAlert
  return (
    <div className="space-y-4">
      <div
        className={cn(
          "flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm",
          ready
            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
            : "border-amber-200 bg-amber-50 text-amber-800 dark:text-amber-300",
        )}
      >
        <Sign className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium">
            {ready
              ? t("ZATCA Phase 1 ready - QR and XML on every invoice.")
              : t("ZATCA: still needed for valid e-invoices - {fields}.", { fields: info.missing.join(", ") })}
          </p>
          <p>
            {t("{n} documents issued · last ICV {icv} · Phase 2: {status}.", {
              n: info.issued,
              icv: info.last_icv,
              status: t(info.onboarding_status),
            })}
          </p>
        </div>
      </div>
      <FormCard
        id="card-zatca"
        icon={FileCheck2}
        title="ZATCA e-invoicing"
        description="Saudi Arabia (FATOORA). Seller details printed in every invoice XML."
        specs={ZATCA_SPECS}
        doc={doc}
        onSave={async (changes) => {
          await updateResource("ZATCA Settings", info.name, changes)
          load()
        }}
      />
    </div>
  )
}

/** The gateways on offer come from the property's country pack. */
function gatewaySpecs(gateways: string[]): Spec[] {
  return [
    { field: "enabled", label: "Enabled", type: "check" },
    {
      field: "test_mode",
      label: "Test mode",
      type: "check",
      hint: "generates fake payment links for demos",
    },
    {
      field: "gateway",
      label: "Gateway",
      type: "select",
      options: gateways,
      hint: "money goes straight to this property's own gateway account",
    },
    {
      field: "key_id",
      label: "Key ID / App ID",
      hint: "Razorpay: Account & Settings → API Keys. Cashfree: Developers → API Keys (App ID)",
    },
    { field: "key_secret", label: "Key secret / Secret key", type: "password" },
    {
      field: "webhook_secret",
      label: "Webhook secret",
      type: "password",
      hint: "Razorpay only: set the same secret on the Razorpay webhook. Cashfree signs with the secret key",
    },
  ]
}

type GatewayInfo = {
  gateway: string
  webhook_url: string
  signup_url: string
  needs_webhook: boolean
}

/** Setup help under the Payments card: where the gateway should send
 *  payment events, and a way to open an account if the property has none. */
function GatewayHelp({ property, gateway, hasKeys }: {
  property: string
  gateway: string
  hasKeys: boolean
}) {
  const { t } = useT()
  const [info, setInfo] = useState<GatewayInfo | null>(null)
  useEffect(() => {
    call<GatewayInfo>("kamra.payments.gateway_info", { property, gateway })
      .then(setInfo).catch(() => setInfo(null))
  }, [property, gateway])
  if (!info) return null
  return (
    <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 px-5 py-4 text-sm text-zinc-700">
      {!hasKeys && (
        <p>
          {t("No {gateway} account yet?", { gateway: info.gateway })}{" "}
          <a className="font-medium text-brand-700 underline" href={info.signup_url}
             target="_blank" rel="noopener">{t("Create one free")}</a>
          {" "}{t("and take online payments for advances and bills.")}
        </p>
      )}
      {info.needs_webhook ? (
        <p>
          {t("In Razorpay, add a webhook for the payment_link.paid event pointing to")}{" "}
          <code className="select-all break-all rounded bg-white px-1 py-0.5 text-xs">{info.webhook_url}</code>
        </p>
      ) : (
        <p>
          {t("Nothing to set up in Cashfree: every link reports back to")}{" "}
          <code className="select-all break-all rounded bg-white px-1 py-0.5 text-xs">{info.webhook_url}</code>
          . {t("Guests need a mobile number on their profile to receive a Cashfree link.")}
        </p>
      )}
    </div>
  )
}

/** Kamra Verify (GSTIN lookup, reading a guest's ID) runs on the Kamra
 *  Connect hub and is charged to its wallet - this links the install. */
export function KamraVerifyCard() {
  const { t } = useT()
  const [linked, setLinked] = useState<boolean | null>(null)
  const [key, setKey] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    call<{ linked: boolean }>("kamra.connect.client.status")
      .then((s) => setLinked(s.linked)).catch(() => setLinked(false))
  }, [])
  async function run(method: "link" | "unlink") {
    setBusy(true); setErr(null)
    try {
      const s = await call<{ linked: boolean }>(`kamra.connect.client.${method}`,
        method === "link" ? { connect_key: key } : {})
      setLinked(s.linked); setKey("")
    } catch (e) {
      setErr(serverError(e)); setKey("")
    } finally {
      setBusy(false)
    }
  }
  return (
    <SettingsCard id="card-verify" icon={FileCheck2} title="Kamra Verify"
      tip="Check a company's GSTIN and read a guest's Aadhaar, passport or licence into the profile. Charged per check to your Kamra Connect wallet.">
      <div className={cardBody}>
        {linked === null ? (
          <p className="text-zinc-600">{t("Loading…")}</p>
        ) : linked ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
              <CheckCircle2 className="size-4" aria-hidden />{t("Linked to Kamra Connect.")}
            </span>
            <Button variant="ghost" disabled={busy} onClick={() => run("unlink")}>{t("Unlink")}</Button>
          </div>
        ) : (
          <form className="flex max-w-xl gap-2" onSubmit={(e) => { e.preventDefault(); void run("link") }}>
            <input className={inputCls} type="password" autoComplete="new-password" value={key}
                   placeholder={t("Connect key")} aria-label={t("Connect key")}
                   onChange={(e) => setKey(e.target.value)} />
            <Button type="submit" disabled={busy || !key.trim()}>{t("Link")}</Button>
          </form>
        )}
        <Problem text={err} />
      </div>
    </SettingsCard>
  )
}

type AiPreset = {
  id: string
  label: string
  base_url: string
  model: string
  hint: string
  processor_note?: string
}

/** Which preset a saved base URL belongs to. The provider isn't stored -
 *  only the URL is - so on load the dropdown is derived from it rather than
 *  defaulting to OpenAI (which then showed the wrong provider). */
function presetForBaseUrl(presets: AiPreset[], baseUrl: string): string | null {
  const norm = (u: string) => u.trim().replace(/\/+$/, "").toLowerCase()
  const url = norm(baseUrl || "")
  if (!presets.length) return null
  const has = (id: string) => presets.some((p) => p.id === id)
  if (!url) return has("openai") ? "openai" : presets[0].id
  const exact = presets.find((p) => p.base_url && norm(p.base_url) === url)
  if (exact) return exact.id
  let host = "", port = ""
  try { ({ hostname: host, port } = new URL(url)) } catch { /* not a URL: falls through to custom */ }
  if (host.endsWith(".openai.azure.com") && has("azure")) return "azure"
  if (port === "11434" && has("ollama")) return "ollama"
  if (has("custom")) return "custom"
  return presets[0].id
}

function AiAssistantCard({
  property,
  doc,
  onSaved,
}: {
  property: string
  doc: Doc
  onSaved: () => void
}) {
  const { t } = useT()
  const [presets, setPresets] = useState<AiPreset[]>([])
  const [provider, setProvider] = useState("openai")
  const [enabled, setEnabled] = useState(Boolean(Number(doc.enabled ?? 0)))
  const [baseUrl, setBaseUrl] = useState(String(doc.base_url ?? "https://api.openai.com/v1"))
  const [model, setModel] = useState(String(doc.model ?? "gpt-4o-mini"))
  const [apiKey, setApiKey] = useState("")
  const [extra, setExtra] = useState(String(doc.extra_instructions ?? ""))
  const [redactContact, setRedactContact] = useState(
    doc.redact_guest_contact_details == null
      ? true
      : Boolean(Number(doc.redact_guest_contact_details)),
  )
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [state, setState] = useState<"idle" | "saved" | string>("idle")
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    call<{ presets: AiPreset[] }>("kamra.assistant.provider_presets")
      .then((r) => setPresets(r.presets || []))
      .catch(() =>
        setPresets([
          {
            id: "openai",
            label: "OpenAI",
            base_url: "https://api.openai.com/v1",
            model: "gpt-4o-mini",
            hint: "Paste an sk-… key",
          },
        ]),
      )
  }, [])

  useEffect(() => {
    setEnabled(Boolean(Number(doc.enabled ?? 0)))
    setBaseUrl(String(doc.base_url ?? "https://api.openai.com/v1"))
    setModel(String(doc.model ?? "gpt-4o-mini"))
    setExtra(String(doc.extra_instructions ?? ""))
    setRedactContact(
      doc.redact_guest_contact_details == null
        ? true
        : Boolean(Number(doc.redact_guest_contact_details)),
    )
    setApiKey("")
  }, [doc])

  // initialise the provider from what was saved, once presets are known
  const savedBaseUrl = String(doc.base_url ?? "")
  useEffect(() => {
    const id = presetForBaseUrl(presets, savedBaseUrl || "https://api.openai.com/v1")
    if (id) setProvider(id)
  }, [presets, savedBaseUrl])

  const activePreset = presets.find((p) => p.id === provider)
  const activeHint = activePreset?.hint || "Any OpenAI-compatible Chat Completions host"
  const processorNote =
    activePreset?.processor_note ||
    (baseUrl.includes("11434") || baseUrl.includes("127.0.0.1")
      ? "Local endpoint: chat may stay on your infrastructure when Ollama runs on this server or LAN."
      : "Your configured endpoint processes chat messages and tool results under that provider's terms and region.")

  function applyPreset(id: string) {
    setProvider(id)
    const p = presets.find((x) => x.id === id)
    if (!p) return
    if (p.base_url) setBaseUrl(p.base_url)
    if (p.model) setModel(p.model)
    setState("idle")
    setTestMsg(null)
  }

  async function save() {
    setBusy(true)
    setState("idle")
    try {
      const payload: Doc = {
        enabled: enabled ? 1 : 0,
        base_url: baseUrl,
        model,
        extra_instructions: extra,
        redact_guest_contact_details: redactContact ? 1 : 0,
      }
      if (apiKey) payload.api_key = apiKey
      if (doc.name) {
        await updateResource("AI Assistant Settings", String(doc.name), payload)
      } else {
        await createResource("AI Assistant Settings", { ...payload, property })
      }
      setApiKey("")
      setState("saved")
      onSaved()
    } catch (e) {
      setState(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  async function test() {
    setTesting(true)
    setTestMsg(null)
    try {
      const r = await call<{
        ok: boolean
        error?: string
        reply?: string
        latency_ms?: number
        status?: number
      }>("kamra.assistant.test_connection", {
        property,
        base_url: baseUrl,
        model,
        api_key: apiKey || undefined,
      })
      if (r.ok) {
        setTestMsg({
          ok: true,
          text: t("Connected ({ms} ms) - {reply}", {
            ms: r.latency_ms ?? "?",
            reply: (r.reply || "ok").slice(0, 80),
          }),
        })
      } else {
        setTestMsg({
          ok: false,
          text: t("Failed{status}: {err}", {
            status: r.status ? ` (${r.status})` : "",
            err: r.error || "unknown error",
          }),
        })
      }
    } catch (e) {
      setTestMsg({ ok: false, text: translateUI(serverError(e)) })
    } finally {
      setTesting(false)
    }
  }

  const name = "mb-1 block text-sm font-medium text-zinc-800"
  const small = "mt-1 block text-xs text-zinc-600"
  return (
    <SettingsCard id="card-ai" icon={Bot} title="AI assistant (bring your own key)"
      tip="Pranele Agent for staff. Pick a provider, paste the key, Test. Claude Desktop is MCP (Pranele Agent → Connect your AI) - not an Anthropic key in this form.">
      <div className="space-y-4 px-5 py-4">
        <label className="flex items-center gap-2.5 text-sm font-medium text-zinc-800">
          <input
            type="checkbox"
            className="size-4 accent-brand-600"
            checked={enabled}
            onChange={(e) => {
              setEnabled(e.target.checked)
              setState("idle")
            }}
          />
          {t("Enabled")}
        </label>
        <div>
          <label className="block">
            <span className={name}>{t("Provider")}</span>
            <select className={inputCls} value={provider} onChange={(e) => applyPreset(e.target.value)}>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {translateUI(p.label)}
                </option>
              ))}
            </select>
          </label>
          <span className={small}>{translateUI(activeHint)}</span>
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            {translateUI(processorNote)}
          </p>
        </div>
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <label className="block">
            <span className={name}>{t("Base URL")}</span>
            <input
              className={inputCls}
              value={baseUrl}
              onChange={(e) => {
                setBaseUrl(e.target.value)
                setState("idle")
              }}
            />
          </label>
          <label className="block">
            <span className={name}>{t("Model")}</span>
            <input
              className={inputCls}
              value={model}
              onChange={(e) => {
                setModel(e.target.value)
                setState("idle")
              }}
            />
          </label>
        </div>
        <label className="block">
          <span className={name}>{t("API key")}</span>
          <input
            className={inputCls}
            type="password"
            autoComplete="new-password"
            placeholder={doc.name ? t("unchanged") : t("Paste an sk-… key")}
            value={apiKey}
            onChange={(e) => {
              setApiKey(e.target.value)
              setState("idle")
            }}
          />
        </label>
        <label className="block">
          <span className={name}>{t("Extra instructions")}</span>
          <textarea
            className={`${inputCls} min-h-20`}
            value={extra}
            onChange={(e) => {
              setExtra(e.target.value)
              setState("idle")
            }}
          />
          <span className={small}>{t("property-specific guidance - upsell priorities, tone")}</span>
        </label>
        <label className="flex items-start gap-2.5 text-sm font-medium text-zinc-800">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-brand-600"
            checked={redactContact}
            onChange={(e) => {
              setRedactContact(e.target.checked)
              setState("idle")
            }}
          />
          <span>
            {t("Never send guest contact details to the AI provider")}
            <span className="mt-0.5 block text-xs font-normal text-zinc-600">
              {t(
                "When off, phone and ID numbers in tool results are shortened to the last four digits before they leave Kamra.",
              )}
            </span>
          </span>
        </label>
      </div>
      <SaveBar busy={busy} state={state} onSave={save}>
        <Button variant="outline" disabled={testing} onClick={test}>
          {testing ? t("Testing…") : t("Test connection")}
        </Button>
      </SaveBar>
      {testMsg && (
        <p role="status" className={cn("flex items-start gap-1.5 px-5 py-3 text-sm", testMsg.ok ? "text-emerald-700" : "text-rose-700")}>
          {testMsg.ok
            ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
            : <CircleX className="mt-0.5 size-4 shrink-0" aria-hidden />}
          {testMsg.text}
        </p>
      )}
      <p className="px-5 py-3 text-xs text-zinc-600">
        {t("Want Claude the app?")}{" "}
        <a href="/pranele/assistant" className="font-medium text-brand-700 hover:underline">
          {t("Pranele Agent → Connect your AI")}
        </a>
        . {t("Want Claude the model in this chat? Use the OpenRouter preset.")}
      </p>
    </SettingsCard>
  )
}

/** Payment-link gateway for this property - which gateways are on offer
 *  comes from the country pack. Secrets are write-only. */
export function PaymentsSection({ property }: { property: string }) {
  const { t } = useT()
  const loc = useLocale()
  const [gateway, setGateway] = useState<Doc | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    listResource("Payment Gateway Settings", {
      fields: ["name", "gateway", "enabled", "test_mode", "key_id"],
      filters: [["property", "=", property]],
    }).then((rows) => setGateway(rows[0] ?? {})).catch((e) => setError(serverError(e)))
  }, [property])
  useEffect(load, [load])
  const gateways = loc.integrations.payment_gateways
  if (!gateways.length)
    return (
      <SettingsCard id="card-payments" icon={CreditCard} title="Payments">
        <p className={cardBody}>
          {t("Online payment links are not available for this country yet. Take payments at the desk.")}
        </p>
      </SettingsCard>
    )
  if (error) return <Problem text={error} />
  if (!gateway) return <p className={loading}>{t("Loading…")}</p>
  return (
    <div className="space-y-4">
      <FormCard
        id="card-gateway"
        icon={CreditCard}
        title="Payment gateway"
        description="Payment links for advances and folio settlement. Money goes straight to this property's own account. Secrets are write-only."
        specs={gatewaySpecs(gateways)}
        doc={{ ...gateway, gateway: gateway.gateway || gateways[0] }}
        onSave={async (changes) => {
          // never send empty secrets - blank means "unchanged"
          const payload = Object.fromEntries(
            Object.entries(changes).filter(
              ([k, v]) =>
                !["key_secret", "webhook_secret"].includes(k) || v !== "",
            ),
          )
          if (gateway.name) {
            await updateResource("Payment Gateway Settings", String(gateway.name), payload)
          } else {
            await createResource("Payment Gateway Settings", {
              gateway: gateways[0],
              ...payload,
              property,
            })
          }
          load()
        }}
      />
      <GatewayHelp
        property={property}
        gateway={gateways.includes(String(gateway.gateway)) ? String(gateway.gateway) : gateways[0]}
        hasKeys={!!gateway.key_id}
      />
    </div>
  )
}

export function AiSection({ property }: { property: string }) {
  const { t } = useT()
  const [ai, setAi] = useState<Doc | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    listResource("AI Assistant Settings", {
      fields: ["name", "enabled", "base_url", "model", "extra_instructions",
               "redact_guest_contact_details"],
      filters: [["property", "=", property]],
    }).then((rows) => setAi(rows[0] ?? {})).catch((e) => setError(serverError(e)))
  }, [property])
  useEffect(load, [load])
  if (error) return <Problem text={error} />
  if (!ai) return <p className={loading}>{t("Loading…")}</p>
  return <AiAssistantCard property={property} doc={ai} onSaved={load} />
}

export function AgentAccessCard() {
  const { t } = useT()
  return (
    <SettingsCard id="card-ai-provider" icon={PlugZap} tone={5} title="AI Provider"
      tip="Connect your AI provider to this property's governed tools. It acts as the signed-in person, within their role, and every action lands in the Activity log.">
      <div className={cardBody}>
        <p className="text-zinc-700">
          <Link to="/assistant" className="font-medium text-brand-700 hover:underline">{t("Pranele Agent → AI Provider")}</Link>{": "}{t("Use the MCP URL to connect ChatGPT, Claude or another compatible provider. Each person signs in as themselves with OAuth.")}</p>
        <pre dir="ltr" className="select-all overflow-x-auto rounded-lg bg-zinc-100 p-3 text-xs leading-relaxed text-zinc-800">
          {`claude mcp add --transport http kamra ${window.location.origin}/mcp`}
        </pre>
        <p className="text-xs text-zinc-600">{t("Service keys for unattended agents are issued by IT under Developers.")}</p>
      </div>
    </SettingsCard>
  )
}

export function AppearanceCard() {
  const { t } = useT()
  const langs = useOfferedLanguages()
  const [theme, setThemeState] = useState<Theme>(getTheme())
  const [lang, setLangState] = useState<Lang>(getLang())
  const selectCls =
    "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{t("Appearance")}</CardTitle>
          <p className="mt-0.5 text-xs text-zinc-400">{t("applies to this browser only")}</p>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex flex-wrap items-center gap-3">
          <span className="w-24 text-sm font-medium text-zinc-600">{t("Theme")}</span>
          <select
            className={selectCls}
            value={theme}
            onChange={(e) => {
              const next = e.target.value as Theme
              setTheme(next)
              setThemeState(next)
            }}
          >
            <option value="light">{t("Light")}</option>
            <option value="dark">{t("Dark")}</option>
            <option value="system">{t("System")}</option>
          </select>
        </label>
        <label className="flex flex-wrap items-center gap-3">
          <span className="w-24 text-sm font-medium text-zinc-600">{t("Language")}</span>
          <select
            className={selectCls}
            value={lang}
            onChange={(e) => {
              const l = e.target.value as Lang
              setLang(l)
              setLangState(l)
            }}
          >
            {langs.map((l) => (
              <option key={l.code} value={l.code}>
                {l.nativeLabel}
                {l.code !== "en" ? ` (${l.englishLabel})` : ""}
              </option>
            ))}
          </select>
          <span className="text-xs text-zinc-400">
            {langDef(lang).dir === "rtl"
              ? t("This language switches the interface to right-to-left.")
              : t("Language applies to this browser only")}
          </span>
        </label>
      </CardContent>
    </Card>
  )
}
