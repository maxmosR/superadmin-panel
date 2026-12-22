import { NextResponse } from "next/server"
import { requireOperator } from "@/lib/require-operator"
import { forwardToSmsAlias } from "@/lib/sms-edge"

export const dynamic = "force-dynamic"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ACTIONS = new Set(["create", "refresh", "patch", "delete", "remove", "unlink", "smsapi_link"])

// ---------------------------------------------------------------------------
// POST /api/sms/alias — create / refresh / patch / delete / remove a restaurant's SMS
// sender alias. Body: { action, business_id, alias_id?, registration?, patch? }.
// An SMSAPI.com sender: { action: "create", provider: "smsapi", business_id, sender }
// (a name only; SMSAPI's support activates it). refresh / remove work on any
// row; patch / delete answer 409 not_supported for an SMSAPI row.
// smsapi_link { business_id, sender }: a name already on BirraOra's SMSAPI account
// becomes the restaurant's SMSAPI sender (read, never registered again).
// unlink { alias_id }: the restaurant stops using the alias; nothing is sent to
// the provider (the alias stays on BirraOra's account and can be linked again).
//
// The OpenAPI.com call happens in the Edge Function `operator-sms-alias` (the
// OpenAPI token lives only in Edge secrets). This route forwards the
// operator's own session token; the function checks platform_admins again.
// No service-role client here. Logs the action and status only (never the PEC).
// ---------------------------------------------------------------------------
export async function POST(req: Request) {
  const guard = await requireOperator()
  if (guard.response) return guard.response

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (
    !body ||
    typeof body.action !== "string" ||
    !ACTIONS.has(body.action) ||
    typeof body.business_id !== "string" ||
    !UUID_RE.test(body.business_id) ||
    (body.action !== "create" && body.action !== "smsapi_link" && (typeof body.alias_id !== "string" || !UUID_RE.test(body.alias_id))) ||
    (body.action === "smsapi_link" && (typeof body.sender !== "string" || body.sender.length > 11)) ||
    (body.provider !== undefined && body.provider !== "openapi_sms" && body.provider !== "smsapi") ||
    (body.provider === "smsapi" && body.action === "create" && (typeof body.sender !== "string" || body.sender.length > 11))
  ) {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 })
  }

  if (body.action === "smsapi_link") {
    return forwardToSmsAlias({ action: "smsapi_link", business_id: body.business_id, sender: body.sender })
  }

  if (body.provider === "smsapi" && body.action === "create") {
    return forwardToSmsAlias({ action: "create", provider: "smsapi", business_id: body.business_id, sender: body.sender })
  }

  return forwardToSmsAlias({
    action: body.action,
    business_id: body.business_id,
    alias_id: body.alias_id,
    registration: body.registration,
    patch: body.patch,
  })
}
