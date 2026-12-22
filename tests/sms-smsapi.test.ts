import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/superadmin-auth", () => ({ lookupOperator: vi.fn() }))
vi.mock("@/lib/supabase-server", () => ({ getSupabaseClient: vi.fn() }))
vi.mock("@/lib/supabase-admin", () => ({
  createAdminClient: vi.fn(() => {
    throw new Error("NO_SERVICE_ROLE_EXPECTED")
  }),
}))

import { lookupOperator } from "@/lib/superadmin-auth"
import { getSupabaseClient } from "@/lib/supabase-server"
import { POST as aliasPOST } from "@/app/api/sms/alias/route"
import { GET as smsapiGET } from "@/app/api/sms/smsapi/route"
import { GET as smsapiSendersGET } from "@/app/api/sms/smsapi/senders/route"
import { selectAliases } from "@/lib/sms-aliases"
import { aliasesOf, currentAlias, isValidSenderName, type SmsAlias } from "@/lib/sms"

const BIZ = "00000000-0000-4000-8000-000000000001"
const req = (body: unknown) =>
  new Request("http://localhost/api/sms/alias", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })

const fetchMock = vi.fn()
const sentBody = (i = 0) => JSON.parse(String((fetchMock.mock.calls[i][1] as RequestInit).body))

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proj.supabase.co")
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon")
  vi.stubGlobal("fetch", fetchMock)
  fetchMock.mockReset()
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ alias: { state: "PENDING" } }), { status: 200 }))
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.mocked(lookupOperator).mockResolvedValue({ status: "operator", admin: { userId: "u1", email: null } })
  vi.mocked(getSupabaseClient).mockResolvedValue({
    auth: { getSession: async () => ({ data: { session: { access_token: "operator-jwt" } } }) },
  } as never)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("POST /api/sms/alias — Register at SMSAPI", () => {
  it("forwards only action, provider, business_id and sender to operator-sms-alias with the operator's JWT", async () => {
    const res = await aliasPOST(req({ action: "create", provider: "smsapi", business_id: BIZ, sender: "BirraOra", registration: { pec: "x@pec.it" } }))
    expect(res.status).toBe(200)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("https://proj.supabase.co/functions/v1/operator-sms-alias")
    expect(new Headers((init as RequestInit).headers).get("authorization")).toBe("Bearer operator-jwt")
    expect(sentBody()).toEqual({ action: "create", provider: "smsapi", business_id: BIZ, sender: "BirraOra" })
  })

  it("refuses a missing or too long sender, or an unknown provider, before calling the function", async () => {
    for (const body of [
      { action: "create", provider: "smsapi", business_id: BIZ },
      { action: "create", provider: "smsapi", business_id: BIZ, sender: "TwelveChars1" },
      { action: "create", provider: "twilio", business_id: BIZ, sender: "BirraOra" },
    ]) {
      expect((await aliasPOST(req(body))).status).toBe(400)
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("passes the function's refusal through (smsapi_error)", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "smsapi_error", code: "smsapi_401", message: null }), { status: 502 }))
    const res = await aliasPOST(req({ action: "create", provider: "smsapi", business_id: BIZ, sender: "BirraOra" }))
    expect(res.status).toBe(502)
    expect((await res.json()).code).toBe("smsapi_401")
  })

  it("keeps the OpenAPI create unchanged (registration, no provider)", async () => {
    await aliasPOST(req({ action: "create", business_id: BIZ, registration: { sender: "Hosuto" } }))
    expect(sentBody()).toMatchObject({ action: "create", business_id: BIZ, registration: { sender: "Hosuto" } })
    expect(sentBody().provider).toBeUndefined()
  })
})

