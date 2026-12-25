import { useCallback, useEffect, useState } from "react"
import {
  ClipboardCheck,
  Copy,
  ExternalLink,
  MessageSquare,
  Plug,
  Sparkles,
} from "lucide-react"
import { fmtWhen, prettyAction } from "../lib/activity"
import { call, getCurrentProperty } from "../lib/api"
import Assistant from "./Assistant"
import AgentDecisions from "./AgentDecisions"
import { Button } from "../components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../components/ui/card"
import { serverError } from "../lib/resource"
import { useAuth } from "../lib/auth"
import { t as translate, useUILanguage } from "../lib/i18n"


export default function Agents() {
  useUILanguage()
  const property = getCurrentProperty()
  const [panel, setPanel] = useState<"none" | "connect" | "decisions">("none")
  const { allowed } = useAuth()
  const canSeeDecisions = allowed("Agent Decision", "view_decisions", [
    "Hotel Admin", "Revenue Manager", "Front Desk", "Finance",
  ])

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="size-5 text-brand-600" aria-hidden />
            <h1 className="text-xl font-semibold tracking-tight">{translate("Pranele Agent")}</h1>
          </div>
          <p className="mt-0.5 text-sm text-zinc-500">{translate("Chat here, or connect your AI provider. Either way it acts as you, within your role.")}</p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {panel !== "none" && (
            <button
              onClick={() => setPanel("none")}
              className="flex items-center gap-1.5 rounded-full bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700"
            >
              <MessageSquare className="size-4" aria-hidden />{translate("Back to chat")}</button>
          )}
          {canSeeDecisions && (
            <button
              onClick={() => setPanel((p) => (p === "decisions" ? "none" : "decisions"))}
              title={translate("What Kamra's built-in engines recommend, and how far each may act")}
              className={
                "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm " +
                (panel === "decisions"
                  ? "border-brand-400 bg-brand-50 text-brand-700"
                  : "border-zinc-200 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-700")
              }
            >
              <ClipboardCheck className="size-4" aria-hidden />{translate("Recommendations")}</button>
          )}
          <button
            onClick={() =>
              setPanel((p) => (p === "connect" ? "none" : "connect"))
            }
            title={translate("Connect your AI provider to this hotel over MCP - scoped to your role")}
            className={
              "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm " +
              (panel === "connect"
                ? "border-brand-400 bg-brand-50 text-brand-700"
                : "border-zinc-200 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-700")
            }
          >
            <Plug className="size-4" aria-hidden />{translate("AI Provider")}</button>
        </div>
      </header>

      {panel === "connect" && <ConnectTab property={property} />}
      {panel === "decisions" && <AgentDecisions property={property} />}
      {panel === "none" && <Assistant />}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Connect tab - one click into Claude's prefilled connector dialog + OAuth
// ---------------------------------------------------------------------------

interface ConnectInfo {
  disabled?: boolean
  mcp_url: string
  claude_install_url: string
  claude_code: string
  is_public_https: boolean
  property: string
  property_name: string
  user: string
  tool_count: number
  active_grants: number
  last_mcp: { creation: string; action_type: string } | null
}

export function ConnectTab({ property }: { property: string }) {
  useUILanguage()
  const [info, setInfo] = useState<ConnectInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<"url" | "code" | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      setInfo(
        await call<ConnectInfo>("kamra.mcp_oauth.connect_info", { property }),
      )
    } catch (e) {
      setError(serverError(e))
    }
  }, [property])

  useEffect(() => {
    void load()
  }, [load])

  function markCopied(which: "url" | "code", text: string) {
    navigator.clipboard.writeText(text)
    setCopied(which)
    setTimeout(() => setCopied(null), 1500)
  }

  if (info?.disabled) {
    return (
      <div className="max-w-2xl space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{translate("AI Provider")}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-zinc-600">{translate("AI provider connections are turned off on this site. On your own Kamra, every staff member can connect an AI provider and act within their role.")}</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="max-w-2xl space-y-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{translate("AI Provider")}</CardTitle>
            <p className="mt-0.5 text-xs text-zinc-500">{translate("Your AI provider acts as you at ")}{info?.property_name || translate("this hotel")}{translate(": your role decides what it can see and do. A front-desk connection books and checks in; it cannot touch rates or finance. Every action lands in Activity under your name.")}</p>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {info && !info.is_public_https && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{translate("Remote AI providers need a public HTTPS URL to reach this hotel. For a local site, use a local MCP client or the stdio sidecar.")}</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={!info?.claude_install_url}
              onClick={() => {
                if (!info) return
                window.open(info.claude_install_url, "_blank", "noopener")
              }}
            >
              <ExternalLink className="size-4" aria-hidden />{translate("Open Claude")}</Button>
            {info && info.active_grants > 0 && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  if (
                    !confirm(
                      translate("Disconnect your AI providers? They will have to sign in again."),
                    )
                  )
                    return
                  setBusy(true)
                  try {
                    await call("kamra.mcp_oauth.revoke_my_grants", {
                      property,
                    })
                    await load()
                  } catch (e) {
                    setError(serverError(e))
                  } finally {
                    setBusy(false)
                  }
                }}
              >{translate("Disconnect")}</Button>
            )}
          </div>
          {info?.last_mcp && (
            <p className="text-xs text-zinc-500">{translate("Last MCP action: ")}{prettyAction(info.last_mcp.action_type)} ·{" "}
              {fmtWhen(info.last_mcp.creation)}
            </p>
          )}
          {info && info.active_grants > 0 && !info.last_mcp && (
            <p className="text-xs text-green-700">{translate("An AI provider is authorised for this property. Enable its connector in your AI chat, then ask about the hotel.")}</p>
          )}
          <p className="text-sm text-zinc-600">{translate("Connect ChatGPT, Claude or another MCP-compatible AI provider using this hotel's MCP URL and OAuth. Sign in to Kamra, select the property and allow access. The Claude shortcut opens with the MCP URL filled in.")}</p>
          <p className="text-sm text-zinc-600">{translate("Enable the connector in your AI chat and say things like \"occupancy this week\" or \"book a Deluxe for Friday\".")}</p>
          {info && (
            <>
              <div>
                <div className="mb-1 text-xs font-medium text-zinc-500">{translate("MCP URL · ")}{info.tool_count}{translate(" governed tools")}</div>
                <div className="flex items-stretch gap-2">
                  <code className="flex-1 overflow-x-auto rounded-lg bg-zinc-100 px-3 py-2 font-mono text-xs text-zinc-800">
                    {info.mcp_url}
                  </code>
                  <Button
                    variant="outline"
                    onClick={() => markCopied("url", info.mcp_url)}
                  >
                    <Copy className="size-3.5" aria-hidden />
                    {copied === "url" ? translate("Copied") : translate("Copy")}
                  </Button>
                </div>
              </div>
              <div>
                <div className="mb-1 text-xs font-medium text-zinc-500">
                  Claude Code
                </div>
                <div className="flex items-stretch gap-2">
                  <pre className="flex-1 overflow-x-auto rounded-lg bg-zinc-100 p-3 text-xs leading-relaxed text-zinc-700">
                    {info.claude_code}
                  </pre>
                  <Button
                    variant="outline"
                    onClick={() => markCopied("code", info.claude_code)}
                  >
                    <Copy className="size-3.5" aria-hidden />
                    {copied === "code" ? translate("Copied") : translate("Copy")}
                  </Button>
                </div>
              </div>
            </>
          )}
          {error && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">
              {translate(error)}
            </p>
          )}
        </CardContent>
      </Card>
      <p className="text-xs text-zinc-400">{translate("Need a platform-wide or service key (HeyKoala, unattended jobs)? That is issued by your system admin under Developers. Staff should use AI Provider to connect with OAuth.")}</p>
    </div>
  )
}
