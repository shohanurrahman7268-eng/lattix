"use client";

import { useId, useState } from "react";
import { formatPrice } from "@/lib/format";

export interface ChartPoint {
  t: number;
  p: number;
}

export function PriceChart({ points }: { points: ChartPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const labelId = useId();
  if (points.length < 2) return null;
  const width = 720;
  const height = 320;
  const pad = { top: 16, right: 16, bottom: 28, left: 16 };
  const prices = points.map((point) => point.p);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const coords = points.map((point, index) => {
    const x = pad.left + (index / (points.length - 1)) * innerW;
    const y = pad.top + (1 - (point.p - min) / span) * innerH;
    return { x, y };
  });
  const line = coords.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const last = coords[coords.length - 1]!;
  const first = coords[0]!;
  const area = `${first.x.toFixed(1)},${(pad.top + innerH).toFixed(1)} ${line} ${last.x.toFixed(1)},${(pad.top + innerH).toFixed(1)}`;
  const up = points[points.length - 1]!.p >= points[0]!.p;
  const active = hover == null ? points.length - 1 : hover;
  const activePoint = points[active]!;
  const activeCoord = coords[active]!;

  function pick(clientX: number, bounds: DOMRect) {
    const ratio = Math.min(1, Math.max(0, (clientX - bounds.left) / bounds.width));
    setHover(Math.round(ratio * (points.length - 1)));
  }

  return (
    <div className="w-full">
      <p id={labelId} className="mb-3 text-base text-muted">
        {new Date(activePoint.t).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
        <span className="ml-3 font-medium text-text">${formatPrice(activePoint.p)}</span>
      </p>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-64 w-full touch-none sm:h-80"
        role="img"
        aria-labelledby={labelId}
        onPointerMove={(event) => pick(event.clientX, event.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setHover(null)}
      >
        <polygon points={area} fill={up ? "rgba(0,200,150,0.16)" : "rgba(255,77,106,0.14)"} />
        <polyline points={line} fill="none" stroke={up ? "#00c896" : "#ff4d6a"} strokeWidth="2.6" />
        <line
          x1={activeCoord.x}
          x2={activeCoord.x}
          y1={pad.top}
          y2={pad.top + innerH}
          stroke="#93a3b8"
          strokeDasharray="3 4"
        />
        <circle cx={activeCoord.x} cy={activeCoord.y} r="4.5" fill={up ? "#00c896" : "#ff4d6a"} />
        <text x={pad.left} y={height - 6} fill="#a7b4c7" fontSize="18">
          ${formatPrice(min)}
        </text>
        <text x={width - pad.right} y={22} fill="#a7b4c7" fontSize="18" textAnchor="end">
          ${formatPrice(max)}
        </text>
      </svg>
    </div>
  );
}
