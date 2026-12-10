import type { ProgressPoint } from "./service";

export const CHART_WIDTH = 500;
export const CHART_HEIGHT = 200;

export function chartPoints(points: ProgressPoint[]) {
  const recent = points.slice(-10);                  // son 10 ölçüm
  const gap = CHART_WIDTH / (recent.length - 1);     // iki nokta arası

  return recent.map((p, i) => ({
    ...p,        // ölçümün kendi bilgileri (tarih, seviye)
    x: i * gap,
    y: CHART_HEIGHT - (CHART_HEIGHT / 4 * p.level),
  }));
}