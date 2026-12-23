import { useLayoutEffect, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { ArrowLeft } from "lucide-react"
import { Link } from "react-router-dom"

/** Where the app shell puts the page's title: in the top bar, beside New
 *  booking. A page that puts its title here needs no breadcrumb. */
export const PAGE_TITLE_SLOT = "kamra-page-title"

function InTitleSlot({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setSlot(document.getElementById(PAGE_TITLE_SLOT)), [])
  return slot ? createPortal(children, slot) : null
}

/** The page's title, in the shell's top bar instead of a row of its own. */
export function PageTitle({ children }: { children: ReactNode }) {
  return <InTitleSlot><h1 className="truncate text-xl font-semibold text-zinc-900">{children}</h1></InTitleSlot>
}

/** The way back to the list, in the title's place, on the page of one record. */
export function PageBack({ to, children }: { to: string; children: ReactNode }) {
  return (
    <InTitleSlot>
      <Link to={to} className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-900">
        <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
        {children}
      </Link>
    </InTitleSlot>
  )
}
