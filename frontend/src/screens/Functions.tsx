import { functionsLook } from "../components/functionsLook"
import { ResourceScreen } from "../components/ResourceScreen"
import { venueBookingsConfig } from "./configs"

/** Every function, one row each, whatever its date. */
export default function Functions() {
  return <ResourceScreen config={venueBookingsConfig} look={functionsLook} />
}
