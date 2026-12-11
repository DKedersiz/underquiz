import { CHART_HEIGHT, CHART_WIDTH, chartPoints } from "@/lib/results/chart";
import type { ProgressPoint } from "@/lib/results/service";

// Room around the plot for the level numbers (left) and the dates (bottom).
const LEFT = 28;
const RIGHT = 16;
const TOP = 16;
const BOTTOM = 36;
const LEVELS = [0, 1, 2, 3, 4];

function shortDate(date: Date) {
  return date.toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" });
}

// Needs at least two points; the page shows a message instead of a chart for a single result.
export function LevelChart({ title, points }: { title: string; points: ProgressPoint[] }) {
  const dots = chartPoints(points);
  const first = dots[0];
  const last = dots[dots.length - 1];
  const summary = dots.map((d) => `${shortDate(d.completedAt)} seviye ${d.level}`).join(", ");

  return (
    <svg
      viewBox={`0 0 ${LEFT + CHART_WIDTH + RIGHT} ${TOP + CHART_HEIGHT + BOTTOM}`}
      className="mt-6 w-full max-w-xl font-sans"
      role="img"
      aria-label={`${title}: ${summary}`}
    >
      <g transform={`translate(${LEFT} ${TOP})`}>
        {LEVELS.map((level) => {
          const y = CHART_HEIGHT - (CHART_HEIGHT / 4) * level;
          return (
            <g key={level}>
              <line x1={0} x2={CHART_WIDTH} y1={y} y2={y} stroke="var(--line)" />
              <text x={-14} y={y} textAnchor="end" dominantBaseline="central" fontSize={15} fill="var(--muted)">
                {level}
              </text>
            </g>
          );
        })}

        <polyline
          points={dots.map((d) => `${d.x},${d.y}`).join(" ")}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {dots.map((d) => (
          <g key={d.resultId}>
            <circle cx={d.x} cy={d.y} r={6} fill="var(--accent)" stroke="var(--bg)" strokeWidth={2} />
            {/* Invisible, larger hit area so the tooltip is easy to reach. */}
            <circle cx={d.x} cy={d.y} r={16} fill="transparent">
              <title>{`${shortDate(d.completedAt)} · Seviye ${d.level}`}</title>
            </circle>
          </g>
        ))}

        <text x={0} y={CHART_HEIGHT + 28} fontSize={15} fill="var(--muted)">
          {shortDate(first.completedAt)}
        </text>
        <text x={CHART_WIDTH} y={CHART_HEIGHT + 28} textAnchor="end" fontSize={15} fill="var(--muted)">
          {shortDate(last.completedAt)}
        </text>
      </g>
    </svg>
  );
}
