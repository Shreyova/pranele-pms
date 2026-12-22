import { useLayoutEffect, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"

/** Where the app shell puts the page's title: in the top bar, beside New
 *  booking. A page that puts its title here needs no breadcrumb. */
export const PAGE_TITLE_SLOT = "kamra-page-title"

/** The page's title, in the shell's top bar instead of a row of its own. */
export function PageTitle({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setSlot(document.getElementById(PAGE_TITLE_SLOT)), [])
  const title = <h1 className="truncate text-xl font-semibold text-zinc-900">{children}</h1>
  return slot ? createPortal(title, slot) : null
}
