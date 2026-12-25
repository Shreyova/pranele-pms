import { useCallback, useEffect, useState } from "react"
import { call, getCurrentProperty } from "./api"
import { serverError } from "./resource"

/** What a `kamra.books` method answers for `args` at this property; an answer that comes too late is dropped. */
export function useBooks<T>(method: string, args: Record<string, string>) {
  const property = getCurrentProperty()
  const [data, setData] = useState<T | null>(null)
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
        setData(d)
        setError(null)
      },
      (e) => {
        if (!live) return
        // the last figures are for other dates
        setData(null)
        setError(serverError(e))
      },
    )
    return () => { live = false }
  }, [method, query, ready, asked])
  const retry = useCallback(() => setAsked((n) => n + 1), [])
  return { data, error, retry }
}