describe("POST /api/sms/alias — Dissociate from OpenAPI", () => {
  it("forwards unlink with the alias id; refuses it without one", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ unlinked: true }), { status: 200 }))
    const res = await aliasPOST(req({ action: "unlink", business_id: BIZ, alias_id: BIZ }))
    expect(await res.json()).toEqual({ unlinked: true })
    expect(sentBody()).toMatchObject({ action: "unlink", business_id: BIZ, alias_id: BIZ })
    expect((await aliasPOST(req({ action: "unlink", business_id: BIZ }))).status).toBe(400)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("POST /api/sms/alias — associate an existing SMSAPI name", () => {
  it("forwards smsapi_link with only business_id and sender; refuses it without a sender", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ alias: { state: "APPROVED" } }), { status: 200 }))
    const res = await aliasPOST(req({ action: "smsapi_link", business_id: BIZ, sender: "BirraOra", alias_id: "ignored" }))
    expect(res.status).toBe(200)
    expect(sentBody()).toEqual({ action: "smsapi_link", business_id: BIZ, sender: "BirraOra" })
    expect((await aliasPOST(req({ action: "smsapi_link", business_id: BIZ }))).status).toBe(400)
    expect((await aliasPOST(req({ action: "smsapi_link", business_id: BIZ, sender: "TwelveChars1" }))).status).toBe(400)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("GET /api/sms/smsapi", () => {
  it("asks operator-sms-alias for smsapi_status and returns its answer", async () => {
    const status = { configured: true, test_mode: false, active_provider: "smsapi", fallback: "openapi_sms", points: 42.5, error: null }
    fetchMock.mockResolvedValue(new Response(JSON.stringify(status), { status: 200 }))
    const res = await smsapiGET()
    expect(await res.json()).toEqual(status)
    expect(sentBody()).toEqual({ action: "smsapi_status" })
  })
})

describe("GET /api/sms/smsapi/senders", () => {
  it("asks operator-sms-alias for smsapi_list and passes the list through", async () => {
    const senders = [{ sender: "BirraOra", status: "ACTIVE", state: "APPROVED", isDefault: true, createdAt: null, link: null }]
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ senders }), { status: 200 }))
    const res = await smsapiSendersGET()
    expect(await res.json()).toEqual({ senders })
    expect(sentBody()).toEqual({ action: "smsapi_list" })
  })
})

describe("SMSAPI helpers", () => {
  const row = (provider: SmsAlias["provider"], state: SmsAlias["state"], updated_at: string) =>
    ({ provider, state, updated_at }) as Pick<SmsAlias, "provider" | "state" | "updated_at">

  it("splits rows by provider; rows without one are OpenAPI", () => {
    const rows = [row(undefined, "APPROVED", "2026-12-01"), row("openapi_sms", "DELETED", "2026-12-02"), row("smsapi", "PENDING", "2026-12-03")]
    expect(aliasesOf(rows, "openapi_sms")).toHaveLength(2)
    expect(currentAlias(aliasesOf(rows, "openapi_sms"))?.state).toBe("APPROVED")
    expect(currentAlias(aliasesOf(rows, "smsapi"))?.state).toBe("PENDING")
  })

  it("accepts sender names both providers take", () => {
    expect(isValidSenderName("BirraOra")).toBe(true)
    expect(isValidSenderName("Pizza Roma")).toBe(true)
    expect(isValidSenderName("12345")).toBe(false)
    expect(isValidSenderName("Ho.suto")).toBe(false)
    expect(isValidSenderName("TwelveChars1")).toBe(false)
  })

  it("selectAliases reads without provider on a database that lacks the column (42703)", async () => {
    const selects: string[] = []
    const client = {
      from: () => ({
        select: (cols: string) => {
          selects.push(cols)
          const q = {
            eq: () => q,
            order: async () =>
              cols.includes("provider")
                ? { data: null, error: { code: "42703", message: "column sms_sender_aliases.provider does not exist" } }
                : { data: [{ id: "a1", state: "APPROVED" }], error: null },
          }
          return q
        },
      }),
    }
    const r = await selectAliases(client as never, BIZ)
    expect(r.error).toBeNull()
    expect(r.data).toEqual([{ id: "a1", state: "APPROVED" }])
    expect(selects).toHaveLength(2)
    expect(selects[1]).not.toContain("provider")
  })
})
