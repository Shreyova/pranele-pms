/** F&B kitchen printers: add each printer, how it connects, paper/copies,
 *  fallback, and which outlets × stations it prints KOTs for. */

import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Pencil, Printer, Trash2 } from "lucide-react"
import { call, getCurrentProperty } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useT, t as translate } from "../lib/i18n"
import { serverError } from "../lib/resource"
import { Button } from "../components/ui/button"
import {
  PrimaryAction,
  SelectBox,
  runEach,
  useRowSelection,
  type BulkAction,
} from "../components/ui/row-selection"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { Problem } from "../components/ui/section-card"
import { Sheet } from "../components/ui/sheet"
import { fmtWhen } from "../lib/activity"
import { cn } from "../lib/utils"
import { inputCls } from "./settings/ModulePage"
import { Done, Labelled, SettingsCard } from "./settings/SettingsCard"

const WRITE_ROLES = ["Finance", "F&B Manager", "Hotel Admin", "System Manager", "Administrator"]
const STATIONS = ["Kitchen", "Tandoor", "Grill", "Fryer", "Bar"]

interface KitchenPrinter {
  name: string
  printer_name: string
  connection: "Print station" | "Direct IP"
  paper_width: string
  copies: number
  ip_address: string | null
  port: number | null
  fallback_printer: string | null
  disabled: 0 | 1
  prints_kots: 0 | 1
  prints_bills: 0 | 1
  last_seen: string | null
  last_printed: string | null
  last_error: string | null
  queued: number
  failed_today: number
  online: boolean | null
  routes: { outlet: string; prep_station: string }[]
}

type PrinterDraft = Omit<
  KitchenPrinter,
  "name" | "last_seen" | "last_printed" | "last_error" | "queued" | "failed_today" | "online"
> & { name?: string }

const blankPrinter = (): PrinterDraft => ({
  printer_name: "",
  connection: "Print station",
  paper_width: "80 mm",
  copies: 1,
  ip_address: "",
  port: 9100,
  fallback_printer: null,
  disabled: 0,
  prints_kots: 1,
  prints_bills: 0,
  routes: [],
})

