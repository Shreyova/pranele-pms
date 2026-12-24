import type { ReactNode } from "react"
import { useT } from "../../lib/i18n"
import { cn } from "../../lib/utils"
import { InfoTip } from "../InfoTip"
import { Card, CardContent, CardHeader, CardTitle } from "./card"

/** One part of a page, under a tinted heading: its explanation behind the
 *  (i), its own button at the end. */
export function SectionCard({ title, tint, tip, action, children }: {
  title: string
  /** a background class for the heading, such as "bg-brand-50" */
  tint: string
  tip?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader className={cn("min-h-12 flex-wrap gap-x-3 gap-y-1 rounded-t-xl pb-2 pt-2", tint)}>
        <div className="flex items-center gap-1.5">
          <CardTitle>{title}</CardTitle>
          {tip ? <InfoTip>{tip}</InfoTip> : null}
        </div>
        {action}
      </CardHeader>
      <CardContent className="@container pt-2">{children}</CardContent>
    </Card>
  )
}

/** What the server refused, in the part of the page that asked. */
export function Problem({ text }: { text?: string | null }) {
  const { t } = useT()
  return text ? <p role="alert" className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{t(text)}</p> : null
}
