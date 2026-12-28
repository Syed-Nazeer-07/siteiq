"use client";

import React, { useState } from "react";

export interface ChartPoint {
  label: string;
  value: number;
  sublabel?: string;
  tone?: "accent" | "success" | "warning" | "danger";
}

export function TrendLineChart({
  title,
  unit = "",
  points,
  minValue = 0,
  maxValue,
  height = 170,
  emptyText = "Collect at least 2 data points to render historical trend.",
}: {
  title: string;
  unit?: string;
  points: ChartPoint[];
  minValue?: number;
  maxValue?: number;
  height?: number;
  emptyText?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <div className="rounded-[4px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="text-xs font-semibold text-[var(--text)]">{title}</div>
        <div className="mt-6 flex h-24 items-center justify-center text-xs text-[var(--text-subtle)]">
          {emptyText}
        </div>
      </div>
    );
  }

  const width = 560;
  const padX = 34;
  const padY = 18;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const vals = points.map((p) => p.value);
  const lo = minValue;
  const hi = maxValue ?? Math.max(lo + 1, ...vals);
  const span = Math.max(1, hi - lo);

  const coords = points.map((pt, i) => {
    const x = padX + (i / Math.max(1, points.length - 1)) * plotW;
    const y = padY + plotH - ((pt.value - lo) / span) * plotH;
    return { x, y, pt };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${(
    padY + plotH
  ).toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${(padY + plotH).toFixed(1)} Z`;

  const active = hoverIdx !== null ? coords[hoverIdx] : coords[coords.length - 1];

  return (
    <div className="min-w-0 overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text)]">{title}</span>
        {active && (
          <span className="font-mono text-xs text-[var(--text-muted)]">
            {active.pt.label}:{" "}
            <strong className="text-[var(--text)]">
              {active.pt.value}
              {unit}
            </strong>
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block w-full"
        role="img"
        aria-label={title}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={`grad-${title.replace(/\W+/g, "")}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((t) => {
          const y = padY + plotH * t;
          const labelVal = Math.round(hi - span * t);
          return (
            <g key={t}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="var(--border)"
                strokeDasharray="3 3"
              />
              <text
                x={padX - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill="var(--text-subtle)"
                fontFamily="var(--font-mono-face)"
              >
                {labelVal}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={`url(#grad-${title.replace(/\W+/g, "")})`} />
        <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2" />

        {active && (
          <line
            x1={active.x}
            y1={padY}
            x2={active.x}
            y2={padY + plotH}
            stroke="var(--border-strong)"
            strokeDasharray="2 2"
          />
        )}

        {coords.map((c, idx) => {
          const isActive = hoverIdx === idx;
          return (
            <g key={idx}>
              <circle
                cx={c.x}
                cy={c.y}
                r={isActive ? 5 : 3}
                fill={isActive ? "var(--accent)" : "var(--surface)"}
                stroke="var(--accent)"
                strokeWidth="2"
              />
              <rect
                x={c.x - plotW / Math.max(2, coords.length * 2)}
                y={0}
                width={plotW / Math.max(1, coords.length)}
                height={height}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
                className="cursor-crosshair"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function LatencyBarChart({
  title,
  points,
  unit = "ms",
  height = 150,
}: {
  title: string;
  points: ChartPoint[];
  unit?: string;
  height?: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="rounded-[4px] border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="text-xs font-semibold text-[var(--text)]">{title}</div>
        <div className="mt-4 flex h-20 items-center justify-center text-xs text-[var(--text-subtle)]">
          No checks recorded yet.
        </div>
      </div>
    );
  }

  const width = 560;
  const padX = 28;
  const padY = 16;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const maxVal = Math.max(10, ...points.map((p) => p.value));
  const barW = Math.max(6, Math.min(28, plotW / points.length - 4));
  const active = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  const toneColor = (tone?: ChartPoint["tone"]) => {
    if (tone === "danger") return "var(--danger)";
    if (tone === "warning") return "var(--warning)";
    if (tone === "success") return "var(--success)";
    return "var(--accent)";
  };

  return (
    <div className="min-w-0 overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text)]">{title}</span>
        {active && (
          <span className="font-mono text-xs text-[var(--text-muted)]">
            {active.label}:{" "}
            <strong className="text-[var(--text)]">
              {active.value}
              {unit}
            </strong>
            {active.sublabel ? ` (${active.sublabel})` : ""}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        aria-label={title}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <line
          x1={padX}
          y1={padY + plotH}
          x2={width - padX}
          y2={padY + plotH}
          stroke="var(--border)"
        />
        {points.map((pt, i) => {
          const x = padX + (i / points.length) * plotW + 2;
          const barH = Math.max(3, (pt.value / maxVal) * plotH);
          const y = padY + plotH - barH;
          return (
            <rect
              key={i}
              x={x}
              y={y}
              width={barW}
              height={barH}
              rx={2}
              fill={toneColor(pt.tone)}
              opacity={hoverIdx === null || hoverIdx === i ? 0.9 : 0.45}
              onMouseEnter={() => setHoverIdx(i)}
              className="cursor-pointer transition-opacity"
            />
          );
        })}
      </svg>
    </div>
  );
}
