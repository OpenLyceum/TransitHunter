import { roundSymmetric } from "scenerystack/dot";
import { MARK_EPHEMERIS_SETTINGS } from "../../TransitHunterConstants.js";

/**
 * lightCurveTools.ts
 *
 * What an observer does with a light curve: add measurement noise, fold it on
 * a trial period, and average the folded points into bins. Pure functions; the
 * noise takes its random numbers from a supplied Gaussian source so tests can
 * seed it (the sim passes dotRandom).
 */

/** Source of standard-normal random numbers. */
type GaussianSource = () => number;

/**
 * Adds Gaussian noise of standard deviation σ to each value.
 * @internal Exported for unit tests; not part of the application API.
 */
export function addNoise(values: readonly number[], sigma: number, gaussian: GaussianSource): number[] {
  return values.map((value) => value + sigma * gaussian());
}

/**
 * Phase of time t on a trial period P and reference transit time t₀, in
 * [−0.5, 0.5): 0 at each predicted transit.
 */
export function foldedPhase(time: number, period: number, referenceTime: number): number {
  const cycles = (time - referenceTime) / period;
  return cycles - Math.floor(cycles + 0.5);
}

/** One bin of a binned light curve. */
export type LightCurveBin = {
  /** Centre of the bin (same unit as the input x). */
  readonly x: number;
  /** Mean of the values in the bin. */
  readonly mean: number;
  /** Number of values averaged. */
  readonly count: number;
};

/**
 * Averages (x, y) points into `binCount` equal bins over [min, max). Empty bins
 * are left out. Non-finite y values are skipped.
 */
export function binPoints(
  xs: readonly number[],
  ys: readonly number[],
  min: number,
  max: number,
  binCount: number,
): LightCurveBin[] {
  const sums = new Array<number>(binCount).fill(0);
  const counts = new Array<number>(binCount).fill(0);
  const width = (max - min) / binCount;
  xs.forEach((x, i) => {
    const y = ys[i];
    if (y === undefined || !Number.isFinite(y)) {
      return;
    }
    const index = Math.floor((x - min) / width);
    if (index >= 0 && index < binCount) {
      sums[index] = (sums[index] ?? 0) + y;
      counts[index] = (counts[index] ?? 0) + 1;
    }
  });
  const bins: LightCurveBin[] = [];
  counts.forEach((count, i) => {
    if (count > 0) {
      bins.push({ x: min + (i + 0.5) * width, mean: (sums[i] ?? 0) / count, count: count });
    }
  });
  return bins;
}

/** Noise after averaging n independent measurements: σ / √n. */
export function averagedNoise(sigma: number, count: number): number {
  return count > 0 ? sigma / Math.sqrt(count) : sigma;
}

/** A period and a reference transit time fitted to a set of transit times. */
export type Ephemeris = {
  /** Period, same unit as the times. */
  readonly period: number;
  /** Time of the transit numbered 0 (near the earliest mark). */
  readonly referenceTime: number;
};

/** The marks in time order, with those closer together than `minSeparation` counted once (a dip marked twice). */
export function distinctMarks(times: readonly number[], minSeparation: number): number[] {
  const distinct: number[] = [];
  for (const time of [...times].sort((a, b) => a - b)) {
    const last = distinct[distinct.length - 1];
    if (last === undefined || time - last >= minSeparation) {
      distinct.push(time);
    }
  }
  return distinct;
}

/** A mark and the whole number of orbits it is numbered with. */
type NumberedMark = { readonly time: number; readonly orbit: number };

/** Least-squares line time = referenceTime + orbit · period through at least two marks with different numbers. */
function fitEphemeris(marks: readonly NumberedMark[]): Ephemeris {
  const meanOrbit = marks.reduce((sum, mark) => sum + mark.orbit, 0) / marks.length;
  const meanTime = marks.reduce((sum, mark) => sum + mark.time, 0) / marks.length;
  let numerator = 0;
  let denominator = 0;
  for (const mark of marks) {
    const orbits = mark.orbit - meanOrbit;
    numerator += orbits * (mark.time - meanTime);
    denominator += orbits * orbits;
  }
  const period = numerator / denominator;
  return { period: period, referenceTime: meanTime - period * meanOrbit };
}

/** Scatter of the marks about the fit, in the unit of the times (two parameters are fitted; 0 for two marks). */
function markScatter(marks: readonly NumberedMark[], fit: Ephemeris): number {
  const squares = marks.reduce((sum, mark) => sum + (mark.time - fit.referenceTime - mark.orbit * fit.period) ** 2, 0);
  return marks.length > 2 ? Math.sqrt(squares / (marks.length - 2)) : 0;
}

/**
 * The period of transits marked at these times, allowing for transits that were
 * missed (lost in a data gap, or not marked) between the marks.
 *
 * The two closest marks are taken to be k = 1, 2, 3 … orbits apart. For each k the
 * other marks are numbered by whole orbits in order of distance from that pair,
 * and a least-squares line t = t_ref + n·P is refitted after each one, so the
 * period is already well known when a distant mark is numbered. The first k (the
 * longest period) whose marks scatter about the line by less than MAX_SCATTER of
 * the period is used. Dips at 0, 2 and 5 orbits thus give one orbit (k = 2),
 * while 0, 2 and 4 are as well explained by two.
 *
 * Marks closer together than `minSeparation` count as one (a dip marked twice).
 * Returns null with fewer than two distinct marks, or when no period fits them.
 */
export function ephemerisFromMarks(times: readonly number[], minSeparation: number): Ephemeris | null {
  const distinct = distinctMarks(times, minSeparation);
  const first = distinct[0];
  if (first === undefined || distinct.length < 2) {
    return null;
  }
  let start = first;
  let end = Number.POSITIVE_INFINITY;
  distinct.forEach((time, i) => {
    const previous = distinct[i - 1];
    if (previous !== undefined && time - previous < end - start) {
      start = previous;
      end = time;
    }
  });
  const middle = (start + end) / 2;
  const others = distinct
    .filter((time) => time !== start && time !== end)
    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));

  for (let k = 1; k <= MARK_EPHEMERIS_SETTINGS.MAX_ORBITS_BETWEEN_CLOSEST; k++) {
    const marks: NumberedMark[] = [
      { time: start, orbit: 0 },
      { time: end, orbit: k },
    ];
    let fit = fitEphemeris(marks);
    for (const time of others) {
      marks.push({ time: time, orbit: roundSymmetric((time - fit.referenceTime) / fit.period) });
      fit = fitEphemeris(marks);
    }
    const distinctOrbits = new Set(marks.map((mark) => mark.orbit)).size === marks.length;
    if (distinctOrbits && markScatter(marks, fit) <= MARK_EPHEMERIS_SETTINGS.MAX_SCATTER * fit.period) {
      // Number the transits from the earliest mark.
      const earliestOrbit = Math.min(...marks.map((mark) => mark.orbit));
      return { period: fit.period, referenceTime: fit.referenceTime + earliestOrbit * fit.period };
    }
  }
  return null;
}
