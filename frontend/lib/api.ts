import type { Comment, Debate, Match, MoodBucket, User } from "./types";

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
  me: () => request<User>("/api/auth/me"),
  login: (login: string, password: string) =>
    request<User>("/api/auth/login", { method: "POST", body: JSON.stringify({ login, password }) }),
  register: (username: string, email: string, password: string) =>
    request<User>("/api/auth/register", { method: "POST", body: JSON.stringify({ username, email, password }) }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  translate: (text: string, target: string, source?: string) =>
    request<{ translated: string; provider: string; cached: boolean }>("/api/translate", {
      method: "POST",
      body: JSON.stringify({ text, target, source }),
    }),
};