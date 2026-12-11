"use client";

import { useState } from "react";
import { formatSignedMoney, formatWhen, pnlClass } from "@/lib/format";
import { heatmapWeeks, type NamedPnl } from "@/lib/trades/stats";

export function EquityChart({ points }: { points: { at: string; equity: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) return <p className="text-base text-muted">Close two trades to draw the equity curve.</p>;
  const width = 680;
  const height = 240;
  const pad = 18;
  const values = points.map((point) => point.equity);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const coords = points.map((point, index) => {
    const x = pad + (index / (points.length - 1)) * (width - pad * 2);
    const y = pad + (1 - (point.equity - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const zeroY = pad + (1 - (0 - min) / span) * (height - pad * 2);
  const area = `${pad},${zeroY.toFixed(1)} ${coords.join(" ")} ${(width - pad).toFixed(1)},${zeroY.toFixed(1)}`;
  const positive = (points.at(-1)?.equity ?? 0) >= 0;
  const active = hover ?? points.length - 1;
  const activeCoord = coords[active]!.split(",").map(Number);
  return (
    <div>
      <p className="mb-1 text-base text-muted">
        {formatWhen(points[active]!.at)} · {formatSignedMoney(points[active]!.equity)}
      </p>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-56 w-full"
        role="img"
        aria-label="Equity curve"
        onPointerMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const ratio = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
          setHover(Math.round(ratio * (points.length - 1)));
        }}
        onPointerLeave={() => setHover(null)}
      >
      <line x1={pad} x2={width - pad} y1={zeroY} y2={zeroY} stroke="#2a3a4d" />
      <polygon points={area} fill={positive ? "rgba(61,220,151,0.18)" : "rgba(255,141,141,0.16)"} />
      <polyline points={coords.join(" ")} fill="none" stroke={positive ? "#00c896" : "#ff4d6a"} strokeWidth="2.6" />
      <circle cx={activeCoord[0]} cy={activeCoord[1]} r="4" fill={positive ? "#00c896" : "#ff4d6a"} />
      <text x={pad} y={16} fill="#93a3b8" fontSize="12">
        {formatSignedMoney(max)}
      </text>
      <text x={pad} y={height - 4} fill="#93a3b8" fontSize="12">
        {formatSignedMoney(min)}
      </text>
    </svg>
    </div>
  );
}

export function PnlBars({ rows }: { rows: NamedPnl[] }) {
  if (rows.length === 0) return <p className="text-base text-muted">—</p>;
  const max = Math.max(...rows.map((row) => Math.abs(row.pnl)), 1);
  return (
    <ul className="space-y-3">
      {rows.slice(0, 6).map((row) => (
        <li key={row.name}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-base">
            <span className="truncate">{row.name}</span>
            <span className={pnlClass(row.pnl)}>{formatSignedMoney(row.pnl)}</span>
          </div>
          <div className="h-1.5 rounded-full bg-panel-2">
            <div
              className="h-1.5 rounded-full"
              style={{
                width: `${Math.max(4, (Math.abs(row.pnl) / max) * 100)}%`,
                background: row.pnl >= 0 ? "#00c896" : "#ff4d6a",
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Heatmap({ daily, labels }: { daily: Map<string, number>; labels: string[] }) {
  const weeks = heatmapWeeks(daily, 26);
  const magnitudes = weeks.flat().map((cell) => cell.pnl).filter((value) => Number.isFinite(value) && value !== 0);
  const max = Math.max(...magnitudes.map((value) => Math.abs(value)), 1);
  return (
    <div className="overflow-x-auto">
      <div className="flex gap-1">
        <div className="mr-1 flex flex-col gap-1 text-[13px] text-muted">
          {labels.map((label) => (
            <span key={label} className="flex h-4 items-center leading-none">
              {label}
            </span>
          ))}
        </div>
        {weeks.map((week, index) => (
          <div key={week[0]?.date ?? index} className="flex flex-col gap-1">
            {week.map((cell) => (
              <span
                key={cell.date}
                title={Number.isNaN(cell.pnl) ? "" : `${cell.date}: ${formatSignedMoney(cell.pnl)}`}
                className="block h-4 w-4 rounded-[4px]"
                style={{ background: cellColor(cell.pnl, max) }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function cellColor(pnl: number, max: number): string {
  if (Number.isNaN(pnl)) return "transparent";
  if (pnl === 0) return "#1a222e";
  const amount = 0.28 + Math.min(1, Math.abs(pnl) / max) * 0.72;
  return pnl > 0 ? `rgba(0, 200, 150, ${amount})` : `rgba(255, 77, 106, ${amount})`;
}
