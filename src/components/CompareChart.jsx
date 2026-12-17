import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money } from "../lib/api";

export const COLORS = ["var(--accent)", "var(--up)", "#c2410c"];

// Each car's value from now to five years out, on one axis.
export default function CompareChart({ cars, currentYear }) {
  const years = [];
  for (let y = currentYear; y <= currentYear + 5; y++) years.push(y);
  const data = years.map((y) => {
    const row = { year: y };
    cars.forEach((c, i) => {
      const p = c.result.curve.find((q) => q.calendar_year === y);
      if (p) row[`c${i}`] = p.value;
    });
    return row;
  });
  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={data} margin={{ top: 16, right: 20, left: 4, bottom: 0 }}>
          <CartesianGrid stroke="var(--rule)" vertical={false} />
          <XAxis dataKey="year" tick={{ fontSize: 12, fill: "var(--muted)" }} axisLine={{ stroke: "var(--rule)" }} tickLine={false} />
          <YAxis tickFormatter={(v) => `$${Math.round(v / 1000)}k`} tick={{ fontSize: 12, fill: "var(--muted)" }} width={52} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={{ background: "var(--card)", border: "1px solid var(--rule)", borderRadius: 0, fontFamily: "inherit" }}
            formatter={(v, k) => [money(v), cars[Number(String(k).slice(1))]?.name]}
          />
          <Legend formatter={(k) => cars[Number(String(k).slice(1))]?.name} wrapperStyle={{ fontSize: 13 }} />
          {cars.map((c, i) => (
            <Line key={i} type="monotone" dataKey={`c${i}`} stroke={c.color || COLORS[i]} strokeWidth={2.5} dot={{ r: 3, fill: c.color || COLORS[i] }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
