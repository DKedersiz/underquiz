import { describe, expect, it } from "vitest";
import { chartPoints } from "./chart";
import type { ProgressPoint } from "./service";

// Verilen seviyelerle, 1 Kasım'dan başlayıp her gün bir ölçüm yapılmış gibi liste üretir.
function measurements(levels: ProgressPoint["level"][]): ProgressPoint[] {
  return levels.map((level, i) => ({
    resultId: `olcum-${i + 1}`,
    level,
    completedAt: new Date(2026, 10, i + 1),
  }));
}

describe("chartPoints", () => {
  it("sırayı yatay yere, seviyeyi yüksekliğe çevirir", () => {
    // Seviyeler sıra numarasıyla (0, 1, 2) çakışmıyor: y'de p.level yerine i yazılırsa kırılır.
    const dots = chartPoints(measurements([3, 1, 4]));

    expect(dots.map((d) => d.x)).toEqual([0, 250, 500]);
    expect(dots.map((d) => d.y)).toEqual([50, 150, 0]);
  });

  it("10'dan fazla ölçüm varsa yalnız son 10'u alır", () => {
    const dots = chartPoints(measurements([0, 0, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4]));

    expect(dots).toHaveLength(10);
    expect(dots[0].resultId).toBe("olcum-3");
    expect(dots[9].resultId).toBe("olcum-12");
  });
});
