import { useT } from "../../lib/i18n"

/** One card that could not load, with the way to ask again; the rest of the
 *  page still shows. */
export default function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useT()
  return (
    <p role="alert" className="py-3 text-sm text-zinc-500">
      {t("Couldn't load.")}{" "}
      <button type="button" onClick={onRetry} className="font-medium text-brand-700 hover:underline">
        {t("Try again")}
      </button>
    </p>
  )
}

/** A whole page that could not load: why, and the way to ask again. */
export function LoadFailedBanner({ error, onRetry }: { error: string; onRetry: () => void }) {
  const { t } = useT()
  return (
    <div role="alert"
      className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">
      <span className="min-w-0 flex-1">{t(error)}</span>
      <button type="button" onClick={onRetry} className="font-semibold hover:underline">{t("Try again")}</button>
    </div>
  )
}
