import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { miles, money } from "../lib/api";

// Past values (solid) and the projection (dashed) from the same model, joined at "now". Every point is at today's
// market level (the estimate's factor), so the caption says the left end isn't the car's price back then.
export default function ValueChart({ curve, currentYear }) {
  const data = curve.map((p) => ({
    ...p,
    past: p.calendar_year <= currentYear ? p.value : null,
    future: p.calendar_year >= currentYear ? p.value : null,
  }));
  const now = data.find((d) => d.calendar_year === currentYear);
  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height={300}>
        <AreaChart data={data} margin={{ top: 16, right: 20, left: 4, bottom: 0 }}>
          <defs>
            <linearGradient id="fillPast" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--rule)" vertical={false} />
          <XAxis dataKey="calendar_year" tick={{ fontSize: 12, fill: "var(--muted)" }} axisLine={{ stroke: "var(--rule)" }} tickLine={false} />
          <YAxis tickFormatter={(v) => `$${Math.round(v / 1000)}k`} tick={{ fontSize: 12, fill: "var(--muted)" }} width={48} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={{ background: "var(--card)", border: "1px solid var(--rule)", borderRadius: 0, fontFamily: "inherit" }}
            formatter={(v) => [money(v), "In today's market"]}
            labelFormatter={(y) => {
              const p = data.find((d) => d.calendar_year === y);
              return `${y} · ${miles(p?.odometer)}`;
            }}
          />
          <ReferenceLine x={currentYear} stroke="var(--accent)" strokeDasharray="3 3" label={{ value: "NOW", fontSize: 10, fill: "var(--accent)", position: "top", letterSpacing: 2 }} />
          <Area type="monotone" dataKey="past" stroke="var(--accent)" strokeWidth={2.5} fill="url(#fillPast)" dot={false} connectNulls={false} isAnimationActive />
          <Area type="monotone" dataKey="future" stroke="var(--accent)" strokeWidth={2.5} strokeDasharray="6 5" fill="none" dot={{ r: 3, fill: "var(--accent)" }} connectNulls={false} />
          {now && <ReferenceDot x={now.calendar_year} y={now.value} r={6} fill="var(--accent)" stroke="var(--card)" strokeWidth={2} />}
        </AreaChart>
      </ResponsiveContainer>
      <p className="muted small chart-note">
        Each point is what this car would ask in today's market at that age and mileage: solid for the miles it had, dashed for your miles a year from
        here. So the left end isn't what it cost in {data[0]?.calendar_year}; used-car prices have moved a lot since.
      </p>
    </div>
  );
}
