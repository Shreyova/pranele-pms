import { useCallback, useEffect, useMemo, useState } from "react"
import {
  CalendarDays, ConciergeBell, Copy, Globe, KeyRound, Landmark, Search, Settings2, ShieldCheck, Smartphone, SprayCan,
  ToggleRight, TrendingUp, UserPlus, Users, UtensilsCrossed, Wrench, type LucideIcon,
} from "lucide-react"

import { Badge } from "../../components/ui/badge"
import { Button } from "../../components/ui/button"
import { Problem } from "../../components/ui/section-card"
import { Sheet } from "../../components/ui/sheet"
import { myProperties, type PropertyRow } from "../../lib/api"
import { APP_GATES } from "../../lib/apps"
import { useT, t as translate, uiDateLocale } from "../../lib/i18n"
import { serverError } from "../../lib/resource"
import { cn } from "../../lib/utils"
import {
  cloneRole,
  listStaff,
  resetCashierPin,
  resetTwoStep,
  saveStaff,
  setTwoStep,
  twoStepStatus,
  type TwoStepStatus,
  setModuleEnabled,
  staffRoles,
  type RoleInfo,
  type SettingsModule,
  type StaffInput,
  type StaffRow,
} from "./api"
import { inputCls } from "./ModulePage"
import { Done, SettingsCard, SwitchRow } from "./SettingsCard"


const ADMIN_ROLES = ["Hotel Admin", "System Manager", "Administrator"]
// suggestions only: any job title can be typed
const JOB_TITLES = [
  "Front Office Manager", "Duty Manager", "General Manager", "Finance Manager",
  "F&B Manager", "Night Auditor", "Receptionist",
]

const iconBtn = "rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-brand-600"

const initials = (name: string) =>
  name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?"

function lastSeen(d: string | null): { key: string; n?: number; date?: string } {
  if (!d) return { key: "Never signed in" }
  const dt = new Date(d.replace(" ", "T"))
  const days = Math.floor((Date.now() - dt.getTime()) / 86_400_000)
  if (days <= 0) return { key: "Active today" }
  if (days === 1) return { key: "Active yesterday" }
  if (days < 30) return { key: "Active {n} days ago", n: days }
  return {
    key: "Last active {date}",
    date: dt.toLocaleDateString(uiDateLocale(undefined), { day: "numeric", month: "short", year: "numeric" }),
  }
}

// --- Sign-in security --------------------------------------------------------

