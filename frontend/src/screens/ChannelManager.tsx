import { connectionsLook } from "../components/connectionsLook"
import { ResourceScreen } from "../components/ResourceScreen"
import { channelManagerConfig } from "./configs"

/** The property's connections to a channel manager. */
export default function ChannelManager() {
  return <ResourceScreen config={channelManagerConfig} look={connectionsLook} />
}
