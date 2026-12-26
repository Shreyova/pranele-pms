import { useCallback, useEffect, useState } from "react"

import { call } from "../../lib/api"
import { LANGS, applyEnabledLanguages } from "../../lib/dir"
import { useT } from "../../lib/i18n"
import { serverError } from "../../lib/resource"
import { Languages } from "lucide-react"
import { Badge } from "../../components/ui/badge"
import { Problem } from "../../components/ui/section-card"
import { SettingsCard, SwitchRow } from "./SettingsCard"

/** Site-wide on/off list. The rows are the language registry, so a language
 * added later shows up here without a change to this screen. */
export function LanguagesPage() {
  const { t } = useT()
  const shipped = LANGS
  const [enabled, setEnabled] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    call<{ enabled: string[] }>("kamra.languages.enabled_ui_languages")
      .then((res) => {
        setEnabled(res.enabled)
        applyEnabledLanguages(res.enabled)
      })
      .catch((e) => setError(serverError(e)))
  }, [])
  useEffect(load, [load])

  async function toggle(code: string) {
    if (code === "en" || !enabled || busy) return
    const next = new Set(enabled)
    if (next.has(code)) next.delete(code)
    else next.add(code)
    next.add("en")
    const disabled = shipped
      .map((lang) => lang.code)
      .filter((item) => item !== "en" && !next.has(item))
    setBusy(true)
    setError(null)
    try {
      const res = await call<{ enabled: string[] }>("kamra.languages.set_disabled_ui_languages", {
        disabled: JSON.stringify(disabled),
      })
      setEnabled(res.enabled)
      applyEnabledLanguages(res.enabled)
    } catch (e) {
      setError(serverError(e))
    } finally {
      setBusy(false)
    }
  }

  if (!enabled) {
    if (error) return <Problem text={error} />
    return <p className="py-10 text-center text-sm text-zinc-600">{t("Loading…")}</p>
  }

  return (
    <>
      <Problem text={error} />
      <SettingsCard id="card-languages" icon={Languages} title="Languages offered"
        tip="Sign-in, the staff app and guest pages only offer these. Applies to the whole site. English stays on."
        action={
          <span className="flex items-center gap-1.5 text-xs text-zinc-600">
            {t("Changed by")}
            <Badge>{t("Hotel Admin")}</Badge>
          </span>
        }>
        {shipped.map((lang) => (
          <SwitchRow
            key={lang.code}
            title={lang.nativeLabel}
            hint={lang.code === "en"
              ? t("English is always available.")
              : lang.dir === "rtl" ? t("Switches the interface to right-to-left.") : undefined}
            on={lang.code === "en" || enabled.includes(lang.code)}
            disabled={lang.code === "en" || busy}
            onToggle={() => toggle(lang.code)}
          >
            <span lang={lang.code}>{lang.nativeLabel}</span>
            {lang.code !== "en" ? <span className="font-normal text-zinc-600"> ({lang.englishLabel})</span> : null}
          </SwitchRow>
        ))}
      </SettingsCard>
    </>
  )
}
