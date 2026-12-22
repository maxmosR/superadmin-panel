"use client"

import { Fragment, useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Link2, Loader2, RefreshCw } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useI18n } from "@/lib/i18n/client"
import { isLiveAlias, isValidSenderName, type SmsAlias } from "@/lib/sms"
import { ConsoleShell, PageHead } from "../console-shell"
import { useConfirm } from "../confirm-dialog"
import { aliasErrorText, AliasStateBadge, formatDateTime } from "./sms-shared"
import { SmsapiAccountLine, SmsapiBadge, useSmsapiStatus } from "./sms-smsapi-card"

/** One name on BirraOra's SMSAPI account (operator-sms-alias `smsapi_list`). */
interface SenderName {
  sender: string
  status: string | null
  state: SmsAlias["state"]
  isDefault: boolean
  createdAt: string | null
  link: {
    alias_id: string
    business_id: string
    business_name: string | null
  } | null
}

/**
 * An operator-sms-alias without smsapi_list (older backend) refuses the body
 * as invalid_payload (no business_id); 404 = the function isn't deployed.
 */
const outdated = (res: Response, j: { error?: string }) => j.error === "invalid_payload" || j.error === "invalid_action" || res.status === 404

/**
 * The live list of sender names on BirraOra's SMSAPI account. A name no
 * restaurant uses can be associated with one (smsapi_link: nothing changes
 * at SMSAPI). `restaurants` come from GET /api/sms; `onLinked` reloads them.
 */
