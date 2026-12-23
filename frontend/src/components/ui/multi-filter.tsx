import { useEffect, useRef, useState } from "react"
import { ChevronDown } from "lucide-react"
import { useT } from "../../lib/i18n"
import { cn } from "../../lib/utils"

/** A filter that takes several choices: a chip that opens a list to tick. */
export function MultiFilter({ label, options, value, onChange }: {
  label: string
  options: { value: string; label: string }[]
  value: string[]
  onChange: (value: string[]) => void
}) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    return () => document.removeEventListener("mousedown", onDown)
  }, [open])
  const picked = options.filter((o) => value.includes(o.value))
  return (
    <div ref={wrap} className="relative"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return
        e.stopPropagation()
        setOpen(false)
        button.current?.focus()
      }}>
      <button ref={button} type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm",
          picked.length ? "border-brand-200 bg-brand-50 text-brand-800" : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50",
        )}>
        {label}
        {picked.length ? <span className="font-medium">{picked.length > 1 ? picked.length : picked[0].label}</span> : null}
        <ChevronDown className="size-3.5 opacity-60" aria-hidden />
      </button>
      {open && (
        <div role="group" aria-label={label}
          className="absolute start-0 z-30 mt-1 w-56 rounded-xl border border-zinc-200 bg-white p-2 shadow-xl">
          {options.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-zinc-50">
              <input type="checkbox" className="size-4 accent-brand-600" checked={value.includes(o.value)}
                onChange={(e) => onChange(options.map((x) => x.value).filter((v) => (v === o.value ? e.target.checked : value.includes(v))))} />
              {o.label}
            </label>
          ))}
          {picked.length ? (
            <button type="button" onClick={() => onChange([])}
              className="mt-1 w-full rounded-lg px-2 py-1 text-start text-xs text-zinc-500 hover:text-zinc-700">
              {t("Clear")}
            </button>
          ) : null}
        </div>
      )}
    </div>
  )
}
