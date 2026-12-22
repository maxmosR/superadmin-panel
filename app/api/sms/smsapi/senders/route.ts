import { requireOperator } from "@/lib/require-operator"
import { forwardToSmsAlias } from "@/lib/sms-edge"

export const dynamic = "force-dynamic"

// ---------------------------------------------------------------------------
// GET /api/sms/smsapi/senders — every sender name on BirraOra's SMSAPI.com
// account, read live (operator-sms-alias `smsapi_list` → GET /sms/sendernames):
// { senders: [{ sender, status, state, isDefault, createdAt, link }] }, where
// link is the restaurant whose SMSAPI sender it is (or null). The SMSAPI token
// lives only in Edge secrets. No service-role client here.
// ---------------------------------------------------------------------------
export async function GET() {
  const guard = await requireOperator()
  if (guard.response) return guard.response
  return forwardToSmsAlias({ action: "smsapi_list" })
}
