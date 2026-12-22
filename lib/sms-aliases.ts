import type { SupabaseClient } from "@supabase/supabase-js"
import { ALIAS_SELECT, ALIAS_SELECT_LEGACY, type SmsAlias } from "@/lib/sms"

/**
 * Reads sms_sender_aliases (newest first), one restaurant's or all. Server
 * only, after requireOperator(). A database without the provider migration
 * (20261222120000) answers 42703 for `provider`: then the old columns are
 * read and every row counts as OpenAPI, so the console works before and
 * after the backend release.
 */
export async function selectAliases(
  supabase: SupabaseClient,
  businessId?: string,
): Promise<{ data: SmsAlias[] | null; error: { code?: string; message?: string } | null }> {
  const run = async (columns: string) => {
    let q = supabase.from("sms_sender_aliases").select(columns)
    if (businessId) q = q.eq("business_id", businessId)
    const { data, error } = await q.order("updated_at", { ascending: false })
    return { data: (data ?? null) as SmsAlias[] | null, error }
  }
  const first = await run(ALIAS_SELECT)
  if (first.error?.code === "42703") return run(ALIAS_SELECT_LEGACY)
  return first
}
