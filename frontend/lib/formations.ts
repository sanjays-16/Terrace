import type { Board, BoardPlayer } from "./types";

/** Pitch size in metres. Home attacks upward (their goal is at the bottom, y = 105). */
export const PITCH_W = 68;
export const PITCH_L = 105;

export const FORMATIONS = ["4-3-3", "4-4-2", "4-2-3-1", "3-5-2", "3-4-3", "5-3-2", "4-1-4-1", "4-4-1-1"] as const;

const DEF: Record<number, string[]> = {
  3: ["CB", "CB", "CB"],
  4: ["LB", "CB", "CB", "RB"],
  5: ["LWB", "CB", "CB", "CB", "RWB"],
};
const FWD: Record<number, string[]> = { 1: ["ST"], 2: ["ST", "ST"], 3: ["LW", "ST", "RW"] };

function midLabels(count: number, line: number, midLines: number): string[] {
  const deep = midLines > 1 && line === 0;
  const high = midLines > 1 && line === midLines - 1;
  if (count === 1) return [deep ? "DM" : high ? "CAM" : "CM"];
  if (count === 2) return deep ? ["DM", "DM"] : high ? ["SS", "SS"] : ["CM", "CM"];
  if (count === 3) return high ? ["LAM", "CAM", "RAM"] : deep ? ["DM", "DM", "DM"] : ["CM", "CM", "CM"];
  if (count === 4) return ["LM", "CM", "CM", "RM"];
  return ["LWB", "CM", "CM", "CM", "RWB"].slice(0, count);
}

/** Default position labels, used to tell "untouched" labels from names a user typed. */
export const DEFAULT_LABELS = new Set(["GK", "LB", "CB", "RB", "LWB", "RWB", "DM", "CM", "CAM", "LAM", "RAM", "LM", "RM", "SS", "LW", "ST", "RW"]);

export function parseFormation(f: string): number[] {
  const lines = f.split("-").map(Number);
  return lines.every((n) => n >= 1 && n <= 6) && lines.reduce((a, b) => a + b, 0) === 10 ? lines : [4, 3, 3];
}

/** Positions for one team. Home sits in the bottom half; away is mirrored into the top half. */
export function formationPlayers(formation: string, team: "home" | "away"): BoardPlayer[] {
  const lines = parseFormation(formation);
  const yTop = 57, yBottom = 87; // outfield lines spread between these depths (home side)
  const step = lines.length > 1 ? (yBottom - yTop) / (lines.length - 1) : 0;
  const out: BoardPlayer[] = [{ id: `${team[0]}1`, team, x: PITCH_W / 2, y: 100, num: 1, label: "GK" }];
  let n = 2;
  lines.forEach((count, li) => {
    const labels = li === 0 ? DEF[count] ?? Array(count).fill("D") : li === lines.length - 1 ? FWD[count] ?? Array(count).fill("F") : midLabels(count, li - 1, lines.length - 2);
    const y = yBottom - li * step;
    const spread = count === 1 ? 0 : Math.min(54, 14 * (count - 1));
    for (let i = 0; i < count; i++) {
      const x = count === 1 ? PITCH_W / 2 : PITCH_W / 2 - spread / 2 + (spread / (count - 1)) * i;
      out.push({ id: `${team[0]}${n}`, team, x, y, num: n, label: labels[i] ?? "" });
      n++;
    }
  });
  if (team === "away") return out.map((p) => ({ ...p, x: PITCH_W - p.x, y: PITCH_L - p.y }));
  return out;
}

/** Apply a formation to one team, keeping names and numbers people typed. */
export function applyFormation(board: Board, team: "home" | "away", formation: string): Board {
  const fresh = formationPlayers(formation, team);
  const old = new Map(board.players.filter((p) => p.team === team).map((p) => [p.id, p]));
  const updated = fresh.map((p) => {
    const prev = old.get(p.id);
    if (!prev) return p;
    return { ...p, num: prev.num, label: DEFAULT_LABELS.has(prev.label) || !prev.label ? p.label : prev.label };
  });
  return {
    ...board,
    [team === "home" ? "home_formation" : "away_formation"]: formation,
    players: [...board.players.filter((p) => p.team !== team), ...updated],
  };
}

export function emptyBoard(home = "4-3-3", away = "4-4-2"): Board {
  return {
    home_formation: home,
    away_formation: away,
    show_away: false,
    players: [...formationPlayers(home, "home"), ...formationPlayers(away, "away")],
    arrows: [],
  };
}

/** What gets saved: the away team only when it is switched on. */
export function boardForSave(board: Board): Board {
  return board.show_away ? board : { ...board, away_formation: null, players: board.players.filter((p) => p.team === "home") };
}

/** Boards saved without the away team get it back (hidden) when opened in the editor. */
export function boardForEdit(board: Board): Board {
  if (board.players.some((p) => p.team === "away")) return board;
  const away = board.away_formation ?? "4-4-2";
  return { ...board, away_formation: away, players: [...board.players, ...formationPlayers(away, "away")] };
}