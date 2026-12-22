"use client"

import { useEffect, useState } from "react"
import { Loader2, RefreshCw, Send, Trash2 } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useI18n } from "@/lib/i18n/client"
import { currentAlias, isLiveAlias, isValidSenderName, type SmsAlias } from "@/lib/sms"
import { useConfirm } from "../confirm-dialog"
import { aliasErrorText, formatDateTime } from "./sms-shared"

/** What GET /api/sms/smsapi answers (operator-sms-alias `smsapi_status`). */
export interface SmsapiStatus {
  configured: boolean
  test_mode: boolean
  active_provider: string
  fallback: string | null
  points: number | null
  error: { code: string | null; message: string | null } | null
}

/** Reads BirraOra's SMSAPI account once (GET /api/sms/smsapi). */
export function useSmsapiStatus(): { status: SmsapiStatus | null; error: string } {
  const { t, fmt } = useI18n()
  const [status, setStatus] = useState<SmsapiStatus | null>(null)
  const [error, setError] = useState("")
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const res = await fetch("/api/sms/smsapi", { cache: "no-store" })
      const j = await res.json().catch(() => ({}))
      if (cancelled) return
      if (res.ok) setStatus(j as SmsapiStatus)
      else setError(aliasErrorText(t, fmt, j))
    })()
    return () => {
      cancelled = true
    }
    // The account doesn't change with the language; read it once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return { status, error }
}

/** The account as the backend sees it: provider in use, credit, test mode. */
export function SmsapiAccountLine({ status, error }: { status: SmsapiStatus | null; error: string }) {
  const { t, fmt, locale } = useI18n()
  const s = t.sms.smsapi
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {error ? (
        <span className="text-destructive">{error}</span>
      ) : !status ? (
        <span className="inline-flex items-center gap-1">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
          {t.sms.loading}
        </span>
      ) : !status.configured ? (
        <span className="text-destructive">{s.notConfigured}</span>
      ) : (
        <>
          <span>
            {fmt(s.active, { provider: s.providers[status.active_provider] ?? status.active_provider })}
            {status.fallback ? s.fallback : ""}
          </span>
          <span>
            {status.points !== null
              ? fmt(s.account, { points: new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(status.points) })
              : status.error
                ? fmt(s.statusFailed, { detail: status.error.code ? ` (${status.error.code})` : "" })
                : s.accountUnknown}
          </span>
          {status.test_mode && <span className="font-medium text-amber-700">{s.testMode}</span>}
        </>
      )}
    </div>
  )
}

export function SmsapiBadge({ state }: { state: SmsAlias["state"] | null | undefined }) {
  const { t } = useI18n()
  const s = t.sms.smsapi.states
  if (state === "APPROVED") return <Badge variant="secondary">{s.APPROVED}</Badge>
  if (state === "PENDING") {
    return (
      <Badge variant="outline" className="border-amber-600/50 text-amber-700">
        {s.PENDING}
      </Badge>
    )
  }
  if (state === "DELETED") return <Badge variant="outline">{s.DELETED}</Badge>
  return <Badge variant="outline">{s.none}</Badge>
}

/**
 * A restaurant's SMSAPI.com sender: its state, Refresh / Remove, and
 * "Register at SMSAPI" (a name only) when it has none. Every action goes
 * through POST /api/sms/alias → operator-sms-alias; the console holds no
 * SMSAPI token. `aliases` are this restaurant's SMSAPI rows.
 */
export function SmsapiSenderCard({
  businessId,
  aliases,
  suggestedName,
  onChanged,
}: {
  businessId: string
  aliases: SmsAlias[]
  /** Pre-fills the form: the restaurant's OpenAPI sender name, if any. */
  suggestedName: string | null
  onChanged: () => Promise<void> | void
}) {
  const { t, fmt, locale } = useI18n()
  const { confirm, dialog } = useConfirm()
  const s = t.sms.smsapi
  const sender = currentAlias(aliases)
  const live = isLiveAlias(sender) ? sender : null

  const { status, error: statusError } = useSmsapiStatus()
  const [name, setName] = useState(suggestedName ?? "")
  const [busy, setBusy] = useState<"create" | "refresh" | "remove" | null>(null)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  const act = async (action: "create" | "refresh" | "remove", extra: Record<string, unknown>) => {
    setBusy(action)
    setError("")
    setNotice("")
    const res = await fetch("/api/sms/alias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, business_id: businessId, ...extra }),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) setError(aliasErrorText(t, fmt, j))
    else {
      const state = (j.alias as SmsAlias | undefined)?.state
      setNotice(
        action === "create" ? (state === "APPROVED" ? s.createdActive : s.created) : action === "remove" ? s.removed : s.refreshed,
      )
    }
    await onChanged()
    setBusy(null)
  }

  const askRemove = async (target: SmsAlias) => {
    const ok = await confirm({
      title: fmt(s.removeTitle, { sender: target.sender }),
      description: (
        <div className="space-y-2 text-sm">
          {target.state === "APPROVED" && <p className="font-medium text-destructive">{s.removeStops}</p>}
          <p>{s.removeBody}</p>
        </div>
      ),
      confirmLabel: s.remove,
      destructive: true,
    })
    if (ok) void act("remove", { alias_id: target.id })
  }

  const trimmed = name.trim()
  const nameOk = isValidSenderName(trimmed)

  const description = !sender ? s.none : sender.state === "APPROVED" ? s.approved : sender.state === "DELETED" ? s.gone : s.pending

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {s.title} <SmsapiBadge state={sender?.state} />
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <SmsapiAccountLine status={status} error={statusError} />

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {notice && (
          <Alert>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}

        {sender && (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">{s.sender}</dt>
              <dd className="font-mono">{sender.sender}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{s.lastChecked}</dt>
              <dd>{formatDateTime(sender.last_synced_at, locale)}</dd>
            </div>
          </dl>
        )}

        {sender && (
          <div className="flex flex-wrap gap-2">
            {live && (
              <Button variant="outline" onClick={() => void act("refresh", { alias_id: live.id })} disabled={!!busy}>
                {busy === "refresh" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
                {s.refresh}
              </Button>
            )}
            <Button variant="destructive" disabled={!!busy} onClick={() => void askRemove(sender)}>
              {busy === "remove" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
              {s.remove}
            </Button>
          </div>
        )}

        {!live && (
          <form
            className="space-y-2 border-t pt-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (nameOk) void act("create", { provider: "smsapi", sender: trimmed })
            }}
          >
            <h2 className="text-sm font-semibold">{s.registerTitle}</h2>
            <div className="max-w-xs space-y-1">
              <Label htmlFor="smsapi-sender">{t.sms.form.sender}</Label>
              <Input
                id="smsapi-sender"
                value={name}
                maxLength={11}
                required
                aria-invalid={trimmed !== "" && !nameOk}
                aria-describedby="smsapi-sender-hint"
                onChange={(e) => setName(e.target.value)}
              />
              <p id="smsapi-sender-hint" className="text-xs text-muted-foreground">
                {s.registerHint}
              </p>
            </div>
            <Button type="submit" disabled={!!busy || !nameOk || status?.configured === false}>
              {busy === "create" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
              {s.register}
            </Button>
          </form>
        )}
      </CardContent>
      {dialog}
    </Card>
  )
}
