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

export type User = { id: number; username: string; email: string | null; phone: string | null; created_at: string };

export type AuthProviders = { google: boolean; phone: boolean; phone_dev_mode: boolean; email: boolean };
export type PhoneStart = { phone: string; expires_in: number; resend_in: number; dev_code: string | null };
export type PhoneVerify = {
  status: "logged_in" | "needs_username";
  user: User | null;
  signup_token: string | null;
  suggested_username: string | null;
};

export type SocketMessage =
  | { type: "match_update"; match: Match }
  | { type: "comment"; comment: Comment };

export type BoardPlayer = { id: string; team: "home" | "away"; x: number; y: number; num: number; label: string };
export type ArrowKind = "run" | "pass" | "press";
export type BoardArrow = { id: string; kind: ArrowKind; x1: number; y1: number; x2: number; y2: number };
export type Board = {
  home_formation: string;
  away_formation: string | null;
  show_away: boolean;
  players: BoardPlayer[];
  arrows: BoardArrow[];
};

export type Tactic = {
  id: number;
  author: string;
  title: string;
  description: string;
  lang: string;
  formation: string;
  board: Board;
  parent_id: number | null;
  parent_title: string | null;
  likes: number;
  comments: number;
  remixes: number;
  liked: boolean;
  created_at: string;
};

export type TacticComment = { id: number; tactic_id: number; author: string; text: string; lang: string; created_at: string };

export type HistoryLeague = { code: string; name: string; country: string; seasons: string[]; matches: number };
export type StandingsRow = {
  pos: number; team: string; played: number; won: number; drawn: number; lost: number;
  gf: number; ga: number; gd: number; points: number; form: ("W" | "D" | "L")[];
};
export type Standings = { league: string; season: string; points_per_win: number; matches: number; rows: StandingsRow[] };
export type HistoryMatch = { date: string; league: string; season: string; home: string; away: string; home_goals: number; away_goals: number };
export type HeadToHead = {
  team_a: string; team_b: string; played: number; a_wins: number; draws: number; b_wins: number;
  a_goals: number; b_goals: number; first: string | null; recent: HistoryMatch[];
};