/*  The footer of the desk sheets (check-in, check-out): a Cancel slot, the
    last refusal, why the main button is off, and the button itself. Pass it
    in the Sheet's `footer` prop so it stays pinned. Strings are the
    caller's, already translated, plus the footer labels, which go through
    t(). */

import { type ReactNode } from "react"
import { ArrowLeft } from "lucide-react"
import { useT, t as translate } from "../lib/i18n"
import { Button } from "./ui/button"

/** These buttons are pressed many times a shift, often on a tablet:
 *  bigger than the app's default. */
const BIG = "h-11 min-w-24 px-5 text-base"

export function StepFlowFooter(props: {
  /** Left-hand slot, e.g. a Cancel button. */
  start?: ReactNode
  /** Shown above the buttons, in red: the last server refusal. */
  error?: string | null
  onBack?: () => void
  /** Only shown when given: pass it for optional steps. */
  onSkip?: () => void
  onContinue?: () => void
  continueLabel?: string
  continueDisabled?: boolean
  /** A second way on beside Continue, for when Continue has to wait. */
  onSecondary?: () => void
  secondaryLabel?: string
  secondaryDisabled?: boolean
  /** A quiet line above the buttons: what stays open. */
  note?: string
  /** Why Continue is disabled, shown next to it, so a greyed-out button
   *  never leaves the desk guessing. */
  disabledReason?: string
  busy?: boolean
}) {
  const { t } = useT()
  return (
    <div className="flex w-full flex-col gap-2">
      {props.error ? (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {translate(props.error)}
        </p>
      ) : null}
      {props.continueDisabled && props.disabledReason && !props.busy ? (
        <p className="text-end text-xs text-zinc-500" data-testid="disabled-reason">
          {translate(props.disabledReason)}
        </p>
      ) : null}
      {props.note ? <p className="text-end text-xs text-amber-700">{props.note}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        {props.start}
        <div className="ms-auto flex flex-wrap items-center justify-end gap-2">
          {props.onBack && (
            <Button variant="outline" className={BIG} disabled={props.busy} onClick={props.onBack}>
              <ArrowLeft className="size-4" aria-hidden />{t("Back")}
            </Button>
          )}
          {props.onSkip && (
            <Button variant="ghost" className={BIG} disabled={props.busy} onClick={props.onSkip}>
              {t("Skip")}
            </Button>
          )}
          {props.onSecondary && (
            <Button variant="soft" className={BIG} disabled={props.busy || props.secondaryDisabled} onClick={props.onSecondary}>
              {props.secondaryLabel}
            </Button>
          )}
          {props.onContinue && (
            <Button className={BIG} disabled={props.busy || props.continueDisabled} onClick={props.onContinue}>
              {props.continueLabel ?? t("Continue")}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
