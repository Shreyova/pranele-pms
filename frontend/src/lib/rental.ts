/*  Is the open property a rental? The app shell works it out once
    (lib/menu.ts) and says it here, so any sheet can call a room a unit
    without being handed the property. */

import { useSyncExternalStore } from "react"

let rental = false
const listeners = new Set<() => void>()

export function setRental(on: boolean) {
  if (on === rental) return
  rental = on
  listeners.forEach((l) => l())
}

export const useRental = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    () => rental,
    () => false,
  )
