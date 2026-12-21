export type SlotType = "GK" | "PLAYER";

export type Match = {
  id: string;
  code: string;
  title: string;
  match_date: string | null;
  location: string | null;
  goalkeeper_slots: number;
  player_slots: number;
  created_at: string;
};

export type Signup = {
  id: string;
  match_id: string;
  slot_type: SlotType;
  display_name: string;
  participant_token_hash: string;
  created_at: string;
};

export type MatchBundle = {
  match: Match;
  signups: Signup[];
};
