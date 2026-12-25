/** Books check: whether the Guest and Deposit ledgers agree with every folio,
 *  what each of the four ledgers holds and who makes it up, and the journal by
 *  transaction code. Read only: every figure comes from kamra.ledger. */
import { useId, useState } from "react"
import { Link } from "react-router-dom"
import { CheckCircle2, ChevronDown, Info, TriangleAlert } from "lucide-react"

import { InfoTip } from "../components/InfoTip"
import { Button } from "../components/ui/button"
import { DataTable } from "../components/ui/data-table"
import { LoadFailedBanner } from "../components/ui/load-failed"
import { PageTitle } from "../components/ui/page-title"
import { SectionCard } from "../components/ui/section-card"
import { useBooks } from "../lib/books"
import { useT } from "../lib/i18n"
import { fmtMoney, useLocale } from "../lib/money"
import { shortDay } from "../lib/shortDay"
import { cn } from "../lib/utils"
import { controlCls } from "./recreation/shared"

type Translate = ReturnType<typeof useT>["t"]

/** What each ledger card means, where to see it, how entries get there and
 *  how a mistake is put right, for the (i) on the card. */
const helpFor = (t: Translate): Record<string, { what: string; where: string; changes: string; fix: string; drill: string; link?: [string, string] }> => ({
  Guest: {
    what: t("What guests owe on their bills right now: every charge posted to a guest's folio (room nights, restaurant and laundry charged to the room, extras) less what they paid, advances applied at check-in, and bills moved to a company. Positive means guests owe the hotel."),
    where: t("Billing and each guest's folio; departed guests who still owe are under Guests left owing in Billing."),
    changes: t("Added automatically: the night audit posts room nights, the restaurant and laundry post their bills, the desk adds charges and takes payments, check-out moves company bills to the city ledger."),
    fix: t("Entries are never edited or deleted. Void a wrong charge on the open folio, post a discount (allowance), refund an overpayment, or cancel a closed invoice and reissue it. Each one adds a correcting entry."),
    drill: t("Click the card: every folio with a balance, biggest first. Open a folio to see each line."),
    link: ["/billing", t("Open Billing")],
  },
  Deposit: {
    what: t("Advances held for guests who have not arrived yet. Negative means the hotel holds that money for them. An advance leaves this ledger when the guest checks in (it pays the stay) or when a no-show or cancellation fee uses it."),
    where: t("Each booking's folio; the total is Advances held in Receivables, and the night audit pack lists every booking holding one."),
    changes: t("Added when an advance or security deposit is taken on a booking; moved out at check-in, by a no-show or cancellation fee, or by a refund."),
    fix: t("Refund the advance from the booking's folio, or cancel the payment the same day. Nothing is edited in place."),
    drill: t("Click the card: every booking still holding an advance, with its status. A Cancelled or No Show one needs a refund or a fee."),
  },
  AR: {
    what: t("What companies and travel agents owe (the city ledger). A company's guest bill lands here at check-out; the company's payments take it off."),
    where: t("Receivables: each company's page shows every invoice, every payment and the bills it paid, with the running balance."),
    changes: t("Added at check-out when a bill goes to a company, or by a direct company invoice. Reduced by a recorded company payment or a credit note."),
    fix: t("Issue a credit note against the invoice, move a bill to another company (Transfer), or cancel and reissue the invoice. Each adds an entry; nothing is deleted."),
    drill: t("Click the card: every bill still open on a company's account. Each company's full history is in Receivables."),
    link: ["/receivables", t("Open Receivables")],
  },
  Package: {
    what: t("Meant for prepaid packages held until they are used (for example a meal plan sold with the room). Kamra does not post to it yet, so it stays at 0."),
    where: t("Nothing to see while it is 0."),
    changes: t("No screen posts to it today; package revenue goes to the Guest ledger with the room."),
    fix: t("Nothing to correct."),
    drill: t("Nothing to drill into while it is 0."),
  },
})

type DetailRow = {
  folio: string; guest_name?: string | null; folio_type?: string | null
  folio_status?: string | null; invoice_number?: string | null
  reservation?: string | null; stay_status?: string | null; company?: string | null
  debit: number; credit: number; balance: number; last_date: string
}

