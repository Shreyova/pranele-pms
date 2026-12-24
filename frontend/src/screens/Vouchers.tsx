import { ResourceScreen } from "../components/ResourceScreen"
import { vouchersLook } from "../components/vouchersLook"
import { vouchersConfig } from "./configs"

/** Discount codes for guests and agents. */
export default function Vouchers() {
  return <ResourceScreen config={vouchersConfig} look={vouchersLook} />
}
