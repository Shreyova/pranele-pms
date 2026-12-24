import { useCallback, useEffect, useState } from "react"
import { call, getCurrentProperty } from "./api"
import { serverError } from "./resource"

/** What a method of the books answers for `args` at this property. An answer that
 *  comes too late is dropped; `current` is false while the last one still shows. */
export function useBooks<T>(method: string, args: Record<string, string>) {
  const property = getCurrentProperty()
  const [answer, setAnswer] = useState<{ query: string; data: T } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [asked, setAsked] = useState(0)
  const query = JSON.stringify({ property, ...args })
  // a date being typed is empty until it is whole
  const ready = Object.values(args).every(Boolean)
  useEffect(() => {
    if (!ready) return
    let live = true
    call<T>(method, JSON.parse(query)).then(
      (d) => {
        if (!live) return
        setAnswer({ query, data: d })
        setError(null)
      },
      (e) => {
        if (!live) return
        // the last figures are for other dates
        setAnswer(null)
        setError(serverError(e))
      },
    )
    return () => { live = false }
  }, [method, query, ready, asked])
  const retry = useCallback(() => setAsked((n) => n + 1), [])
  return { data: answer?.data ?? null, current: answer?.query === query, error, retry }
}
