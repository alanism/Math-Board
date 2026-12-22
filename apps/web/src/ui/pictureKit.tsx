// The paper, pencils and small shapes every engine picture is drawn with.
import type { ReactNode } from "react";
import type { QuantityOut } from "../engine/protocol";

export const W = 560;
export const PAD = 16;
export const INK = "var(--ll-ink)";
export const SOFT = "var(--ll-pencil)";
export const MARK = "var(--ll-marker)";
export const BLUE = "var(--ll-sky)";
export const GREEN = "var(--ll-grass)";
export const PAPER = "var(--ll-paper)";

/** "33.5 1/3" never reaches a coordinate: engine values are "5", "0.25" or "4096/3". */
export const num = (v: unknown): number => {
  const [a, b] = String(v).split("/");
  return Number(a) / (b ? Number(b) : 1);
};
export const val = (q: unknown) => num((q as QuantityOut | undefined)?.value ?? 0);
export const said = (q: unknown) => (q as QuantityOut | undefined)?.display ?? "";

export function Frame({ h, title, children }: { h: number; title: string; children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${W} ${h}`} role="img" aria-label={title} className="w-full h-auto" style={{ fontFamily: "var(--font-hand)" }}>
      <defs>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke={SOFT} strokeWidth="1.4" />
        </pattern>
      </defs>
      {children}
    </svg>
  );
}

export function Bar({ x, y, w, h = 22, fill = BLUE, label, dashed }: { x: number; y: number; w: number; h?: number; fill?: string; label?: string; dashed?: boolean }) {
  return (
    <g>
      <rect x={x} y={y} width={Math.max(w, 1)} height={h} fill={fill} stroke={INK} strokeWidth={1.4} strokeDasharray={dashed ? "4 3" : undefined} rx={1.5} />
      {label && (
        <text x={x + Math.max(w, 1) + 12} y={y + h / 2 + 5} fontSize="15" fill={INK}>
          {label}
        </text>
      )}
    </g>
  );
}

export function Text({ x, y, children, size = 15, fill = INK, anchor = "start", halo }: { x: number; y: number; children: ReactNode; size?: number; fill?: string; anchor?: "start" | "middle" | "end"; halo?: string }) {
  return (
    <text x={x} y={y} fontSize={size} fill={fill} textAnchor={anchor} {...(halo && { stroke: halo, strokeWidth: 4, paintOrder: "stroke", strokeLinejoin: "round" as const })}>
      {children}
    </text>
  );
}
