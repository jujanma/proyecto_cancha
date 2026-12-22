import { getSupabase } from "./supabase";
import type { Match, MatchBundle, Signup, SlotType } from "./types";

export async function createMatch(input: {
  title: string;
  match_date: string | null;
  location: string | null;
  goalkeeper_slots: number;
  player_slots: number;
  bench_enabled: boolean;
  admin_token: string;
}): Promise<{ code: string }> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("create_match", {
    p_title: input.title,
    p_match_date: input.match_date,
    p_location: input.location,
    p_goalkeeper_slots: input.goalkeeper_slots,
    p_player_slots: input.player_slots,
    p_bench_enabled: input.bench_enabled,
    p_admin_token: input.admin_token,
  });
  if (error) throw new Error(error.message);
  // RPC returns a row { code: string }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.code) throw new Error("No se pudo crear el partido.");
  return { code: row.code as string };
}

export async function getMatchBundle(code: string): Promise<MatchBundle | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("get_match_bundle", {
    p_code: code,
  });
  if (error) throw new Error(error.message);
  if (!data) return null;
  const payload = data as { match: Match | null; signups: Signup[] };
  if (!payload.match) return null;
  return { match: payload.match, signups: payload.signups ?? [] };
}

export async function joinMatch(input: {
  code: string;
  slot_type: SlotType;
  display_name: string;
  participant_token: string;
}): Promise<Signup> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("join_match", {
    p_code: input.code,
    p_slot_type: input.slot_type,
    p_display_name: input.display_name,
    p_participant_token: input.participant_token,
  });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  return row as Signup;
}

export async function removeSignup(input: {
  signup_id: string;
  participant_token: string;
  admin_token: string;
}): Promise<void> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("remove_signup", {
    p_signup_id: input.signup_id,
    p_participant_token: input.participant_token,
    p_admin_token: input.admin_token,
  });
  if (error) throw new Error(error.message);
  if (data === false) {
    throw new Error("No tienes permiso para quitar esta inscripción.");
  }
}
