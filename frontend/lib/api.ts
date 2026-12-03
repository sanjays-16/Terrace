import type { AuthProviders, Board, Community, Competition, Predictions, Post, PostComment, PostKind, PostSort, TopWindow, HeadToHead, HistoryLeague, Standings, Comment, Debate, Match, MoodBucket, PhoneStart, PhoneVerify, Tactic, TacticComment, User } from "./types";

// Browser code talks to the public URL; server components can use an internal one (e.g. in Docker).
const PUBLIC_API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const SERVER_API = process.env.API_URL_INTERNAL ?? PUBLIC_API;

const base = () => (typeof window === "undefined" ? SERVER_API : PUBLIC_API);

export const wsUrl = (path: string) => PUBLIC_API.replace(/^http/, "ws") + path;

/** Error with the HTTP status and the API's `detail`, so forms can show the right message. */
export class ApiError extends Error {
  constructor(public status: number, public detail: unknown) {
    super(typeof detail === "string" ? detail : `Request failed (${status})`);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(base() + path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
    credentials: "include", // send the session cookie to the API
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body?.detail ?? res.statusText);
  }
  return (res.status === 204 ? undefined : res.json()) as Promise<T>;
}

/** Server-side helper: return a fallback instead of crashing the page when the API is down. */
export async function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch {
    return fallback;
  }
}

