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
  status: "NS" | "LIVE" | "HT" | "FT" | "PST";
  minute: number;
  kickoff: string | null;
  competition_code: string | null;
  matchday: number | null;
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
  match_id: string | null;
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

export type Community = {
  id: number; slug: string; name: string; description: string; kind: "league" | "club" | "topic";
  color: string; member_count: number; post_count: number; joined: boolean;
};
export type EmbeddedMatch = { id: string; league: string; home: string; away: string; home_score: number; away_score: number; status: string; minute: number };
export type PostKind = "text" | "link" | "tactic" | "match";
export type Post = {
  id: number; community: string; community_name: string; community_color: string; author: string; kind: PostKind;
  title: string; body: string; link_url: string | null; tactic_id: number | null; match_id: string | null; lang: string;
  score: number; comment_count: number; deleted: boolean; created_at: string; edited_at: string | null; my_vote: -1 | 0 | 1;
  tactic: Tactic | null; match: EmbeddedMatch | null;
};
export type PostComment = {
  id: number; post_id: number; parent_id: number | null; author: string; text: string; lang: string; score: number;
  deleted: boolean; created_at: string; edited_at: string | null; my_vote: -1 | 0 | 1;
};
export type PostSort = "hot" | "new" | "top";
export type TopWindow = "day" | "week" | "month" | "year" | "all";

export type Predictions = { home: number; draw: number; away: number; total: number; mine: "H" | "D" | "A" | null; open: boolean };
export type Competition = { code: string; name: string; matches: number };