function SmsapiNames({ restaurants, onLinked }: { restaurants: Row[]; onLinked: () => Promise<void> }) {
  const { t, fmt, locale } = useI18n()
  const n = t.sms.smsapi.names
  const { confirm, dialog } = useConfirm()
  const [names, setNames] = useState<SenderName[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [linking, setLinking] = useState<string | null>(null)
  const [pick, setPick] = useState("")
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const [linkError, setLinkError] = useState("")

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    const res = await fetch("/api/sms/smsapi/senders", { cache: "no-store" })
    const j = await res.json().catch(() => ({}))
    if (res.ok) setNames((j.senders ?? []) as SenderName[])
    else setError(outdated(res, j) ? n.backendOutdated : aliasErrorText(t, fmt, j))
    setLoading(false)
  }, [n.backendOutdated, t, fmt])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const res = await fetch("/api/sms/smsapi/senders", { cache: "no-store" })
      const j = await res.json().catch(() => ({}))
      if (cancelled) return
      if (res.ok) setNames((j.senders ?? []) as SenderName[])
      else setError(outdated(res, j) ? n.backendOutdated : aliasErrorText(t, fmt, j))
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
    // Read once on open; "Reload from SMSAPI" reads again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Says in plain words what associating does, then records it.
  const associate = async (x: SenderName) => {
    const r = restaurants.find((b) => b.business_id === pick)
    if (!r) return
    const vars = { sender: x.sender, restaurant: r.business_name }
    const ok = await confirm({
      title: fmt(n.confirmTitle, vars),
      description: (
        <div className="space-y-2 text-sm">
          <p>{fmt(x.state === "APPROVED" ? n.confirmActive : n.confirmInactive, vars)}</p>
          <p className="text-muted-foreground">{n.confirmNothing}</p>
        </div>
      ),
      confirmLabel: n.submit,
    })
    if (!ok) return
    setBusy(true)
    setLinkError("")
    setNotice("")
    const res = await fetch("/api/sms/alias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "smsapi_link",
        business_id: r.business_id,
        sender: x.sender,
      }),
    })
    const j = await res.json().catch(() => ({}))
    if (res.ok) {
      setNotice(fmt(n.done, vars))
      setLinking(null)
      setPick("")
      await Promise.all([load(), onLinked()])
    } else setLinkError(aliasErrorText(t, fmt, j))
    setBusy(false)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
          <span>{names && !loading ? `${n.title} · ${n.count(names.length)}` : n.title}</span>
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
            {n.reload}
          </Button>
        </CardTitle>
        <CardDescription>{n.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {notice && (
          <Alert>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}
        {linkError && (
          <Alert variant="destructive">
            <AlertDescription>{linkError}</AlertDescription>
          </Alert>
        )}
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : loading && !names ? (
          <div className="flex items-center justify-center py-6 text-muted-foreground">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden />
            {n.loading}
          </div>
        ) : !names || names.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">{n.empty}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{n.cols.sender}</TableHead>
                  <TableHead>{n.cols.status}</TableHead>
                  <TableHead>{n.cols.created}</TableHead>
                  <TableHead>{n.cols.usedBy}</TableHead>
                  <TableHead className="text-right">{n.actions}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {names.map((x) => (
                  <Fragment key={x.sender}>
                    <TableRow>
                      <TableCell className="font-mono text-sm">
                        {x.sender}
                        {x.isDefault && (
                          <Badge variant="outline" className="ml-2 font-sans text-xs">
                            {n.default}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <SmsapiBadge state={x.state} />
                        {x.status && <div className="mt-0.5 text-xs text-muted-foreground">{x.status}</div>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm">{formatDateTime(x.createdAt, locale)}</TableCell>
                      <TableCell className="text-sm">
                        {x.link ? (
                          <Link className="underline underline-offset-2" href={`/sms/${x.link.business_id}#smsapi`}>
                            {x.link.business_name ?? x.link.business_id}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">{n.notUsed}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {!x.link && (
                          <Button
                            size="sm"
                            variant={linking === x.sender ? "outline" : "default"}
                            disabled={busy}
                            onClick={() => {
                              setLinkError("")
                              setPick("")
                              setLinking(linking === x.sender ? null : x.sender)
                            }}
                          >
                            <Link2 className="h-4 w-4" aria-hidden />
                            {linking === x.sender ? n.cancel : n.associate}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                    {linking === x.sender && !x.link && (
                      <TableRow>
                        <TableCell colSpan={5} className="bg-muted/30">
                          <div className="space-y-2 py-1">
                            <p className="text-sm font-medium">{fmt(n.associateTitle, { sender: x.sender })}</p>
                            {!isValidSenderName(x.sender) ? (
                              <p className="text-sm text-destructive">{n.badName}</p>
                            ) : (
                              <div className="flex flex-wrap items-end gap-2">
                                <div className="min-w-64 space-y-1">
                                  <Label htmlFor={`smsapi-link-${x.sender}`}>{n.pick}</Label>
                                  <Select value={pick} onValueChange={setPick}>
                                    <SelectTrigger id={`smsapi-link-${x.sender}`} className="w-full">
                                      <SelectValue placeholder={n.pickPlaceholder} />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {restaurants.map((b) => {
                                        // One SMSAPI sender per restaurant: remove the current one first.
                                        const taken = isLiveAlias(b.smsapi)
                                        return (
                                          <SelectItem key={b.business_id} value={b.business_id} disabled={taken}>
                                            {taken
                                              ? fmt(n.hasSender, {
                                                  name: b.business_name,
                                                })
                                              : b.business_name}
                                          </SelectItem>
                                        )
                                      })}
                                    </SelectContent>
                                  </Select>
                                </div>
                                <Button disabled={!pick || busy} onClick={() => void associate(x)}>
                                  {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                                  {n.submit}
                                </Button>
                              </div>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
      {dialog}
    </Card>
  )
}

interface Row {
  business_id: string
  business_name: string
  slug: string
  alias: SmsAlias | null
  smsapi?: SmsAlias | null
}

/**
 * /sms/smsapi — every restaurant's SMSAPI.com sender (our records, from
 * GET /api/sms) and BirraOra's SMSAPI account (GET /api/sms/smsapi).
 * Registering, refreshing and removing happen on the restaurant's SMS page.
 */
export function SmsapiSenders({ adminEmail = null }: { adminEmail?: string | null }) {
  const { t, locale } = useI18n()
  const s = t.sms.smsapi
  const tRef = useRef(t)
  useEffect(() => {
    tRef.current = t
  }, [t])
  const account = useSmsapiStatus()
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const loadRows = useCallback(async () => {
    const res = await fetch("/api/sms", { cache: "no-store" })
    const j = await res.json().catch(() => ({}))
    if (res.ok) setRows((j.businesses ?? []) as Row[])
    else setError(j.error || tRef.current.sms.loadFailed)
    setLoading(false)
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const res = await fetch("/api/sms", { cache: "no-store" })
      const j = await res.json().catch(() => ({}))
      if (cancelled) return
      if (res.ok) setRows((j.businesses ?? []) as Row[])
      else setError(j.error || tRef.current.sms.loadFailed)
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // Restaurants with an SMSAPI sender first, then by name.
  const sorted = [...rows].sort((a, b) => Number(!!b.smsapi) - Number(!!a.smsapi) || a.business_name.localeCompare(b.business_name))
  const withSender = rows.filter((r) => isLiveAlias(r.smsapi)).length

  return (
    <ConsoleShell adminEmail={adminEmail}>
      <PageHead
        title={s.pageTitle}
        description={s.pageDescription}
        action={
          <Button asChild variant="outline">
            <Link href="/sms">{t.sms.back}</Link>
          </Button>
        }
      />

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{s.accountTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            <SmsapiAccountLine status={account.status} error={account.error} />
          </CardContent>
        </Card>

        <SmsapiNames restaurants={rows} onLinked={loadRows} />

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{loading ? t.sms.loading : s.count(withSender, rows.length)}</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center justify-center py-10 text-muted-foreground">
                <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden />
                {t.sms.loading}
              </div>
            ) : rows.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">{t.sms.empty}</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{s.cols.restaurant}</TableHead>
                      <TableHead>{s.cols.sender}</TableHead>
                      <TableHead>{s.cols.state}</TableHead>
                      <TableHead>{s.cols.lastChecked}</TableHead>
                      <TableHead>{s.cols.openapi}</TableHead>
                      <TableHead className="text-right">{s.cols.actions}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sorted.map((r) => {
                      const live = isLiveAlias(r.smsapi)
                      return (
                        <TableRow key={r.business_id}>
                          <TableCell>
                            <div className="font-medium">{r.business_name}</div>
                            <div className="text-xs text-muted-foreground">{r.slug}</div>
                          </TableCell>
                          <TableCell className="font-mono text-sm">{r.smsapi ? r.smsapi.sender : <span className="text-muted-foreground">—</span>}</TableCell>
                          <TableCell>
                            <SmsapiBadge state={r.smsapi?.state} />
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{formatDateTime(r.smsapi?.last_synced_at, locale)}</TableCell>
                          <TableCell className="text-sm">
                            <span className="font-mono">{r.alias?.sender ?? "—"}</span> <AliasStateBadge state={r.alias?.state} t={t} />
                          </TableCell>
                          <TableCell className="text-right">
                            <Button asChild size="sm" variant={live ? "outline" : "default"}>
                              <Link href={`/sms/${r.business_id}#smsapi`}>{live ? s.openLink : s.registerLink}</Link>
                            </Button>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </ConsoleShell>
  )
}
