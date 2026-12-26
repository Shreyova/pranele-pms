import { useEffect } from "react"
import { useT } from "./i18n"

/** While something typed is not saved, ask before it is lost: when the tab
 *  closes, and when a link is clicked, before it is followed. `keeps` names
 *  the addresses that hold on to what was typed. */
export function useLeaveGuard(dirty: boolean, { onLeave, keeps }: {
  /** the reader chose to leave it behind */
  onLeave?: () => void
  /** the start of the addresses that keep the changes */
  keeps?: string
} = {}) {
  const { t } = useT()
  useEffect(() => {
    if (!dirty) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    const onLink = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.("a[href]")
      if (!link || link.getAttribute("target") === "_blank" || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return
      if (keeps && (link as HTMLAnchorElement).pathname.includes(keeps)) return
      if (confirm(t("Leave without saving your changes?"))) return onLeave?.()
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener("beforeunload", onUnload)
    document.addEventListener("click", onLink, true)
    return () => {
      window.removeEventListener("beforeunload", onUnload)
      document.removeEventListener("click", onLink, true)
    }
  }, [dirty, keeps, onLeave, t])
}
