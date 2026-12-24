import { useEffect, useRef } from "react"
import { X } from "lucide-react"
import { Button } from "./button"
import { t as translate, useUILanguage } from "../../lib/i18n"

/**
 * Right-side drawer for create/edit forms - Kamra's standard form surface.
 * Content scrolls; header and footer stay pinned.
 */
export function Sheet(props: {
  title: string
  description?: string
  onClose: () => void
  footer?: React.ReactNode
  children: React.ReactNode
  /** Wide surface (~2/3 screen) for rich detail panels. */
  wide?: boolean
  /** One readable column (~768px): a form with a few sections. */
  medium?: boolean
  /** A popup in the middle of the screen (~720px) instead of a drawer, over a light grey body
   *  so white cards stand out. */
  centered?: boolean
  /** Changing it scrolls the body back to the top (a form that was cleared for the next record). */
  scrollKey?: number
}) {
  useUILanguage()
  // Escape does what the X does now, not what it did when the sheet opened
  const close = useRef(props.onClose)
  close.current = props.onClose
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    body.current?.scrollTo(0, 0)
  }, [props.scrollKey])
  // the keyboard starts in the sheet, and goes back to what opened it
  const panel = useRef<HTMLDivElement>(null)
  const opener = useRef(document.activeElement)
  useEffect(() => {
    const el = panel.current
    const from = opener.current
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
    return () => {
      const now = document.activeElement
      if (from instanceof HTMLElement && from.isConnected && (!now || now === document.body || el?.contains(now)))
        from.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current()
    }
    document.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
    }
  }, [])

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true">
      <div
        className="absolute inset-0 bg-black/40 animate-fade-in"
        onClick={props.onClose}
        aria-hidden
      />
      <div
        ref={panel}
        tabIndex={-1}
        className={"outline-none " + (
          props.centered
            ? "absolute left-1/2 top-1/2 flex max-h-[90vh] w-[min(720px,94%)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl bg-white shadow-2xl animate-fade-in"
            : props.wide
            ? "absolute inset-y-0 right-0 flex w-full flex-col bg-white shadow-2xl animate-sheet-in md:w-2/3"
            : props.medium
              ? "absolute inset-y-0 right-0 flex w-full max-w-3xl flex-col bg-white shadow-2xl animate-sheet-in"
              : "absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-white shadow-2xl animate-sheet-in"
        )}
      >
        <div className="flex items-start justify-between border-b border-zinc-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold">{props.title}</h2>
            {props.description && (
              <p className="mt-0.5 text-sm text-zinc-400">
                {props.description}
              </p>
            )}
          </div>
          <Button variant="ghost" onClick={props.onClose} aria-label={translate("Close")}>
            <X className="size-5" />
          </Button>
        </div>

        <div
          ref={body}
          className={
            props.centered
              ? "flex-1 overflow-y-auto bg-zinc-50 px-5 py-4"
              : "flex-1 overflow-y-auto px-6 py-5"
          }
        >
          {props.children}
        </div>

        {props.footer && (
          <div className="border-t border-zinc-100 bg-zinc-50 px-6 py-4">
            {props.footer}
          </div>
        )}
      </div>
    </div>
  )
}
