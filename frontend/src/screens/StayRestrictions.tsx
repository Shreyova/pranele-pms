import { ResourceScreen } from "../components/ResourceScreen"
import { restrictionsLook } from "../components/restrictionsLook"
import { rateRestrictionsConfig } from "./configs"

/** Which stays can be booked, per rate plan, room type and dates. */
export default function StayRestrictions() {
  return <ResourceScreen config={rateRestrictionsConfig} look={restrictionsLook} />
}
