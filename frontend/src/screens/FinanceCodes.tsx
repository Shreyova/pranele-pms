import { reasonCodesLook, transactionCodesLook } from "../components/codesLook"
import { ResourceScreen, type ListLook, type ScreenConfig } from "../components/ResourceScreen"
import { useAuth } from "../lib/auth"
import { reasonCodesConfig, transactionCodesConfig } from "./configs"

const LISTS: Record<"transaction" | "reason", { config: ScreenConfig; look: ListLook }> = {
  transaction: { config: transactionCodesConfig, look: transactionCodesLook },
  reason: { config: reasonCodesConfig, look: reasonCodesLook },
}

/** The posting codes and the reason codes. Finance adds and edits; only an admin deletes. */
export default function FinanceCodes({ list }: { list: keyof typeof LISTS }) {
  const { allowed } = useAuth()
  const { config, look } = LISTS[list]
  const canEdit = allowed(config.doctype, "write", ["Finance", "Hotel Admin", "System Manager"])
  const canDelete = allowed(config.doctype, "delete", ["Hotel Admin", "System Manager"])
  return (
    <ResourceScreen
      key={list}
      config={{ ...config, allowCreate: canEdit, allowDelete: canDelete }}
      look={look}
      readOnly={!canEdit}
    />
  )
}
