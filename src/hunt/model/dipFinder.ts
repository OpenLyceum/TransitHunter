import { DIP_FINDER_SETTINGS } from "../../TransitHunterConstants.js";
import type { LightCurve } from "./LightCurveData.js";

/**
 * dipFinder.ts
 *
 * The dips that stand out of an unfolded light curve, for the Next dip and
 * Previous dip buttons (the way to a dip that needs no sight of the chart).
 *
 * A dip is a run of neighbouring points well below the star's normal brightness.
 * One or two low points are taken as stray outliers. Dips smaller than the scatter
 * (Kepler-10 b) are not found, just as they cannot be seen: they need folding.
 */

/** Mid-times of the dips that stand out, days since the start of the data, increasing. */
export function findDips(curve: LightCurve): number[] {
  const threshold = DIP_FINDER_SETTINGS.THRESHOLD_SIGMAS * curve.file.noisePpm * 1e-6;
  const maxGap = DIP_FINDER_SETTINGS.MAX_GAP_BINS * curve.file.step;
  const dips: number[] = [];
  let count = 0;
  let weight = 0;
  let weightedTime = 0;
  let lastTime = Number.NEGATIVE_INFINITY;
  const finishDip = (): void => {
    if (count >= DIP_FINDER_SETTINGS.MIN_POINTS) {
      dips.push(weightedTime / weight);
    }
    count = 0;
    weight = 0;
    weightedTime = 0;
  };
  curve.times.forEach((time, i) => {
    const depth = 1 - (curve.brightness[i] ?? 1);
    if (depth < threshold) {
      return;
    }
    if (time - lastTime > maxGap) {
      finishDip();
    }
    count++;
    weight += depth;
    weightedTime += depth * time;
    lastTime = time;
  });
  finishDip();
  return dips;
}
