import { useCallback, useEffect, useRef, useState } from "react"
import { ArrowLeft, Check, Clock, MessageCircle, Send, Settings2, TriangleAlert } from "lucide-react"
import { Link } from "react-router-dom"

import { InfoTip } from "../components/InfoTip"
import { Button } from "../components/ui/button"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { Problem } from "../components/ui/section-card"
import { call, getCurrentProperty } from "../lib/api"
import { ADMIN_ROLES } from "../lib/apps"
import { useAuth } from "../lib/auth"
import { useT } from "../lib/i18n"
import { serverError } from "../lib/resource"
import { toFullPath } from "../lib/routing"
import { clock } from "../lib/shortDay"
import { cn } from "../lib/utils"

/* The desk's WhatsApp inbox: conversations on the left, the open one on
   the right, replies into the guest's 24-hour session window. */

interface Thread {
  number: string
  guest: string | null
  guest_name: string
  reservation: string | null
  last_message: string
  last_direction: "Inbound" | "Outbound"
  last_status: string
  last_at: string
}
interface Msg {
  name: string
  direction: "Inbound" | "Outbound"
  message_type: "Text" | "Template"
  template_name: string | null
  content: string
  status: string
  error: string | null
  creation: string
  reservation: string | null
}

const PANE = "min-h-0 flex-col rounded-xl border border-zinc-200 bg-white"

/** Whether what we sent went out, by its sign and its name. */
function SentStatus({ status }: { status: string }) {
  const { t } = useT()
  const failed = status === "Failed"
  const Icon = failed ? TriangleAlert : status === "Queued" ? Clock : Check
  return (
    <span className={cn("inline-flex items-center gap-1", failed && "font-medium text-rose-700")}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {t(status)}
    </span>
  )
}

function Bubble({ msg }: { msg: Msg }) {
  const { t } = useT()
  const out = msg.direction === "Outbound"
  const failed = msg.status === "Failed"
  return (
    <li className={cn("w-fit max-w-[78%] rounded-2xl border px-3.5 py-2 text-sm text-zinc-900",
      out ? "ms-auto rounded-ee-md" : "rounded-es-md border-zinc-200 bg-white",
      out && (failed ? "border-rose-200 bg-rose-50" : "border-brand-200 bg-brand-50"))}>
      <span className="sr-only">{t(msg.direction)}</span>
      {msg.message_type === "Template" ? (
        <p className="mb-0.5 break-words text-xs font-medium text-zinc-600">{t("template · ")}{msg.template_name}</p>
      ) : null}
      <p dir="auto" className="whitespace-pre-wrap break-words">{msg.content}</p>
      <p className="mt-1 flex flex-wrap items-center justify-end gap-x-2 text-xs text-zinc-600">
        {clock(msg.creation)}
        {out ? <SentStatus status={msg.status} /> : null}
      </p>
      {failed && msg.error ? <p className="mt-0.5 break-words text-xs text-rose-700">{t(msg.error)}</p> : null}
    </li>
  )
}

/** One guest's messages and the reply box. Keyed by number, so nothing of one
 *  guest is ever shown, or sent, to another. */
function Conversation({ thread, shown, draft, onDraft, onSent, onBack }: {
  thread: Thread
  /** picked on a phone: until then it is loaded but hidden */
  shown: boolean
  draft: string
  onDraft: (text: string) => void
  onSent: () => void
  onBack: () => void
}) {
  const { t } = useT()
  const property = getCurrentProperty()
  const { number } = thread
  const [data, setData] = useState<{ messages: Msg[]; session_open: boolean } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const latest = useRef(0)
  const list = useRef<HTMLUListElement>(null)

  const load = useCallback(() => {
    const mine = ++latest.current
    call<{ messages: Msg[]; session_open: boolean }>("kamra.whatsapp.thread", { property, number })
      .then((d) => {
        if (mine !== latest.current) return
        setData(d)
        setFailed(null)
      })
      .catch((e) => { if (mine === latest.current) setFailed(serverError(e)) })
  }, [property, number])

  useEffect(() => {
    load()
    const timer = setInterval(load, 10_000)
    return () => clearInterval(timer)
  }, [load])

  // the newest message in view, without moving the page itself
  const count = data?.messages.length ?? 0
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [count, shown])

  async function send() {
    const text = draft.trim()
    if (!text || busy) return
    setBusy(true)
    setError(null)
    try {
      await call("kamra.whatsapp.reply", { property, number, text })
      onDraft("")
      load()
      onSent()
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  // a reply from the desk isn't tied to the stay, so the last message that is
  const stay = thread.reservation ?? [...(data?.messages ?? [])].reverse().find((m) => m.reservation)?.reservation
  return (
    <>
      <div className="flex items-center gap-2 border-b border-zinc-200 px-4 py-2.5">
        <button type="button" onClick={onBack} aria-label={t("Back")}
          className="-ms-1.5 rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-brand-600 @[44rem]:hidden">
          <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
        </button>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-zinc-900">{thread.guest_name}</h2>
          {thread.guest_name !== number ? <p className="text-xs text-zinc-600" dir="ltr">{number}</p> : null}
        </div>
        {stay ? (
          <a href={toFullPath(`/grc/${encodeURIComponent(stay)}`)} target="_blank" rel="noreferrer"
            className="ms-auto shrink-0 rounded text-sm font-medium text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600">
            {t("Open stay →")}
          </a>
        ) : null}
      </div>
      {failed ? <div className="px-4 pt-3 [&>div]:mb-0"><LoadFailedBanner error={failed} onRetry={load} /></div> : null}
      {data ? (
        <ul ref={list} tabIndex={0} aria-label={t("Messages")}
          className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600">
          {data.messages.map((m) => <Bubble key={m.name} msg={m} />)}
        </ul>
      ) : (
        <div className="flex-1 p-4">
          {failed ? null : <div className="h-full min-h-32 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />}
        </div>
      )}
      <div className="space-y-2 border-t border-zinc-200 p-3">
        {data && !data.session_open ? (
          <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <Clock className="mt-px size-3.5 shrink-0" aria-hidden />
            {t("No guest message in the last 24 hours - WhatsApp only delivers templates outside the session window. A guest writing to you reopens it.")}
          </p>
        ) : null}
        <Problem text={error} />
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void send() }}>
          <input
            className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-2 focus:outline-offset-1 focus:outline-brand-600"
            aria-label={t("Reply to the guest…")} placeholder={t("Reply to the guest…")}
            value={draft} onChange={(e) => onDraft(e.target.value)} />
          <Button type="submit" disabled={busy || !draft.trim()}>
            <Send className="size-4 rtl:-scale-x-100" aria-hidden />
            {t("Send")}
          </Button>
        </form>
      </div>
    </>
  )
}

