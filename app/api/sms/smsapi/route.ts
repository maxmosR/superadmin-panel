import { requireOperator } from "@/lib/require-operator"
import { forwardToSmsAlias } from "@/lib/sms-edge"

export const dynamic = "force-dynamic"

// ---------------------------------------------------------------------------
// GET /api/sms/smsapi — BirraOra's SMSAPI.com account as the backend sees it:
// { configured, test_mode, active_provider, fallback, points, error }.
// Read through the operator-sms-alias Edge Function (`smsapi_status`, GET
// /profile at SMSAPI) with the operator's own session; the SMSAPI token lives
// only in Edge secrets. No service-role client here.
// ---------------------------------------------------------------------------
export async function GET() {
  const guard = await requireOperator()
  if (guard.response) return guard.response
  return forwardToSmsAlias({ action: "smsapi_status" })
}
