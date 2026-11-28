export type WinProb = { home: number; draw: number; away: number };

export type MatchEvent = {
  minute: number;
  type: "goal" | "yellow" | "red" | "sub" | "var";
  team: "home" | "away";
  player?: string | null;
  detail?: string | null;
};

export type Match = {
  id: string;
  league: string;
  home: string;
  away: string;
  home_score: number;
  away_score: number;
  status: "NS" | "LIVE" | "HT" | "FT";
  minute: number;
  stats: Partial<Record<"possession" | "xg" | "shots" | "shots_on_target" | "corners", [number, number]>>;
  events: MatchEvent[];
  win_prob: Partial<WinProb>;
  win_prob_history: ({ minute: number } & WinProb)[];
};

export type Comment = {
  id: number;
  match_id: string;
  author: string;
  text: string;
  lang: string;
  is_bot: boolean;
  sentiment: number;
  match_minute: number;
  created_at: string;
};

export type MoodBucket = { start_minute: number; end_minute: number; comments: number; sentiment: number };

export type Debate = {
  id: number;
  league: string;
  title: string;
  author: string;
  side_a: string;
  side_b: string;
  votes_a: number;
  votes_b: number;
  replies: number;
  bot_note: string | null;
  lang: string;
  my_vote: "a" | "b" | null;
};

export type User = { id: number; username: string; email: string; created_at: string };

export type SocketMessage =
  | { type: "match_update"; match: Match }
  | { type: "comment"; comment: Comment };