export default function WhatsAppChat() {
  const { t } = useT()
  const { allowed } = useAuth()
  const property = getCurrentProperty()
  const [threads, setThreads] = useState<Thread[] | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [active, setActive] = useState<string | null>(null)
  /** a phone shows the list, then the one conversation picked from it */
  const [picked, setPicked] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, string>>({})

  const load = useCallback(() => {
    call<Thread[]>("kamra.whatsapp.threads", { property })
      .then((rows) => {
        setThreads(rows)
        setFailed(null)
        setActive((a) => a ?? rows[0]?.number ?? null)
      })
      .catch((e) => setFailed(serverError(e)))
  }, [property])
  useEffect(() => {
    load()
    const timer = setInterval(load, 15_000)
    return () => clearInterval(timer)
  }, [load])

  const current = threads?.find((x) => x.number === active)
  // Channels opens for the admins only, as in Settings
  const connect = allowed("WhatsApp Message", "configure", ADMIN_ROLES) ? (
    <Link to="/channels"
      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-brand-600">
      <Settings2 className="size-4" aria-hidden />
      {t("Connect a number")}
    </Link>
  ) : null

  return (
    <>
      <PageTitle>{t("WhatsApp")}</PageTitle>
      <div className="@container">
        {failed ? <LoadFailedBanner error={failed} onRetry={load} /> : null}
        {!threads ? (failed ? null : (
          <div className="h-96 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
        )) : threads.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 p-10 text-center">
            <MessageCircle className="mx-auto size-8 text-zinc-400" aria-hidden />
            <p className="mt-3 text-sm font-medium text-zinc-900">{t("No conversations yet")}</p>
            <p className="mx-auto mb-4 mt-1 max-w-md text-sm text-zinc-600">
              {t("Connect your WhatsApp Business number under Channels and messages will start flowing: booking confirmations and check-in links go out on their own, and anything guests write appears here.")}
            </p>
            {connect}
          </div>
        ) : (
          <div className="grid h-[calc(100dvh-10rem)] min-h-96 gap-3 @[44rem]:grid-cols-[minmax(16rem,1fr)_2fr]">
            <section aria-label={t("Messages")} className={cn(PANE, "@[44rem]:flex", picked ? "hidden" : "flex")}>
              <div className="flex items-center gap-1.5 border-b border-zinc-200 px-4 py-2">
                <h2 className="text-sm font-semibold text-zinc-900">{t("Messages")}</h2>
                <InfoTip label={t("WhatsApp")}>
                  {t("Guest conversations on your own number - confirmations go out automatically, replies land here and on the desk queue.")}
                </InfoTip>
                <span className="ms-auto">{connect}</span>
              </div>
              <ul className="min-h-0 flex-1 divide-y divide-zinc-100 overflow-y-auto">
                {threads.map((x) => (
                  <li key={x.number}>
                    <button type="button" aria-current={x.number === active || undefined}
                      onClick={() => { setActive(x.number); setPicked(true) }}
                      className={cn("w-full px-4 py-3 text-start focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600",
                        x.number === active ? "@[44rem]:bg-brand-50" : "hover:bg-zinc-50")}>
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-zinc-900">{x.guest_name}</span>
                        <span className="shrink-0 text-xs text-zinc-600">{clock(x.last_at)}</span>
                      </span>
                      <span className="mt-0.5 flex items-center gap-2 text-xs text-zinc-600">
                        <span className="min-w-0 flex-1 truncate">
                          {x.last_direction === "Outbound" ? `${t("You")}: ` : null}<bdi>{x.last_message}</bdi>
                        </span>
                        {x.last_status === "Failed" ? <SentStatus status="Failed" /> : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-label={current?.guest_name} className={cn(PANE, "@[44rem]:flex", picked ? "flex" : "hidden")}>
              {current ? (
                <Conversation key={current.number} thread={current} shown={picked} draft={drafts[current.number] ?? ""}
                  onDraft={(text) => setDrafts((d) => ({ ...d, [current.number]: text }))}
                  onSent={load} onBack={() => setPicked(false)} />
              ) : null}
            </section>
          </div>
        )}
      </div>
    </>
  )
}
