"use client";

import { useRef, useState } from "react";
import { PITCH_L, PITCH_W } from "@/lib/formations";
import type { ArrowKind, Board, BoardArrow } from "@/lib/types";

export type Tool = "move" | ArrowKind | "erase";

const ARROW_STYLE: Record<ArrowKind, { color: string; dash?: string; width: number }> = {
  run: { color: "#c8f03c", dash: "1.6 1.1", width: 0.55 },
  pass: { color: "#eef3ee", width: 0.5 },
  press: { color: "#ff4d4d", dash: "0.4 0.8", width: 0.75 },
};
const TEAM = {
  home: { fill: "#ff7a45", ring: "#ffb08f", text: "#0a0e0b" },
  away: { fill: "#5aa9ff", ring: "#a9d0ff", text: "#0a0e0b" },
};

type Props = {
  board: Board;
  editable?: boolean;
  tool?: Tool;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  onChange?: (board: Board) => void;
  /** Called once before an edit begins, so the editor can push an undo snapshot. */
  onBeforeEdit?: () => void;
  animateArrows?: boolean;
  compact?: boolean;
  className?: string;
  label?: string;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
let arrowSeq = 0;

export function TacticsPitch({
  board, editable = false, tool = "move", selectedId, onSelect, onChange, onBeforeEdit,
  animateArrows = false, compact = false, className = "", label,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [draft, setDraft] = useState<BoardArrow | null>(null);

  const players = board.players.filter((p) => p.team === "home" || board.show_away);

  const toPitch = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: clamp(pt.x, 0, PITCH_W), y: clamp(pt.y, 0, PITCH_L) };
  };

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!editable) return;
    const target = (e.target as Element).closest("[data-player]") as SVGElement | null;
    const pid = target?.dataset.player ?? null;
    const p = toPitch(e);

    if (tool === "move") {
      onSelect?.(pid);
      if (pid) {
        onBeforeEdit?.();
        setDragId(pid);
        svgRef.current!.setPointerCapture(e.pointerId);
      }
      return;
    }
    if (tool === "erase") return; // handled on the arrow itself
    // Arrows start from a player's centre when you press on one.
    const from = pid ? board.players.find((pl) => pl.id === pid)! : p;
    setDraft({ id: `a${Date.now().toString(36)}${arrowSeq++}`, kind: tool, x1: from.x, y1: from.y, x2: p.x, y2: p.y });
    svgRef.current!.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!editable) return;
    if (dragId) {
      const p = toPitch(e);
      onChange?.({ ...board, players: board.players.map((pl) => (pl.id === dragId ? { ...pl, x: p.x, y: p.y } : pl)) });
    } else if (draft) {
      const p = toPitch(e);
      setDraft({ ...draft, x2: p.x, y2: p.y });
    }
  };

  const onPointerUp = () => {
    if (dragId) setDragId(null);
    if (draft) {
      if (Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) > 2.5 && board.arrows.length < 40) {
        onBeforeEdit?.();
        onChange?.({ ...board, arrows: [...board.arrows, draft] });
      }
      setDraft(null);
    }
  };

  const eraseArrow = (id: string) => {
    if (!editable || tool !== "erase") return;
    onBeforeEdit?.();
    onChange?.({ ...board, arrows: board.arrows.filter((a) => a.id !== id) });
  };

  const arrows = draft ? [...board.arrows, draft] : board.arrows;
  const r = compact ? 2.9 : 2.6;

  return (
    <svg
      ref={svgRef}
      viewBox={`-2.5 -2.5 ${PITCH_W + 5} ${PITCH_L + 5}`}
      className={`block h-auto w-full select-none ${editable ? "touch-none" : ""} ${editable && tool !== "move" ? "cursor-crosshair" : ""} ${className}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      role="img"
      aria-label={label ?? `Tactics board, ${board.home_formation}${board.show_away && board.away_formation ? ` vs ${board.away_formation}` : ""}`}
    >
      <defs>
        {(Object.keys(ARROW_STYLE) as ArrowKind[]).map((k) => (
          <marker key={k} id={`head-${k}`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill={ARROW_STYLE[k].color} />
          </marker>
        ))}
      </defs>

      {/* grass with mowing stripes */}
      <rect x={-2.5} y={-2.5} width={PITCH_W + 5} height={PITCH_L + 5} rx={2} fill="#10291a" />
      {Array.from({ length: 10 }, (_, i) => (
        <rect key={i} x={0} y={(PITCH_L / 10) * i} width={PITCH_W} height={PITCH_L / 10} fill={i % 2 ? "#133220" : "#112c1c"} />
      ))}

      {/* markings */}
      <g fill="none" stroke="rgba(238,243,238,0.55)" strokeWidth={0.3}>
        <rect x={0} y={0} width={PITCH_W} height={PITCH_L} />
        <line x1={0} y1={PITCH_L / 2} x2={PITCH_W} y2={PITCH_L / 2} />
        <circle cx={PITCH_W / 2} cy={PITCH_L / 2} r={9.15} />
        {[0, 1].map((end) => {
          const flip = (y: number) => (end ? PITCH_L - y : y);
          const box = (w: number, d: number) => (
            <rect x={(PITCH_W - w) / 2} y={end ? PITCH_L - d : 0} width={w} height={d} />
          );
          return (
            <g key={end}>
              {box(40.32, 16.5)}
              {box(18.32, 5.5)}
              <rect x={(PITCH_W - 7.32) / 2} y={end ? PITCH_L : -1.6} width={7.32} height={1.6} />
              <path d={`M ${PITCH_W / 2 - 7.3} ${flip(16.5)} A 9.15 9.15 0 0 ${end ? 1 : 0} ${PITCH_W / 2 + 7.3} ${flip(16.5)}`} />
            </g>
          );
        })}
      </g>
      <g fill="rgba(238,243,238,0.6)">
        <circle cx={PITCH_W / 2} cy={PITCH_L / 2} r={0.35} />
        <circle cx={PITCH_W / 2} cy={11} r={0.35} />
        <circle cx={PITCH_W / 2} cy={PITCH_L - 11} r={0.35} />
      </g>

      {/* arrows */}
      {arrows.map((a, i) => {
        const s = ARROW_STYLE[a.kind];
        const len = Math.hypot(a.x2 - a.x1, a.y2 - a.y1);
        return (
          <g key={a.id} onPointerDown={() => eraseArrow(a.id)} className={editable && tool === "erase" ? "cursor-pointer" : ""}>
            <line x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} stroke="transparent" strokeWidth={3} />
            <line
              x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2}
              stroke={s.color} strokeWidth={s.width} strokeLinecap="round" markerEnd={`url(#head-${a.kind})`}
              strokeDasharray={animateArrows && !s.dash ? len : s.dash}
              style={animateArrows ? { strokeDashoffset: s.dash ? undefined : len, animation: s.dash ? `march 1s linear infinite` : `drawline .9s ${0.35 + i * 0.12}s ease-out forwards` } : undefined}
              opacity={a === draft ? 0.7 : 1}
            />
          </g>
        );
      })}

      {/* players */}
      {players.map((p) => {
        const c = TEAM[p.team];
        const selected = p.id === selectedId;
        return (
          <g
            key={p.id}
            data-player={p.id}
            style={{
              transform: `translate(${p.x}px, ${p.y}px)`,
              transition: dragId === p.id ? "none" : "transform .55s cubic-bezier(.2,.8,.2,1)",
              cursor: editable && tool === "move" ? (dragId === p.id ? "grabbing" : "grab") : undefined,
            }}
          >
            {selected && <circle r={r + 1.1} fill="none" stroke="#c8f03c" strokeWidth={0.45} />}
            <circle r={r} fill={c.fill} stroke={c.ring} strokeWidth={0.35} />
            <text textAnchor="middle" dominantBaseline="central" fontSize={compact ? 2.7 : 2.3} fontWeight={700} fill={c.text} fontFamily="Space Grotesk, sans-serif" pointerEvents="none">
              {p.num}
            </text>
            {!compact && p.label && (
              <text
                y={r + 2.2} textAnchor="middle" fontSize={1.85} fontWeight={600} fill="#eef3ee" fontFamily="Inter, sans-serif"
                stroke="#0a0e0b" strokeWidth={0.55} paintOrder="stroke" pointerEvents="none"
              >
                {p.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
