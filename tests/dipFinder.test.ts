/**
 * Checks for findDips on the real light curves: the dips it steps to are transits
 * the archive predicts, and a planet hidden in the scatter gives none.
 */

import { describe, expect, it } from "vitest";
import { archivePlanet } from "../src/common/model/archive.js";
import { foldedPhase } from "../src/common/model/lightCurveTools.js";
import { findDips } from "../src/hunt/model/dipFinder.js";
import { loadLightCurve } from "../src/hunt/model/LightCurveData.js";

describe("findDips", () => {
  it.each([
    ["hd189733", 8],
    ["hd209458", 6],
    ["hatp7", 30],
    ["kepler7", 14],
    ["kepler22", 3],
  ])("finds the transits of %s and nothing else", async (id, atLeast) => {
    const curve = await loadLightCurve(id);
    const planet = archivePlanet(curve.file.planets[0]!);
    const dips = findDips(curve);
    expect(dips.length).toBeGreaterThanOrEqual(atLeast);
    for (const time of dips) {
      const days = foldedPhase(time, planet.periodDays, planet.transitMidBjd - curve.zeroBjd) * planet.periodDays;
      expect(Math.abs(days), `dip at day ${time}`).toBeLessThan(0.1);
    }
  });

  it("finds Kepler-10 c's few dips but none of Kepler-10 b's, which are smaller than the scatter", async () => {
    const curve = await loadLightCurve("kepler10");
    const c = archivePlanet("Kepler-10 c");
    const dips = findDips(curve);
    expect(dips.length).toBe(3);
    for (const time of dips) {
      const days = foldedPhase(time, c.periodDays, c.transitMidBjd - curve.zeroBjd) * c.periodDays;
      expect(Math.abs(days)).toBeLessThan(0.2);
    }
  });
});
