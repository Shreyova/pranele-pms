import { useState } from "react"
import { X } from "lucide-react"

import { Button } from "./ui/button"
import { Problem } from "./ui/section-card"
import { Sheet } from "./ui/sheet"
import { call, getCurrentProperty } from "../lib/api"
import { useT } from "../lib/i18n"
import { serverError } from "../lib/resource"
import { roomNo, TICKET_CATEGORIES, TICKET_PRIORITIES } from "../lib/tickets"

const inputCls = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"

/** A request a guest made at the desk. What was typed stays when it is refused. */
export default function NewTicketSheet({ rooms, onClose, onCreated }: {
  rooms: string[]
  onClose: () => void
  onCreated: () => void
}) {
  const { t } = useT()
  const [form, setForm] = useState({
    subject: "", category: "Housekeeping", priority: "Medium",
    rooms: [] as string[], description: "",
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const typed = !!(form.subject.trim() || form.description.trim() || form.rooms.length)
  const close = () => { if (!typed || window.confirm(t("Discard changes?"))) onClose() }

  async function create() {
    setBusy(true)
    setError(null)
    try {
      await call("kamra.api.create_ticket", {
        property: getCurrentProperty(),
        subject: form.subject,
        category: form.category,
        priority: form.priority,
        rooms: form.rooms.length ? JSON.stringify(form.rooms) : undefined,
        description: form.description || undefined,
      })
      onCreated()
    } catch (e) {
      setError(serverError(e))
      setBusy(false)
    }
  }

  return (
    <Sheet
      title={t("New ticket")}
      description={t("Guest request - SLA starts from priority at creation")}
      onClose={close}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={close}>{t("Cancel")}</Button>
          <Button disabled={busy || !form.subject.trim()} onClick={create}>{t("Create ticket")}</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Problem text={error} />
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-zinc-600">
            {t("Subject")}
          </span>
          <input
            className={inputCls}
            placeholder={t("What does the guest need?")}
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value })}
            autoFocus
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-zinc-600">
              {t("Category")}
            </span>
            <select
              className={inputCls}
              value={form.category}
              onChange={(e) =>
                setForm({ ...form, category: e.target.value })
              }
            >
              {TICKET_CATEGORIES.map((c) => (
                <option key={c} value={c}>{t(c)}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-zinc-600">
              {t("Priority")}
            </span>
            <select
              className={inputCls}
              value={form.priority}
              onChange={(e) =>
                setForm({ ...form, priority: e.target.value })
              }
            >
              {TICKET_PRIORITIES.map((p) => (
                <option key={p} value={p}>{t(p)}</option>
              ))}
            </select>
          </label>
        </div>
        <div>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-zinc-600">
              {t("Rooms")}
            </span>
            <select
              className={inputCls}
              value=""
              onChange={(e) => {
                const r = e.target.value
                if (r && !form.rooms.includes(r)) setForm({ ...form, rooms: [...form.rooms, r] })
              }}
            >
              <option value="">{form.rooms.length ? t("Add another room") : t("No room")}</option>
              {rooms.filter((r) => !form.rooms.includes(r)).map((r) => (
                <option key={r} value={r}>
                  {t("Room {n}", { n: roomNo(r) })}
                </option>
              ))}
            </select>
          </label>
          {form.rooms.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {form.rooms.map((r) => (
                <span key={r} className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 py-0.5 ps-2.5 pe-1 text-sm">
                  {roomNo(r)}
                  <button
                    type="button"
                    className="rounded-full p-0.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-700"
                    aria-label={t("Remove room {n}", { n: roomNo(r) })}
                    onClick={() => setForm({ ...form, rooms: form.rooms.filter((x) => x !== r) })}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </span>
              ))}
            </div>
          )}
          <p className="mt-1.5 text-xs text-zinc-500">
            {t("Same problem in many rooms, like the Wi-Fi on a floor? Add them all: each room gets its own ticket, linked together.")}
          </p>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-zinc-600">
            {t("Details")}
          </span>
          <textarea
            className={inputCls}
            rows={3}
            placeholder={t("Anything the staff should know (optional)")}
            value={form.description}
            onChange={(e) =>
              setForm({ ...form, description: e.target.value })
            }
          />
        </label>
      </div>
    </Sheet>
  )
}