type Ledger = {
  ledger: string
  debit: number
  credit: number
  balance: number
}

/** Guest + Deposit ledger postings per folio against each folio's balance
 *  (kamra.ledger.folio_reconciliation). */
type Recon = {
  in_balance: boolean
  ledger_net: number
  folios_net: number
  difference: number
  folios_out: number
  folios: { folio: string; folio_type: string; status: string; balance: number; ledger: number; difference: number }[]
}

type Balances = { business_date: string; ledgers: Ledger[]; in_balance: boolean | null; reconciliation: Recon | null }
type JournalRow = { transaction_code: string; description: string; debit: number; credit: number; entries: number }

const TINT: Record<string, string> = { Guest: "bg-sky-50", Deposit: "bg-emerald-50", AR: "bg-amber-50", Package: "bg-zinc-50" }
/** a column that a narrow page leaves out */
const wide = "hidden @[48rem]:table-cell"

const nameOf = (t: Translate, ledger: string) => t(ledger) + t(" ledger")
/** a figure, with its minus in front in every language */
const Money = ({ n }: { n: number }) => <bdi dir="ltr" className="whitespace-nowrap">{fmtMoney(n || 0)}</bdi>

export default function Ledgers() {
  const { t } = useT()
  useLocale() // draws again once the currency is known
  // "" is the business date, whatever it is now, and the first of its month
  const [to, setTo] = useState("")
  const [from, setFrom] = useState("")
  const [help, setHelp] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const panels = useId()

  // balances as of `day`; the journal covers `start` to `day`
  const balances = useBooks<Balances>("kamra.ledger.ledger_balances", to ? { business_date: to } : {} as Record<string, string>)
  const day = to || balances.data?.business_date || ""
  const start = from || (day && `${day.slice(0, 8)}01`)
  const journal = useBooks<{ rows: JournalRow[] }>("kamra.ledger.journal_by_transaction_code",
    { business_date: day, from_date: start, to_date: day })
  const books = balances.data
  const helpFacts = help ? helpFor(t)[help] : undefined
  const range = start === day ? shortDay(day) : t("{a} to {b}", { a: shortDay(start), b: shortDay(day) })

  return (
    <>
      <PageTitle>{t("Books check")}</PageTitle>
      <div className="@container space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-600">
          <label className="flex items-center gap-2">
            {t("From")}
            <input type="date" className={controlCls} value={start} max={day || undefined} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="flex items-center gap-2">
            {t("To")}
            <input type="date" className={controlCls} value={day} onChange={(e) => setTo(e.target.value)} />
          </label>
          <InfoTip label={t("Books check")}>{t("Guest, deposit, company and package ledgers against every folio")}</InfoTip>
        </div>

        {balances.error ? <LoadFailedBanner error={balances.error} onRetry={balances.retry} /> : null}
        {!books ? (balances.error ? null : (
          <div className="h-48 animate-pulse rounded-xl bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
        )) : (
          <div className={cn("space-y-4", !balances.current && "opacity-60")} aria-busy={!balances.current}>
            <Verdict books={books} />
            <div className="grid gap-3 @[28rem]:grid-cols-2 @[44rem]:grid-cols-4">
              {books.ledgers.map((l) => {
                const shown = open === l.ledger
                return (
                  <div key={l.ledger} className={cn("relative rounded-xl px-4 py-3 hover:ring-1 hover:ring-zinc-300",
                    TINT[l.ledger], shown && "ring-2 ring-brand-600 hover:ring-2 hover:ring-brand-600")}>
                    <div className="flex min-h-6 items-center justify-between gap-2">
                      <h2 className="text-[13px] text-zinc-600">{nameOf(t, l.ledger)}</h2>
                      {/* over the button that covers the card */}
                      <button type="button" aria-label={`${t("What is this ledger?")} ${nameOf(t, l.ledger)}`}
                        aria-expanded={help === l.ledger} aria-controls={`${panels}-help`}
                        className={cn("relative z-10 rounded-full p-1 hover:bg-zinc-200/60 focus-visible:outline-2 focus-visible:outline-brand-600",
                          help === l.ledger ? "text-brand-700" : "text-zinc-500")}
                        onClick={() => setHelp(help === l.ledger ? null : l.ledger)}>
                        <Info className="size-4" aria-hidden />
                      </button>
                    </div>
                    <p className="mt-0.5 text-lg font-semibold tabular-nums text-zinc-900"><Money n={l.balance} /></p>
                    <p className="text-xs tabular-nums text-zinc-600"><span className="inline-block">{t("Dr ")}{fmtMoney(l.debit)}</span><span className="inline-block whitespace-pre">{t(" · Cr ")}{fmtMoney(l.credit)}</span></p>
                    <button type="button" aria-expanded={shown} aria-controls={`${panels}-detail`}
                      aria-label={`${nameOf(t, l.ledger)}: ${t(shown ? "Hide who makes it up" : "Who makes it up")}`}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-700 after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-600"
                      onClick={() => setOpen(shown ? null : l.ledger)}>
                      {t(shown ? "Hide who makes it up" : "Who makes it up")}
                      <ChevronDown className={cn("size-3.5", shown && "rotate-180")} aria-hidden />
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div id={`${panels}-help`}>
          {help && helpFacts ? (
            <SectionCard title={nameOf(t, help)} tint={TINT[help]}
              action={<Button variant="ghost" onClick={() => setHelp(null)}>{t("Close")}</Button>}>
              <dl className="grid gap-x-6 gap-y-3 text-sm @[48rem]:grid-cols-2">
                {([
                  [t("What it is"), helpFacts.what],
                  [t("Where to see it"), helpFacts.where],
                  [t("How entries get here"), helpFacts.changes],
                  [t("Correcting a mistake"), helpFacts.fix],
                  [t("Drill down"), helpFacts.drill],
                ] as const).map(([k, v]) => (
                  <div key={k}>
                    <dt className="font-medium text-zinc-900">{k}</dt>
                    <dd className="mt-0.5 text-zinc-600">{v}</dd>
                  </div>
                ))}
              </dl>
              {helpFacts.link ? (
                <Link className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline"
                  to={helpFacts.link[0]}>{helpFacts.link[1]}</Link>
              ) : null}
            </SectionCard>
          ) : null}
        </div>

        <div id={`${panels}-detail`}>
          {open && day ? <Detail key={open} ledger={open} day={day} onClose={() => setOpen(null)} /> : null}
        </div>

        {day ? (
          <SectionCard title={`${t("Journal by transaction code")} · ${range}`} tint="bg-brand-50">
            {journal.error ? <LoadFailedBanner error={journal.error} onRetry={journal.retry} />
              : !journal.data ? <div className="h-40 animate-pulse rounded-lg bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
              : (
                <div className={cn("overflow-x-auto", !journal.current && "opacity-60")} aria-busy={!journal.current}>
                  <DataTable<JournalRow> selectable plain
                    id="ledgers.journal" exportName={`journal-${start}-to-${day}`}
                    rows={journal.data.rows} rowKey={(r) => r.transaction_code}
                    empty={t("No postings in these dates.")}
                    columns={[
                      { key: "transaction_code", label: t("Code") },
                      { key: "description", label: t("Description"), className: wide },
                      { key: "debit", label: t("Debit"), align: "right", render: (r) => <Money n={r.debit} /> },
                      { key: "credit", label: t("Credit"), align: "right", render: (r) => <Money n={r.credit} /> },
                      { key: "entries", label: t("Entries"), align: "right", className: wide },
                    ]}
                  />
                </div>
              )}
          </SectionCard>
        ) : null}

        <p className="text-sm text-zinc-500">
          {t("What each company owes, and how late, is in Receivables.")}{" "}
          <Link to="/receivables" className="font-medium text-brand-700 hover:underline">{t("Open Receivables")}</Link>
        </p>
      </div>
    </>
  )
}

/** The four are control ledgers, so debits beat credits by what guests owe; the
 *  real test is that Guest + Deposit agree with every folio. */
function Verdict({ books }: { books: Balances }) {
  const { t } = useT()
  const recon = books.reconciliation
  if (books.in_balance === null) {
    return (
      <p className="flex items-start gap-2 rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-700">
        <Info className="mt-0.5 size-4 shrink-0 text-zinc-500" aria-hidden />
        {t("Balances as of {v0}. The check against folios runs for the current business date only.", { v0: shortDay(books.business_date) })}
      </p>
    )
  }
  if (books.in_balance) {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
        <CheckCircle2 className="size-4 shrink-0" aria-hidden />
        {t("Folios and ledgers agree.")}
      </p>
    )
  }
  return (
    <div className="flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {t("{v0} folio(s) do not match the ledger · {v1} apart", { v0: String(recon?.folios_out ?? 0), v1: fmtMoney(recon?.difference ?? 0) })}
        </p>
        <p className="mt-0.5">{t("Open a folio to find the posting that reached one side and not the other.")}</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {(recon?.folios ?? []).map((f) => (
            <li key={f.folio}>
              <Link className="inline-block rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-brand-700 hover:bg-zinc-50"
                to={`/billing/${encodeURIComponent(f.folio)}`}>
                {f.folio} · <Money n={f.difference} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** Every folio with a balance in one ledger, biggest first. */
function Detail({ ledger, day, onClose }: { ledger: string; day: string; onClose: () => void }) {
  const { t } = useT()
  const { data, current, error, retry } = useBooks<{ rows: DetailRow[]; truncated?: boolean }>("kamra.ledger.ledger_detail",
    { ledger, business_date: day })
  return (
    <SectionCard title={`${nameOf(t, ledger)}${t(": who makes up the balance")} · ${shortDay(day)}`} tint={TINT[ledger]}
      action={<Button variant="ghost" onClick={onClose}>{t("Close")}</Button>}>
      {error ? <LoadFailedBanner error={error} onRetry={retry} />
        : !data ? <div className="h-40 animate-pulse rounded-lg bg-zinc-100" aria-busy="true" aria-label={t("Loading…")} />
        : (
          <div className={cn("overflow-x-auto", !current && "opacity-60")} aria-busy={!current}>
            {data.truncated ? (
              <p className="mb-2 text-xs text-amber-800">
                {t("Showing the {n} biggest balances. The ledger total above includes every folio.", { n: data.rows.length })}
              </p>
            ) : null}
            <DataTable<DetailRow> selectable plain
              id={`ledgers.detail.${ledger}`} exportName={`${ledger.toLowerCase()}-ledger-${day}`}
              rows={data.rows} rowKey={(r) => r.folio} empty={t("Nothing on this ledger.")}
              columns={[
                { key: "folio", label: t("Folio"), value: (r) => r.invoice_number || r.folio,
                  render: (r) => <Link className="font-medium text-brand-700 hover:underline @[48rem]:whitespace-nowrap" to={`/billing/${encodeURIComponent(r.folio)}`}>{r.invoice_number || r.folio}</Link> },
                { key: "guest_name", label: t("Guest"), render: (r) => (<>{r.guest_name || "-"}
                  {r.company ? <span className="block text-xs text-zinc-500">{r.company}</span> : null}</>) },
                { key: "company", label: t("Company"), hidden: true },
                { key: "reservation", label: t("Booking"), className: wide, render: (r) => <span className="whitespace-nowrap">{r.reservation || "-"}</span> },
                { key: "status", label: t("Status"), className: wide, value: (r) => r.stay_status || r.folio_status || "",
                  render: (r) => t(r.stay_status || r.folio_status || "-") },
                { key: "last_date", label: t("Last entry"), className: wide, render: (r) => <span className="whitespace-nowrap">{shortDay(r.last_date)}</span> },
                { key: "debit", label: t("Debit"), align: "right", className: wide, render: (r) => <Money n={r.debit} /> },
                { key: "credit", label: t("Credit"), align: "right", className: wide, render: (r) => <Money n={r.credit} /> },
                { key: "balance", label: t("Balance"), align: "right", render: (r) => <span className="font-medium text-zinc-900"><Money n={r.balance} /></span> },
              ]}
            />
          </div>
        )}
    </SectionCard>
  )
}