function TwoStepCard(props: { status: TwoStepStatus; onChange: (s: TwoStepStatus) => void }) {
  const { t } = useT()
  const s = props.status
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const onRoles = s.roles.filter((r) => r.on)

  async function save(enabled: boolean, roles: string[]) {
    setBusy(true)
    setError(null)
    try {
      props.onChange(await setTwoStep(enabled, roles))
      setOpen(false)
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsCard id="card-two-step" icon={ShieldCheck} tone={1} title="Two-step sign-in"
      action={s.can_change && !open ? (
        <Button
          variant="outline"
          disabled={busy || (!s.enabled && !s.can_send_email)}
          onClick={() => {
            setPicked(s.enabled ? onRoles.map((r) => r.role) : s.roles.filter((r) => r.suggested).map((r) => r.role))
            setOpen(true)
          }}
        >
          {s.enabled ? t("Change") : t("Switch on")}
        </Button>
      ) : undefined}>
      <div className="flex items-start gap-3 px-5 py-3">
        <Badge tone={s.enabled ? "green" : "zinc"}>{s.enabled ? t("On") : t("Off")}</Badge>
        <div className="min-w-0 flex-1 text-sm">
          <p className="text-zinc-700">
            {s.enabled
              ? t("After the password, these roles enter a code from an authenticator app: {roles}.", {
                  roles: onRoles.map((r) => t(r.label)).join(", "),
                })
              : t("After the password, staff enter a 6-digit code from an authenticator app on their phone. A stolen password alone can no longer open your hotel.")}
          </p>
          {!s.can_send_email && !s.enabled && (
            <p className="mt-1 text-amber-700 dark:text-amber-300">
              {t("Set up outgoing email first: each person's set-up link arrives by email.")}
            </p>
          )}
          {!s.can_change && <p className="mt-1 text-xs text-zinc-600">{t("Only IT can change this.")}</p>}
        </div>
      </div>
      {open && (
        <div className="px-5 py-4">
          <p className="text-sm font-medium text-zinc-800">{t("Which roles need a code?")}</p>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {s.roles.map((r) => (
              <label key={r.role} className="flex items-center gap-2 text-sm text-zinc-700">
                <input
                  type="checkbox"
                  checked={picked.includes(r.role)}
                  onChange={(e) =>
                    setPicked((p) => (e.target.checked ? [...p, r.role] : p.filter((x) => x !== r.role)))
                  }
                />
                {t(r.label)}
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-zinc-600">
            {t("Each person gets a set-up link by email at their next sign-in, so check that every staff email is a real mailbox first. API keys and connected apps are not affected.")}
          </p>
          <div className="mt-2"><Problem text={error} /></div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button disabled={busy || picked.length === 0} onClick={() => save(true, picked)}>
              {s.enabled ? t("Save") : t("Switch on")}
            </Button>
            {s.enabled && (
              <Button variant="outline" disabled={busy} onClick={() => {
                if (confirm(t("Switch two-step sign-in off for everyone?"))) save(false, [])
              }}>
                {t("Switch off")}
              </Button>
            )}
            <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>{t("Cancel")}</Button>
          </div>
        </div>
      )}
    </SettingsCard>
  )
}

// --- Staff -------------------------------------------------------------------

export function StaffPage() {
  const { t } = useT()
  const [rows, setRows] = useState<StaffRow[] | null>(null)
  const [roles, setRoles] = useState<RoleInfo[]>([])
  const [props, setProps] = useState<PropertyRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState("")
  const [roleFilter, setRoleFilter] = useState("")
  const [showInactive, setShowInactive] = useState(false)
  const [editing, setEditing] = useState<StaffRow | "new" | null>(null)
  const [copying, setCopying] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [twoStep, setTwoStepState] = useState<TwoStepStatus | null>(null)
  useEffect(() => {
    twoStepStatus().then(setTwoStepState).catch(() => setTwoStepState(null))
  }, [])

  /** one change from a row, and what came of it */
  async function act(fn: () => Promise<unknown>, done: string) {
    setNotice(null)
    setError(null)
    try {
      await fn()
      setNotice(done)
    } catch (e) {
      setError(serverError(e))
    }
  }

  const load = useCallback(() => {
    listStaff().then(setRows).catch((e) => setError(serverError(e)))
  }, [])
  const loadRoles = useCallback(() => {
    staffRoles().then(setRoles).catch(() => setRoles([]))
  }, [])
  useEffect(() => {
    load()
    loadRoles()
    myProperties().then(setProps).catch(() => setProps([]))
  }, [load, loadRoles])

  const roleLabel = useCallback(
    (r: string) => roles.find((x) => x.role === r)?.label ?? r,
    [roles],
  )

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (rows ?? []).filter(
      (r) =>
        (showInactive || Boolean(Number(r.enabled))) &&
        (!roleFilter || r.roles.includes(roleFilter)) &&
        (!needle ||
          r.full_name.toLowerCase().includes(needle) ||
          r.email.toLowerCase().includes(needle)),
    )
  }, [rows, q, roleFilter, showInactive])

  const inactive = (rows ?? []).filter((r) => !Number(r.enabled)).length

  return (
    <div className="space-y-4">
      {twoStep && <TwoStepCard status={twoStep} onChange={setTwoStepState} />}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500" aria-hidden />
          <input
            className={cn(inputCls, "ps-9")}
            placeholder={t("Search name or email")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label={t("Search staff")}
          />
        </div>
        <select
          className={cn(inputCls, "w-auto!")}
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          aria-label={t("Filter by role")}
        >
          <option value="">{t("All roles")}</option>
          {roles.map((r) => (
            <option key={r.role} value={r.role}>{t(r.label)}</option>
          ))}
        </select>
        <Button variant="outline" onClick={() => setCopying(true)}>
          <Copy className="size-4" aria-hidden />
          {t("Copy a role")}
        </Button>
        <Button onClick={() => setEditing("new")}>
          <UserPlus className="size-4" aria-hidden />
          {t("Add staff")}
        </Button>
      </div>

      <Done>{notice}</Done>
      <Problem text={error} />

      <SettingsCard id="card-staff" icon={Users} title="Staff">
        {rows === null ? (
          <p className="py-10 text-center text-sm text-zinc-600">{error ? "-" : t("Loading…")}</p>
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-zinc-600">{t("No one matches.")}</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {shown.map((r) => {
              const seen = lastSeen(r.last_active || r.last_login)
              const on = Boolean(Number(r.enabled))
              const name = r.full_name || r.email
              return (
                <li
                  key={r.user}
                  className={cn(
                    "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3",
                    "lg:grid-cols-[auto_minmax(0,15rem)_minmax(0,1fr)_8.5rem_minmax(8.5rem,auto)]",
                    !on && "bg-zinc-50",
                  )}
                >
                  <span className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-1",
                    on ? "bg-brand-50 text-brand-700 ring-brand-100" : "bg-zinc-100 text-zinc-600 ring-zinc-200",
                  )} aria-hidden>
                    {initials(name)}
                  </span>
                  <div className="min-w-0">
                    <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium", on ? "text-zinc-900" : "text-zinc-600")}>
                      {name}
                      {r.is_self && <Badge tone="zinc">{t("You")}</Badge>}
                      {!on && <Badge tone="zinc">{t("Deactivated")}</Badge>}
                    </p>
                    <p className="text-xs text-zinc-600 [overflow-wrap:anywhere]">
                      {r.job_title ? `${translate(r.job_title)} · ${r.email}` : r.email}
                    </p>
                  </div>
                  <div className="col-span-2 col-start-2 row-start-2 flex min-w-0 flex-wrap gap-1 lg:col-span-1 lg:col-start-auto lg:row-start-auto">
                    {r.roles.length ? (
                      r.roles.map((role) => (
                        <Badge key={role} tone={ADMIN_ROLES.includes(role) ? "brand" : "zinc"}>
                          {t(roleLabel(role))}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-zinc-600">{t("No role")}</span>
                    )}
                  </div>
                  <div className="hidden text-xs lg:block">
                    <p className="text-zinc-800">
                      {r.properties === null
                        ? t("All properties")
                        : r.properties.length === 1
                          ? t("1 property")
                          : t("{n} properties", { n: r.properties.length })}
                    </p>
                    <p className="text-zinc-600">{t(seen.key, { n: seen.n ?? 0, date: seen.date ?? "" })}</p>
                  </div>
                  <div className="flex items-center justify-end gap-1">
                    {r.pin === "reset" && <Badge tone="amber">{t("PIN reset")}</Badge>}
                    {r.pin === "set" && !r.is_self && r.editable && (
                      <button
                        type="button"
                        title={t("Reset cashier PIN")}
                        aria-label={t("Reset cashier PIN")}
                        onClick={() => {
                          if (!confirm(t("Reset {name}'s cashier PIN? They set a new one on their next money action.", { name }))) return
                          void act(async () => { await resetCashierPin(r.user); load() }, t("PIN reset for {name}.", { name }))
                        }}
                        className={iconBtn}
                      >
                        <KeyRound className="size-4" aria-hidden />
                      </button>
                    )}
                    {twoStep?.enabled && r.editable && r.roles.some((x) => twoStep.roles.some((y) => y.on && y.role === x)) && (
                      <button
                        type="button"
                        title={t("Reset two-step sign-in")}
                        aria-label={t("Reset two-step sign-in")}
                        onClick={() => {
                          if (!confirm(t("Reset two-step sign-in for {name}? Use this for a lost or new phone. Their next sign-in emails them a new set-up link.", { name }))) return
                          void act(() => resetTwoStep(r.user), t("Two-step sign-in reset for {name}.", { name }))
                        }}
                        className={iconBtn}
                      >
                        <Smartphone className="size-4" aria-hidden />
                      </button>
                    )}
                    <Button
                      variant="outline"
                      disabled={!r.editable && !r.is_self}
                      onClick={() => setEditing(r)}
                      title={r.editable || r.is_self ? undefined : t("Only IT can change this person")}
                    >
                      {t("Manage")}
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </SettingsCard>
      {inactive > 0 && (
        <button
          type="button"
          aria-expanded={showInactive}
          className="rounded text-sm font-medium text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
          onClick={() => setShowInactive((v) => !v)}
        >
          {showInactive ? t("Hide deactivated staff") : t("Show {n} deactivated", { n: inactive })}
        </button>
      )}

      {copying && (
        <CopyRoleSheet
          roles={roles.filter((r) => r.assignable)}
          onClose={() => setCopying(false)}
          onCopied={(name) => {
            setCopying(false)
            setError(null)
            setNotice(t("Role {name} created. Give it to people with Manage.", { name }))
            loadRoles()
          }}
        />
      )}

      {editing && (
        <StaffSheet
          row={editing === "new" ? null : editing}
          roles={roles}
          properties={props}
          onClose={() => setEditing(null)}
          onSaved={(name) => {
            setEditing(null)
            setError(null)
            setNotice(t("Saved access for {name}.", { name }))
            load()
          }}
        />
      )}
    </div>
  )
}

function StaffSheet({
  row, roles, properties, onClose, onSaved,
}: {
  row: StaffRow | null
  roles: RoleInfo[]
  properties: PropertyRow[]
  onClose: () => void
  onSaved: (name: string) => void
}) {
  const { t } = useT()
  const [was] = useState<StaffInput>({
    email: row?.email ?? "",
    full_name: row?.full_name ?? "",
    job_title: row?.job_title ?? "",
    roles: row?.roles ?? [],
    properties: row ? row.properties : null,
    enabled: row ? Boolean(Number(row.enabled)) : true,
    send_welcome: false,
  })
  const [f, setF] = useState(was)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const all = f.properties === null

  const toggleRole = (r: string) =>
    setF((s) => ({ ...s, roles: s.roles.includes(r) ? s.roles.filter((x) => x !== r) : [...s.roles, r] }))
  const toggleProp = (p: string) =>
    setF((s) => {
      const cur = s.properties ?? []
      return { ...s, properties: cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p] }
    })

  const invalid =
    !f.email.trim() || !f.full_name.trim() || f.roles.length === 0 ||
    (f.properties !== null && f.properties.length === 0)

  const close = () => {
    if (JSON.stringify(f) === JSON.stringify(was) || window.confirm(t("Discard changes?"))) onClose()
  }

  async function submit() {
    setBusy(true)
    setErr(null)
    try {
      await saveStaff(f)
      onSaved(f.full_name || f.email)
    } catch (e) {
      setErr(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={(row ? t("Manage access") : t("Add staff"))}
      description={(row ? row.email : t("They sign in with this email."))}
      onClose={close}
      footer={
        <div className="flex w-full items-center gap-2">
          {err && <div className="min-w-0 flex-1 [&>p]:mb-0"><Problem text={err} /></div>}
          <Button variant="ghost" className="ms-auto" onClick={close}>{t("Cancel")}</Button>
          <Button disabled={busy || invalid} onClick={submit}>
            {busy ? t("Saving…") : row ? t("Save") : t("Add staff")}
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-zinc-800">{t("Full name")}</span>
            <input className={inputCls} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-zinc-800">{t("Job title")}</span>
            <input
              className={inputCls}
              list="kamra-job-titles"
              value={f.job_title}
              disabled={row?.is_self}
              placeholder={t("e.g. Duty Manager")}
              onChange={(e) => setF({ ...f, job_title: e.target.value })}
            />
            <datalist id="kamra-job-titles">
              {JOB_TITLES.map((j) => <option key={j} value={j}>{t(j)}</option>)}
            </datalist>
            <span className="mt-1 block text-xs text-zinc-600">{t("Printed on allowance vouchers they approve.")}</span>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-zinc-800">{t("Email")}</span>
            <input
              className={inputCls}
              type="email"
              value={f.email}
              disabled={!!row}
              onChange={(e) => setF({ ...f, email: e.target.value })}
            />
          </label>
        </div>

        {row?.is_self && (
          <p className="rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
            {t("You can change your name. Ask another admin to change your job title or access.")}
          </p>
        )}
        <fieldset disabled={row?.is_self} className="space-y-6 disabled:opacity-60">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-zinc-900">{t("Roles")}</legend>
          <div className="space-y-2">
            {roles.map((r) => {
              const on = f.roles.includes(r.role)
              return (
                <label
                  key={r.role}
                  className={cn(
                    "flex gap-3 rounded-lg border px-3 py-2.5",
                    on ? "border-brand-300 bg-brand-50/50" : "border-zinc-200",
                    r.assignable ? "cursor-pointer" : "cursor-not-allowed opacity-60",
                  )}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-brand-600"
                    checked={on}
                    disabled={!r.assignable}
                    onChange={() => toggleRole(r.role)}
                  />
                  <span>
                    <span className="block text-sm font-medium text-zinc-800">
                      {r.custom ? r.label : t(r.label)}
                    </span>
                    <span className="block text-xs text-zinc-600">{t(r.description)}</span>
                    {r.sees_contact === false && (
                      <span className="mt-1 block text-xs text-amber-700 dark:text-amber-300">{t("Guest phone and email hidden")}</span>
                    )}
                  </span>
                </label>
              )
            })}
          </div>
          <p className="mt-2 text-xs text-zinc-600">
            {t("Need a role that isn't here, or a change to what a role may do? IT creates roles and sets their permissions in Desk (Role Permission Manager). See Roles and access in the docs.")}
          </p>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-zinc-900">{t("Property access")}</legend>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-zinc-700">
              <input
                type="radio"
                className="accent-brand-600"
                checked={all}
                onChange={() => setF({ ...f, properties: null })}
              />
              {t("All properties, including ones added later")}
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-700">
              <input
                type="radio"
                className="accent-brand-600"
                checked={!all}
                onChange={() =>
                  setF({ ...f, properties: row?.properties ?? properties.slice(0, 1).map((p) => p.name) })
                }
              />
              {t("Only these properties")}
            </label>
            {!all && (
              <div className="ms-6 space-y-1.5">
                {properties.map((p) => (
                  <label key={p.name} className="flex items-center gap-2 text-sm text-zinc-700">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand-600"
                      checked={(f.properties ?? []).includes(p.name)}
                      onChange={() => toggleProp(p.name)}
                    />
                    {p.property_name}
                    {p.city && <span className="text-xs text-zinc-600">· {p.city}</span>}
                  </label>
                ))}
              </div>
            )}
          </div>
        </fieldset>

        {row ? (
          <label className="flex items-start gap-3 rounded-lg border border-zinc-200 px-3 py-2.5">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-brand-600"
              checked={f.enabled}
              onChange={(e) => setF({ ...f, enabled: e.target.checked })}
            />
            <span>
              <span className="block text-sm font-medium text-zinc-800">{t("Active")}</span>
              <span className="block text-xs text-zinc-600">{t("Deactivated staff can't sign in. Their history stays.")}</span>
            </span>
          </label>
        ) : (
          <label className="flex items-start gap-3 rounded-lg border border-zinc-200 px-3 py-2.5">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-brand-600"
              checked={f.send_welcome}
              onChange={(e) => setF({ ...f, send_welcome: e.target.checked })}
            />
            <span>
              <span className="block text-sm font-medium text-zinc-800">{t("Email them a link to set a password")}</span>
              <span className="block text-xs text-zinc-600">{t("Leave off to share access yourself.")}</span>
            </span>
          </label>
        )}
        </fieldset>
      </div>
    </Sheet>
  )
}

function CopyRoleSheet({
  roles, onClose, onCopied,
}: {
  roles: RoleInfo[]
  onClose: () => void
  onCopied: (name: string) => void
}) {
  const { t } = useT()
  const [source, setSource] = useState(roles[0]?.role ?? "")
  const [name, setName] = useState("")
  const [contact, setContact] = useState(roles[0]?.sees_contact !== false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit() {
    setBusy(true)
    setErr(null)
    try {
      const out = await cloneRole(source, name.trim(), contact)
      onCopied(out.role)
    } catch (e) {
      setErr(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={t("Copy a role")}
      description={t("The new role may do what the role you copy may do. Change it later in Role Permission Manager.")}
      onClose={onClose}
      footer={
        <div className="flex w-full items-center gap-2">
          {err && <div className="min-w-0 flex-1 [&>p]:mb-0"><Problem text={err} /></div>}
          <Button variant="ghost" className="ms-auto" onClick={onClose}>{t("Cancel")}</Button>
          <Button disabled={busy || !source || !name.trim()} onClick={submit}>
            {busy ? t("Saving…") : t("Create role")}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-zinc-800">{t("Copy from")}</span>
          <select
            className={inputCls}
            value={source}
            onChange={(e) => {
              setSource(e.target.value)
              setContact(roles.find((r) => r.role === e.target.value)?.sees_contact !== false)
            }}
          >
            {roles.map((r) => (
              <option key={r.role} value={r.role}>{r.custom ? r.label : t(r.label)}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-zinc-800">{t("New role name")}</span>
          <input
            className={inputCls}
            value={name}
            placeholder={t("e.g. Front Desk (no guest contact)")}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="flex items-start gap-3 rounded-lg border border-zinc-200 px-3 py-2.5">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-brand-600"
            checked={contact}
            onChange={(e) => setContact(e.target.checked)}
          />
          <span>
            <span className="block text-sm font-medium text-zinc-800">{t("Can see guest phone and email")}</span>
            <span className="block text-xs text-zinc-600">
              {t("Off: people with only this role see numbers like +91 98••••••21 on every screen, report, export and AI answer. Messages and payment links still reach the guest.")}
            </span>
          </span>
        </label>
      </div>
    </Sheet>
  )
}

// --- Modules on/off ----------------------------------------------------------

/** Each module's sign, in its own colour. */
const MODULE_LOOK: Record<string, { icon: LucideIcon; tile: string }> = {
  "front-desk": { icon: ConciergeBell, tile: "bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300" },
  admin: { icon: Settings2, tile: "bg-zinc-100 text-zinc-600" },
  housekeeping: { icon: SprayCan, tile: "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300" },
  operations: { icon: Wrench, tile: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300" },
  fnb: { icon: UtensilsCrossed, tile: "bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300" },
  events: { icon: CalendarDays, tile: "bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300" },
  revenue: { icon: TrendingUp, tile: "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300" },
  finance: { icon: Landmark, tile: "bg-blue-100 text-blue-600 dark:bg-blue-500/20 dark:text-blue-300" },
  "booking-engine": { icon: Globe, tile: "bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300" },
}

export function ModulesPage({
  modules, canToggle, onChanged,
}: {
  modules: SettingsModule[]
  canToggle: boolean
  onChanged: () => void
}) {
  const { t } = useT()
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const blurb = (id: string, fallback: string) => APP_GATES.find((a) => a.id === id)?.description ?? fallback

  const sign = (id: string) => {
    const { icon: Icon, tile } = MODULE_LOOK[id] ?? { icon: ToggleRight, tile: "bg-zinc-100 text-zinc-600" }
    return (
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", tile)}>
        <Icon className="size-4" aria-hidden />
      </span>
    )
  }

  async function toggle(m: SettingsModule) {
    if (m.enabled && !confirm(t("Switch off {name} for this property?", { name: t(m.title) }))) return
    setBusy(m.id)
    setErr(null)
    try {
      await setModuleEnabled(m.id, !m.enabled)
      window.dispatchEvent(new Event("kamra:modules-changed"))
      onChanged()
    } catch (e) {
      setErr(serverError(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-4">
      <Problem text={err} />
      <SettingsCard id="card-modules" icon={ToggleRight} title="Modules"
        tip="Switch off what this property doesn't run. Its apps leave the launcher, search and the AI agent's tools for everyone. Data is kept and comes back when you switch it on.">
        {[
          { id: "front-desk", title: "Front Desk" },
          { id: "admin", title: "Admin" },
        ].map((m) => (
          <div key={m.id} className="flex items-center gap-4 px-5 py-3">
            {sign(m.id)}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-zinc-800">{t(m.title)}</p>
              <p className="mt-0.5 text-xs text-zinc-600">{t(blurb(m.id, ""))}</p>
            </div>
            <Badge tone="zinc">{t("Always on")}</Badge>
          </div>
        ))}
        {modules.filter((m) => m.toggle).map((m) => (
          <SwitchRow key={m.id} title={m.title} hint={t(blurb(m.id, m.description))} icon={sign(m.id)}
            on={m.enabled} disabled={!canToggle || busy === m.id} onToggle={() => void toggle(m)} />
        ))}
      </SettingsCard>
      {!canToggle && <p className="text-xs text-zinc-600">{t("Only Hotel Admin can switch modules.")}</p>}
    </div>
  )
}
