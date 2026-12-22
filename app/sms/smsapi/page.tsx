import { redirect } from "next/navigation"
import { lookupOperator } from "@/lib/superadmin-auth"
import { redirectPathFor } from "@/lib/operator-status"
import { pageTitle } from "@/lib/i18n/page-title"
import { SmsapiSenders } from "@/components/superadmin/sms/sms-smsapi-senders"

export const dynamic = "force-dynamic"

export const generateMetadata = () => pageTitle((t) => t.sms.smsapi.pageTitle)

export default async function SmsapiSendersPage() {
  // The page checks the operator itself; proxy.ts is only a convenience.
  const result = await lookupOperator()
  if (result.status !== "operator") redirect(redirectPathFor(result))
  return <SmsapiSenders adminEmail={result.admin.email} />
}
