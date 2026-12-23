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
