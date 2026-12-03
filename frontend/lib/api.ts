import type { AuthProviders, Board, HeadToHead, HistoryLeague, Standings, Comment, Debate, Match, MoodBucket, PhoneStart, PhoneVerify, Tactic, TacticComment, User } from "./types";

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
  tactics: (params: { sort?: "new" | "top"; formation?: string } = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString();
    return request<Tactic[]>(`/api/tactics${q ? `?${q}` : ""}`);
  },
  tactic: (id: number | string) => request<Tactic>(`/api/tactics/${id}`),
  tacticRemixes: (id: number | string) => request<Tactic[]>(`/api/tactics/${id}/remixes`),
  createTactic: (body: { title: string; description: string; lang: string; board: Board; parent_id: number | null }) =>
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