// A meeting staff agreed with a family (ADR 0040), booked from a call, a logged conversation or an approved suggestion
// (ADR 0044). One place, so every path books and confirms the same way.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/automations/admin-client";
import { sendTemplate } from "./booking";
import type { MeetingInput } from "./meetings";

/** Books it as the caller (RLS is the tenancy guard; book_meeting refuses a viewer and another account's campus). The
 * same lead at the same moment is one meeting, so a retry books once; only a new one gets the WhatsApp confirmation. */
export async function bookStaffMeeting(
  supabase: SupabaseClient,
  leadId: string,
  meeting: MeetingInput,
): Promise<{ code?: string; message: string } | null> {
  const { data, error } = await supabase.rpc("book_meeting", {
    p_lead_id: leadId,
    p_starts_at: meeting.startsAt,
    p_kind: meeting.kind,
    p_campus_id: meeting.campusId,
    p_url: meeting.url,
  });
  if (error) return error;
  const booked = ((data ?? []) as { created: boolean; account_id: string; contact_id: string; owner_id: string }[])[0];
  if (booked?.created) await sendTemplate(supabaseAdmin(), booked, "visit_confirmed");
  return null;
}