export default function KitchenPrinters() {
  const { t } = useT()
  const { allowed } = useAuth()
  const canEdit = allowed("Kitchen Printer", "configure_printers", WRITE_ROLES)
  const property = getCurrentProperty()

  const [printers, setPrinters] = useState<KitchenPrinter[] | null>(null)
  const [outlets, setOutlets] = useState<{ name: string; outlet_name: string }[]>([])
  const [form, setForm] = useState<PrinterDraft | null>(null)
  /** the form as it opened, to know what was typed */
  const [opened, setOpened] = useState("")
  const [loadErr, setLoadErr] = useState<string | null>(null)
  /** what the server refused, in the form or on the list */
  const [err, setErr] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    if (!property) return
    call<KitchenPrinter[]>("kamra.printing.printers", { property })
      .then((rows) => {
        setPrinters(rows)
        setLoadErr(null)
      })
      .catch((e) => setLoadErr(serverError(e)))
  }, [property])

  useEffect(() => {
    load()
    if (!property) return
    call<{ name: string; outlet_name: string }[]>("kamra.pos.outlets", { property })
      .then(setOutlets)
      .catch((e) => setLoadErr(serverError(e)))
    const tm = setInterval(load, 15_000)
    return () => clearInterval(tm)
  }, [load, property])

  function edit(draft: PrinterDraft) {
    setForm(draft)
    setOpened(JSON.stringify(draft))
    setErr(null)
    setNote(null)
  }
  function close() {
    if (JSON.stringify(form) !== opened && !window.confirm(t("Discard changes?"))) return
    setForm(null)
    setErr(null)
  }

  const outletName = (o: string) =>
    outlets.find((x) => x.name === o)?.outlet_name || o
  const has = (o: string, st: string) =>
    !!form?.routes.some((r) => r.outlet === o && r.prep_station === st)

  function toggle(o: string, st: string) {
    if (!form || !canEdit) return
    let routes = form.routes
    if (st === "") {
      routes = has(o, "")
        ? routes.filter((r) => r.outlet !== o)
        : [...routes.filter((r) => r.outlet !== o), { outlet: o, prep_station: "" }]
    } else {
      routes = routes.filter((r) => !(r.outlet === o && r.prep_station === ""))
      routes = has(o, st)
        ? routes.filter((r) => !(r.outlet === o && r.prep_station === st))
        : [...routes, { outlet: o, prep_station: st }]
    }
    setForm({ ...form, routes })
  }

  async function save() {
    if (!form || !property || !canEdit) return
    setBusy(true)
    setErr(null)
    try {
      const { name, ...printer } = form
      await call("kamra.printing.save_printer", {
        property,
        name: name || null,
        printer: JSON.stringify(printer),
      })
      setForm(null)
      setNote(t("Printer saved."))
      load()
    } catch (e) {
      setErr(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  async function remove(p: KitchenPrinter) {
    if (!canEdit || !window.confirm(t("Remove {name}? Its KOTs go back to each till.", { name: p.printer_name }))) return
    setErr(null)
    setNote(null)
    try {
      await call("kamra.printing.delete_printer", { name: p.name })
      setNote(t("Printer removed."))
      load()
    } catch (e) {
      setErr(serverError(e))
    }
  }

  async function test(p: KitchenPrinter) {
    if (!canEdit) return
    setErr(null)
    setNote(null)
    try {
      await call("kamra.printing.test_print", { name: p.name })
      setNote(
        p.connection === "Print station"
          ? t("Test page sent. It prints on the kitchen screen set to print for {printer}.", {
              printer: p.printer_name,
            })
          : t("Test page sent to {ip}.", { ip: p.ip_address || "" }),
      )
      setTimeout(load, 4000)
    } catch (e) {
      setErr(serverError(e))
    }
  }

  // tick printers to test or remove several at once
  const listed = printers ?? []
  const selection = useRowSelection<KitchenPrinter>(listed, (p) => p.name, [property])
  const describe = (p: KitchenPrinter) => ({ key: p.name, label: p.printer_name })
  const printerActions: BulkAction<KitchenPrinter>[] = [
    {
      key: "test",
      label: t("Test print"),
      icon: <Printer className="size-4" aria-hidden />,
      hidden: !canEdit,
      run: async (list) => {
        const out = await runEach(list, describe, (p) => call("kamra.printing.test_print", { name: p.name }), serverError)
        if (out.every((o) => !o.error)) setNote(t("Test pages sent to {n} printers.", { n: list.length }))
        setTimeout(load, 4000)
        return out
      },
    },
    {
      key: "remove",
      label: t("Remove"),
      icon: <Trash2 className="size-4" aria-hidden />,
      kind: "danger",
      hidden: !canEdit,
      confirm: (list) => t("Remove {n} printers? Their KOTs go back to each till.", { n: list.length }),
      run: async (list) => {
        const out = await runEach(list, describe, (p) => call("kamra.printing.delete_printer", { name: p.name }), serverError)
        load()
        return out
      },
    },
  ]

  const status = (p: KitchenPrinter) => {
    if (p.disabled) return { tone: "bg-zinc-300", text: t("Disabled") }
    if (p.last_error && p.failed_today) return { tone: "bg-rose-500", text: p.last_error }
    if (p.connection === "Print station") {
      return p.online
        ? { tone: "bg-emerald-500", text: t("A kitchen screen is printing for it") }
        : { tone: "bg-amber-500", text: t("No kitchen screen is printing for it right now") }
    }
    return p.last_printed
      ? { tone: "bg-emerald-500", text: t("Last printed {at}", { at: fmtWhen(p.last_printed) }) }
      : { tone: "bg-zinc-300", text: t("Not used yet") }
  }

  if (!property) return (
    <>
      <PageTitle>{t("Kitchen printers")}</PageTitle>
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{t("Pick a property first.")}</p>
    </>
  )

  return (
    <div className="space-y-4">
      <PageTitle>{t("Kitchen printers")}</PageTitle>
      <PrimaryAction
        selected={selection.selected}
        onClear={selection.clear}
        actions={printerActions}
        add={canEdit ? { label: t("Add printer"), onClick: () => edit(blankPrinter()) } : undefined}
        topBar
      />
      {loadErr && <LoadFailedBanner error={loadErr} onRetry={load} />}
      {!form && <Problem text={err} />}
      <Done>{note}</Done>

      <SettingsCard id="printers" icon={Printer} title="Printers at this property"
        tip="Which printer gets which KOTs. Two restaurants can share a kitchen printer, and the bar's drinks can print at the bar. With no printers here, each till prints its own KOTs.">
        {!printers && !loadErr && <p className="px-5 py-8 text-center text-sm text-zinc-600">{t("Loading…")}</p>}
        {printers?.length === 0 && (
          <div className="px-5 py-8 text-center">
            <p className="text-sm font-medium text-zinc-800">{t("No kitchen printers yet.")}</p>
            <p className="mx-auto mt-1 max-w-lg text-xs text-zinc-600">
              {t("Add a printer to route KOTs by outlet and station. Status (online, waiting, failed) shows here once a kitchen screen is set to Print for it.")}
            </p>
          </div>
        )}
        {printers?.map((p) => {
          const st = status(p)
          return (
            <div key={p.name} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-5 py-3">
              {canEdit && (
                <span className="pt-0.5">
                  <SelectBox checked={selection.isSelected(p)} onChange={() => selection.toggle(p)}
                    label={t("Select {name}", { name: p.printer_name })} />
                </span>
              )}
              <div className="min-w-0 flex-1 basis-56">
                <p className="flex flex-wrap items-center gap-x-2 text-sm">
                  <span className={cn("size-2 shrink-0 rounded-full", st.tone)} title={translate(st.text)} aria-hidden />
                  <span className={cn("font-semibold", p.disabled ? "text-zinc-600" : "text-zinc-900")}>{p.printer_name}</span>
                  <span className="text-xs text-zinc-600">
                    {p.connection === "Direct IP" ? `${t("Direct IP")} ${p.ip_address}:${p.port || 9100}` : t("Print station")}
                    {" · "}{p.paper_width}
                    {p.copies > 1 ? ` · ×${p.copies}` : ""}
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-zinc-700">
                  {p.routes.length
                    ? p.routes.map((r) => `${outletName(r.outlet)} · ${r.prep_station ? t(r.prep_station) : t("all stations")}`).join(", ")
                    : t("Prints nothing yet - choose outlets and stations.")}
                </p>
                <p className="mt-0.5 text-xs text-zinc-600">
                  {translate(st.text)}
                  {p.connection === "Print station" && !p.disabled
                    ? ` · ${p.last_printed ? t("Last printed {at}", { at: fmtWhen(p.last_printed) }) : t("Not used yet")}` : ""}
                  {p.queued ? ` · ${t("{n} waiting", { n: p.queued })}` : ""}
                  {p.failed_today ? ` · ${t("{n} failed today", { n: p.failed_today })}` : ""}
                </p>
              </div>
              {canEdit && (
                <div className="flex shrink-0 gap-1">
                  <Button variant="outline" onClick={() => test(p)}>{t("Test print")}</Button>
                  <Button
                    variant="ghost"
                    aria-label={`${t("Edit")} ${p.printer_name}`}
                    title={t("Edit")}
                    onClick={() =>
                      edit({
                        name: p.name,
                        printer_name: p.printer_name,
                        connection: p.connection,
                        paper_width: p.paper_width,
                        copies: p.copies,
                        ip_address: p.ip_address || "",
                        port: p.port || 9100,
                        fallback_printer: p.fallback_printer,
                        disabled: p.disabled,
                        prints_kots: p.prints_kots ?? 1,
                        prints_bills: p.prints_bills ?? 0,
                        routes: p.routes,
                      })
                    }
                  >
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                  <Button variant="ghost" className="text-rose-600 hover:bg-rose-50"
                    aria-label={`${t("Remove")} ${p.printer_name}`} title={t("Remove")} onClick={() => remove(p)}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </SettingsCard>
      <p className="text-xs text-zinc-600">
        {t("On a kitchen device, open")}{" "}
        <Link to="/kitchen" className="font-medium text-brand-700 hover:underline">{t("Kitchen Display")}</Link>{" "}
        {t("and choose Print for this printer.")}
      </p>

      {form && canEdit && (
        <Sheet
          medium
          title={form.name ? form.printer_name || t("Edit") : t("Add printer")}
          onClose={close}
          footer={
            <>
              <Problem text={err} />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={close}>{t("Cancel")}</Button>
                <Button disabled={busy} onClick={save}>{busy ? t("Saving…") : t("Save printer")}</Button>
              </div>
            </>
          }
        >
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Labelled label={t("Printer name")}>
                <input
                  className={inputCls}
                  value={form.printer_name}
                  placeholder={t("Main kitchen")}
                  onChange={(e) => setForm({ ...form, printer_name: e.target.value })}
                />
              </Labelled>
              <Labelled label={t("Connection")} hint={form.connection === "Print station"
                    ? t(
                        "Any printer - USB, network or Bluetooth - attached to a device in the kitchen. On that device, open the kitchen display and pick this printer under Print for.",
                      )
                    : t(
                        "Kamra sends the ticket straight to the printer's network address. Only works when the Kamra server is on the same network as the printer, not on a cloud server.",
                      )}>
                <select
                  className={inputCls}
                  value={form.connection}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      connection: e.target.value as PrinterDraft["connection"],
                    })
                  }
                >
                  <option value="Print station">
                    {t("Print station (a kitchen screen prints it)")}
                  </option>
                  <option value="Direct IP">
                    {t("Direct IP (Kamra on the hotel network)")}
                  </option>
                </select>
              </Labelled>
              {form.connection === "Direct IP" && (
                <>
                  <Labelled label={t("IP address")}>
                    <input
                      className={inputCls}
                      value={form.ip_address || ""}
                      placeholder="192.168.1.50"
                      onChange={(e) => setForm({ ...form, ip_address: e.target.value })}
                    />
                  </Labelled>
                  <Labelled label={t("Port")}>
                    <input
                      className={inputCls}
                      type="number"
                      value={form.port ?? 9100}
                      onChange={(e) =>
                        setForm({ ...form, port: Number(e.target.value) || 9100 })
                      }
                    />
                  </Labelled>
                </>
              )}
              <Labelled label={t("Paper width")}>
                <select
                  className={inputCls}
                  value={form.paper_width}
                  onChange={(e) => setForm({ ...form, paper_width: e.target.value })}
                >
                  <option>80 mm</option>
                  <option>58 mm</option>
                </select>
              </Labelled>
              <Labelled label={t("Copies")}>
                <select
                  className={inputCls}
                  value={form.copies}
                  onChange={(e) => setForm({ ...form, copies: Number(e.target.value) })}
                >
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </Labelled>
              <Labelled label={t("Fallback printer")} hint={t("Where a ticket goes if this printer fails.")}>
                <select
                  className={inputCls}
                  value={form.fallback_printer || ""}
                  onChange={(e) =>
                    setForm({ ...form, fallback_printer: e.target.value || null })
                  }
                >
                  <option value="">{t("None")}</option>
                  {(printers ?? [])
                    .filter((p) => p.name !== form.name)
                    .map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.printer_name}
                      </option>
                    ))}
                </select>
              </Labelled>
              <div className="sm:col-span-2">
                <p className="mb-1 text-sm font-medium text-zinc-800">{t("This printer prints")}</p>
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand-600"
                      checked={!!form.prints_kots}
                      onChange={(e) =>
                        setForm({ ...form, prints_kots: e.target.checked ? 1 : 0 })
                      }
                    />
                    {t("KOTs (kitchen and bar tickets)")}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand-600"
                      checked={!!form.prints_bills}
                      onChange={(e) =>
                        setForm({ ...form, prints_bills: e.target.checked ? 1 : 0 })
                      }
                    />
                    {t("Bills and receipts")}
                  </label>
                </div>
                <span className="mt-1 block text-xs text-zinc-600">
                  {t("KOTs follow the outlet and station routes below. A bill goes to the printer chosen on the till, else to a bill printer routed to the bill's outlet.")}
                </span>
              </div>
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-brand-600"
                  checked={!!form.disabled}
                  onChange={(e) =>
                    setForm({ ...form, disabled: e.target.checked ? 1 : 0 })
                  }
                />
                {t("Disabled")}
              </label>
            </div>

            <div>
              <p className="mb-1.5 text-sm font-medium text-zinc-800">{t("Routes: outlets and stations this printer serves")}</p>
              {outlets.length === 0 ? (
                <p className="text-sm text-zinc-600">
                  {t("Add an outlet first.")}{" "}
                  <Link to="/outlets" className="text-brand-700 underline-offset-2 hover:underline">
                    {t("Outlets")}
                  </Link>
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[28rem] text-sm">
                    <thead>
                      <tr className="text-xs text-zinc-600">
                        <th className="py-1 text-start font-medium">{t("Outlet")}</th>
                        <th className="px-2 py-1 font-medium">{t("All stations")}</th>
                        {STATIONS.map((st) => (
                          <th key={st} className="px-2 py-1 font-medium">
                            {t(st)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {outlets.map((o) => (
                        <tr key={o.name} className="border-t border-zinc-100">
                          <td className="py-1.5 pe-2">{o.outlet_name}</td>
                          <td className="px-2 text-center">
                            <input
                              type="checkbox"
                              className="size-4 accent-brand-600"
                              checked={has(o.name, "")}
                              onChange={() => toggle(o.name, "")}
                              aria-label={(`${o.outlet_name} - ${t("All stations")}`)}
                            />
                          </td>
                          {STATIONS.map((st) => (
                            <td key={st} className="px-2 text-center">
                              <input
                                type="checkbox"
                                className="size-4 accent-brand-600"
                                checked={has(o.name, "") || has(o.name, st)}
                                disabled={has(o.name, "")}
                                onChange={() => toggle(o.name, st)}
                                aria-label={translate(`${o.outlet_name} - ${st}`)}
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-1.5 text-xs text-zinc-600">
                {t(
                  "A station comes from each menu item. Tick the same outlet on several printers to print a copy on each.",
                )}
              </p>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  )
}
