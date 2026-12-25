import { useEffect, useState } from "react"

import { getCurrentProperty } from "./api"
import { listResource } from "./resource"

/** Per form field, the record it points to and the field that names it. */
export type LinkSpecs = Record<string, { doctype: string; name: string }>

/** What the linked records of this property are called, per field and id: a
 *  list then offers "Deluxe" instead of "Kamra Palace-DLX". Until they are
 *  read, or when they may not be, it shows the ids. */
export function useLinkNames(specs: LinkSpecs) {
  const [names, setNames] = useState<Record<string, Record<string, string>>>({})
  useEffect(() => {
    for (const [field, { doctype, name }] of Object.entries(specs)) {
      listResource(doctype, {
        fields: ["name", name],
        filters: [["property", "=", getCurrentProperty()]],
        limit: 500,
      })
        .then((rows) => setNames((was) => ({
          ...was, [field]: Object.fromEntries(rows.map((r) => [r.name, String(r[name] || r.name)])),
        })))
        .catch(() => {})
    }
  }, [specs])
  return names
}
