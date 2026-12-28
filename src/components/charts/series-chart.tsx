"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCompact } from "@/lib/money";

export interface Series {
  key: string;
  label: string;
}

export interface SeriesChartProps {
  kind: "bar" | "line";
  /** One row per point; `x` names the label column. Money is in rupees. */
  data: Record<string, string | number>[];
  x: string;
  /** At most two: only two colours pass the contrast and colour-blind checks on this background. */
  series: Series[];
  money: boolean;
  height?: number;
  /** Bars run sideways, so long names stay readable. */
  sideways?: boolean;
  label: string;
}

const COLOURS = ["var(--chart-1)", "var(--chart-2)"];
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const plain = new Intl.NumberFormat("en-IN");
const tick = { fill: "var(--muted-foreground)", fontSize: 12 };

export function SeriesChart({ kind, data, x, series, money, height = 240, sideways, label }: SeriesChartProps) {
  const shown = series.slice(0, COLOURS.length);
  const short = (value: number) => (money ? formatCompact(value) : plain.format(value));
  const full = (value: unknown) => (money ? rupees : plain).format(Number(value));
  const tooltip = (
    <Tooltip
      isAnimationActive={false}
      cursor={kind === "bar" ? { fill: "var(--hover)", opacity: 0.6 } : { stroke: "var(--input)" }}
      content={({ active, payload, label: heading }) =>
        active && payload?.length ? (
          <div className="rounded-lg border bg-elevated px-3 py-2 text-xs shadow-lg">
            <p className="mb-1 font-medium">{String(heading)}</p>
            {payload.map((item) => (
              <p key={String(item.dataKey)} className="flex items-center gap-2 text-muted-foreground">
                <span className="size-2 rounded-full" style={{ background: item.color }} aria-hidden />
                {item.name}
                <span className="tnum ml-auto pl-3 font-medium text-foreground">{full(item.value)}</span>
              </p>
            ))}
          </div>
        ) : null
      }
    />
  );
  const grid = <CartesianGrid stroke="var(--border)" vertical={!!sideways} horizontal={!sideways} />;
  const size = sideways ? Math.max(120, data.length * (shown.length > 1 ? 44 : 34) + 40) : height;
  return (
    <figure aria-label={label}>
      {shown.length > 1 && (
        <figcaption className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {shown.map((item, index) => (
            <span key={item.key} className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: COLOURS[index] }} aria-hidden /> {item.label}
            </span>
          ))}
        </figcaption>
      )}
      <div style={{ height: size }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height: size }}>
          {kind === "line" ? (
            <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              {grid}
              <XAxis dataKey={x} tick={tick} tickLine={false} axisLine={{ stroke: "var(--input)" }} minTickGap={16} interval="equidistantPreserveStart" />
              <YAxis tick={tick} tickLine={false} axisLine={false} width={56} tickFormatter={short} />
              {tooltip}
              {shown.map((item, index) => (
                <Line key={item.key} type="linear" dataKey={item.key} name={item.label} stroke={COLOURS[index]} strokeWidth={2} dot={data.length === 1 ? { r: 4 } : false} activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={false} />
              ))}
            </LineChart>
          ) : sideways ? (
            <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 0 }} barGap={2} barCategoryGap={10}>
              {grid}
              <XAxis type="number" tick={tick} tickLine={false} axisLine={false} tickFormatter={short} />
              <YAxis type="category" dataKey={x} tick={tick} tickLine={false} axisLine={{ stroke: "var(--input)" }} width={132} tickFormatter={(value: string) => (value.length > 18 ? `${value.slice(0, 17)}…` : value)} />
              {tooltip}
              {shown.map((item, index) => (
                <Bar key={item.key} dataKey={item.key} name={item.label} fill={COLOURS[index]} maxBarSize={18} radius={[0, 4, 4, 0]} isAnimationActive={false} />
              ))}
            </BarChart>
          ) : (
            <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%">
              {grid}
              <XAxis dataKey={x} tick={tick} tickLine={false} axisLine={{ stroke: "var(--input)" }} minTickGap={8} interval="equidistantPreserveStart" />
              <YAxis tick={tick} tickLine={false} axisLine={false} width={56} tickFormatter={short} allowDecimals={money} />
              {tooltip}
              {shown.map((item, index) => (
                <Bar key={item.key} dataKey={item.key} name={item.label} fill={COLOURS[index]} maxBarSize={28} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
