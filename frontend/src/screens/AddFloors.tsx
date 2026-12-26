import { useEffect, useState } from "react"

import { Sheet } from "../components/ui/sheet"
import { Button } from "../components/ui/button"
import { getCurrentProperty } from "../lib/api"
import { useT } from "../lib/i18n"
import { createResource, listResource, serverError } from "../lib/resource"

const inputCls =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm " +
  "focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
const MOST = 50

/** Several floors at once: a name with {n} in it, numbered upwards, and
 *  their place in the order. A floor that exists is left alone. */
export default function AddFloors({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t, tn } = useT()
  const [f, setF] = useState({ count: "3", first: "", pattern: `${t("Floor")} {n}`, order: "", step: "10" })
  const [names, setNames] = useState<Set<string> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    listResource("Floor", {
      fields: ["floor_name", "sort_order"], filters: [["property", "=", getCurrentProperty()]], limit: 500,
    })
      .then((rows) => {
        setNames(new Set(rows.map((r) => String(r.floor_name).toLowerCase())))
        // they start above the highest floor there is
        const top = Math.max(0, ...rows.map((r) => Number(r.sort_order) || 0))
        const last = Math.max(0, ...rows.map((r) => Number(/\d+/.exec(String(r.floor_name))?.[0]) || 0))
        setF((was) => ({ ...was, first: was.first || String(last + 1), order: was.order || String(top + 10) }))
      })
      .catch((e) => setError(serverError(e)))
  }, [])

  const count = Math.min(MOST, Math.max(0, Math.floor(Number(f.count) || 0)))
  const numbered = f.pattern.includes("{n}")
  const floors = numbered && f.first !== "" ? Array.from({ length: count }, (_, i) => {
    const name = f.pattern.replaceAll("{n}", String(Number(f.first) + i)).trim()
    return { name, order: (Number(f.order) || 0) + i * (Number(f.step) || 0), exists: !!names?.has(name.toLowerCase()) }
  }) : []
  const fresh = floors.filter((x) => !x.exists)

  async function create() {
    setBusy(true)
    setError(null)
    let made = 0
    try {
      for (const x of fresh) {
        await createResource("Floor", { property: getCurrentProperty(), floor_name: x.name, sort_order: x.order })
        made += 1
      }
      onDone()
    } catch (e) {
      // what was made before the refusal stays, and now counts as existing
      const done = fresh.slice(0, made).map((x) => x.name.toLowerCase())
      setNames((was) => new Set([...(was ?? []), ...done]))
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  const field = (key: keyof typeof f, label: string, hint?: string, number = true) => (
    <label className="text-sm">
      <span className="mb-1 block font-medium text-zinc-600">{t(label)}</span>
      <input type={number ? "number" : "text"} className={inputCls} value={f[key]}
        {...(key === "count" ? { min: 1, max: MOST } : {})}
        onChange={(e) => setF((was) => ({ ...was, [key]: e.target.value }))} />
      {hint && <span className="mt-1 block text-xs text-zinc-500">{t(hint)}</span>}
    </label>
  )
  return (
    <Sheet
      centered
      title={t("Add several floors")}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>{t("Cancel")}</Button>
          <Button disabled={!names || !fresh.length || busy} onClick={() => void create()}>
            {busy ? t("Saving…") : tn(fresh.length, "Create {n} floor", "Create {n} floors")}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
        <div className="grid gap-4 rounded-[14px] border border-zinc-200 bg-white p-4 sm:grid-cols-2">
          {field("count", "How many floors")}
          {field("first", "Number of the first floor")}
          <div className="sm:col-span-2">
            {field("pattern", "Name each floor", "{n} becomes the floor number.", false)}
            {!numbered && <span className="mt-1 block text-xs text-rose-700">{t("Put {n} in the name, so each floor gets its own.")}</span>}
          </div>
          {field("order", "Order starts at", "Lower numbers come first (for example 0, 10, 20).")}
          {field("step", "Step between floors")}
        </div>
        {floors.length > 0 && (
          <div className="overflow-hidden rounded-[14px] border border-zinc-200 bg-white">
            <table className="w-full text-sm">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th className="px-4 py-2 text-start font-medium">{t("Floor")}</th>
                  <th className="px-4 py-2 text-start font-medium">{t("Floor order")}</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 border-t border-zinc-100">
                {floors.map((x, i) => (
                  <tr key={i} className={x.exists ? "text-zinc-400" : "text-zinc-800"}>
                    <td className={"px-4 py-2" + (x.exists ? " line-through" : " font-medium")}>{x.name}</td>
                    <td className="px-4 py-2 tabular-nums">{x.order}</td>
                    <td className="px-4 py-2 text-end text-xs">{x.exists ? t("Already exists") : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Sheet>
  )
}