export const api = {
  liveMatches: () => request<Match[]>("/api/matches/live"),
  match: (id: string) => request<Match>(`/api/matches/${encodeURIComponent(id)}`),
  comments: (id: string) => request<Comment[]>(`/api/matches/${encodeURIComponent(id)}/comments`),
  mood: (id: string) => request<MoodBucket[]>(`/api/matches/${encodeURIComponent(id)}/mood`),
  postComment: (id: string, body: { text: string; lang: string }) =>
    request<Comment>(`/api/matches/${encodeURIComponent(id)}/comments`, { method: "POST", body: JSON.stringify(body) }),
  debates: (league?: string) =>
    request<Debate[]>(`/api/debates${league && league !== "All" ? `?league=${encodeURIComponent(league)}` : ""}`),
  vote: (id: number, side: "a" | "b") =>
    request<Debate>(`/api/debates/${id}/vote`, { method: "POST", body: JSON.stringify({ side }) }),
  tactics: (params: { sort?: "new" | "top"; formation?: string; match?: string } = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString();
    return request<Tactic[]>(`/api/tactics${q ? `?${q}` : ""}`);
  },
  tactic: (id: number | string) => request<Tactic>(`/api/tactics/${id}`),
  tacticRemixes: (id: number | string) => request<Tactic[]>(`/api/tactics/${id}/remixes`),
  createTactic: (body: { title: string; description: string; lang: string; board: Board; parent_id: number | null; match_id?: string | null }) =>
    request<Tactic>("/api/tactics", { method: "POST", body: JSON.stringify(body) }),
  deleteTactic: (id: number) => request<void>(`/api/tactics/${id}`, { method: "DELETE" }),
  likeTactic: (id: number) => request<Tactic>(`/api/tactics/${id}/like`, { method: "POST" }),
  tacticComments: (id: number | string) => request<TacticComment[]>(`/api/tactics/${id}/comments`),
  addTacticComment: (id: number, text: string, lang: string) =>
    request<TacticComment>(`/api/tactics/${id}/comments`, { method: "POST", body: JSON.stringify({ text, lang }) }),
  historyLeagues: () => request<HistoryLeague[]>("/api/history/leagues"),
  historyTable: (league: string, season: string) =>
    request<Standings>(`/api/history/table?${new URLSearchParams({ league, season })}`),
  historyH2H: (a: string, b: string, limit = 10) =>
    request<HeadToHead>(`/api/history/h2h?${new URLSearchParams({ a, b, limit: String(limit) })}`),
  historyTeams: (q: string) => request<string[]>(`/api/history/teams?${new URLSearchParams({ q })}`),
  communities: (q?: string) => request<Community[]>(`/api/communities${q ? `?${new URLSearchParams({ q })}` : ""}`),
  community: (slug: string) => request<Community>(`/api/communities/${encodeURIComponent(slug)}`),
  createCommunity: (body: { slug: string; name: string; description: string }) =>
    request<Community>("/api/communities", { method: "POST", body: JSON.stringify(body) }),
  joinCommunity: (slug: string, join: boolean) =>
    request<Community>(`/api/communities/${encodeURIComponent(slug)}/join`, { method: join ? "POST" : "DELETE" }),
  posts: (p: { community?: string; match?: string; feed?: boolean; sort?: PostSort; t?: TopWindow; offset?: number; limit?: number } = {}) => {
    const q = new URLSearchParams();
    Object.entries(p).forEach(([k, v]) => v !== undefined && v !== "" && q.set(k, String(v)));
    return request<Post[]>(`/api/posts?${q}`);
  },
  post: (id: number | string) => request<Post>(`/api/posts/${id}`),
  createPost: (body: {
    community: string; kind: PostKind; title: string; body: string; lang: string;
    link_url?: string | null; tactic_id?: number | null; match_id?: string | null;
  }) => request<Post>("/api/posts", { method: "POST", body: JSON.stringify(body) }),
  editPost: (id: number, body: string) => request<Post>(`/api/posts/${id}`, { method: "PATCH", body: JSON.stringify({ body }) }),
  deletePost: (id: number) => request<void>(`/api/posts/${id}`, { method: "DELETE" }),
  votePost: (id: number, value: -1 | 0 | 1) => request<Post>(`/api/posts/${id}/vote`, { method: "POST", body: JSON.stringify({ value }) }),
  postComments: (id: number | string, sort: "top" | "new" | "old" = "top") => request<PostComment[]>(`/api/posts/${id}/comments?sort=${sort}`),
  addPostComment: (id: number, text: string, lang: string, parent_id: number | null = null) =>
    request<PostComment>(`/api/posts/${id}/comments`, { method: "POST", body: JSON.stringify({ text, lang, parent_id }) }),
  editComment: (id: number, text: string, lang: string) =>
    request<PostComment>(`/api/comments/${id}`, { method: "PATCH", body: JSON.stringify({ text, lang }) }),
  deleteComment: (id: number) => request<void>(`/api/comments/${id}`, { method: "DELETE" }),
  voteComment: (id: number, value: -1 | 0 | 1) =>
    request<PostComment>(`/api/comments/${id}/vote`, { method: "POST", body: JSON.stringify({ value }) }),
  fixtures: (competition?: string) => request<Match[]>(`/api/fixtures${competition ? `?competition=${encodeURIComponent(competition)}` : ""}`),
  activeCompetitions: () => request<Competition[]>("/api/competitions/active"),
  predictions: (id: string) => request<Predictions>(`/api/matches/${encodeURIComponent(id)}/predictions`),
  predict: (id: string, pick: "H" | "D" | "A") =>
    request<Predictions>(`/api/matches/${encodeURIComponent(id)}/predict`, { method: "POST", body: JSON.stringify({ pick }) }),
  me: () => request<User>("/api/auth/me"),
  login: (login: string, password: string) =>
    request<User>("/api/auth/login", { method: "POST", body: JSON.stringify({ login, password }) }),
  register: (username: string, email: string, password: string) =>
    request<User>("/api/auth/register", { method: "POST", body: JSON.stringify({ username, email, password }) }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  providers: () => request<AuthProviders>("/api/auth/providers"),
  phoneStart: (phone: string) => request<PhoneStart>("/api/auth/phone/start", { method: "POST", body: JSON.stringify({ phone }) }),
  phoneVerify: (phone: string, code: string) =>
    request<PhoneVerify>("/api/auth/phone/verify", { method: "POST", body: JSON.stringify({ phone, code }) }),
  phoneComplete: (signup_token: string, username: string) =>
    request<User>("/api/auth/phone/complete", { method: "POST", body: JSON.stringify({ signup_token, username }) }),
  /** Full-page navigation target: the API redirects to Google and back. */
  googleStartUrl: (next: string, locale: string) =>
    `${PUBLIC_API}/api/auth/google/start?${new URLSearchParams({ next, locale }).toString()}`,
  translate: (text: string, target: string, source?: string) =>
    request<{ translated: string; provider: string; cached: boolean }>("/api/translate", {
      method: "POST",
      body: JSON.stringify({ text, target, source }),
    }),
};