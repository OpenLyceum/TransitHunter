# Transit Hunter — Model

Physics and observational data behind the five screens. Architecture and UI decisions are in
[implementation-notes.md](./implementation-notes.md).

## Overview

Transit Hunter builds the transit method of exoplanet discovery across five screens — **Dimming**
(disk overlap and transit depth `δ = (R_p / R★)²`), **Lining Up** (orbital inclination, impact
parameter and geometric transit probability `(R★ + R_p)/a`), **Light Curve** (quadratic limb
darkening, photon noise and phase-folding SNR), **Planet Hunt** (real binned TESS and Kepler light
curves with manual dip marking, Box Least Squares period search and secondary-eclipse folding) and
**Rock or Gas?** (combining transit radii with radial-velocity or TTV masses against bulk-density
and Zeng mass–radius composition curves). Core model modules live in `src/common/model/`.

## Transit geometry (`transitPhysics.ts`)

Lengths are in star radii: k = R<sub>p</sub>/R★, z = centre-to-centre distance on the sky,
a/R★ = orbit size, b = (a/R★) cos i = impact parameter. Orbits are circular with mid-transit at
phase 0; the sky position at θ = 2π·phase is x = (a/R★) sin θ, y = (a/R★) cos i cos θ, with the planet
in front of the star when cos θ > 0.

- **Uniform disk.** The blocked fraction is the lens-shaped overlap of two disks divided by π. A
  central transit is k² deep: Jupiter in front of the Sun 1.06 %, Earth 84 ppm.
- **Limb darkening.** Quadratic law I(μ)/I(1) = 1 − u₁(1 − μ) − u₂(1 − μ)², μ = √(1 − r²), with
  u₁ = 0.40, u₂ = 0.26 (typical visible/Kepler-band values for a Sun-like star, used for every star).
  The blocked light is integrated over 200 rings of the stellar disk between |z − k| and z + k; each
  ring contributes I(r) × (arc inside the planet) × dr, normalised by π(1 − u₁/3 − u₂/6). A tiny u₁
  reproduces the exact overlap to 10⁻⁴ (tested).
- **Durations** (Seager & Mallén-Ornelas 2003, circular):
  T₁₄ = (P/π) asin(√((1 + k)² − b²) / ((a/R★) sin i)); T₂₃ uses (1 − k)² and is 0 when grazing.
- **Transit probability** for random orientations (cos i uniform): (1 + k)/(a/R★). Earth: 0.47 %.
- **Radius from depth:** R<sub>p</sub> = R★ √δ.

## Orbits and masses (`orbitPhysics.ts`)

Kepler's third law, P = 2π √(a³/G(M★ + M<sub>p</sub>)), both ways. The wobble amplitude
K = (2πG/P)^{1/3} M<sub>p</sub> sin i / (M★ + M<sub>p</sub>)^{2/3} is inverted by fixed-point iteration
for M<sub>p</sub> at any inclination: at i = 90° it gives the minimum mass M sin i; with the transit's
inclination it gives the true mass. For the seven Rock or Gas? planets this reproduces the archive
masses to better than 1 %.

## Noise and folding (`lightCurveTools.ts`)

Gaussian scatter σ per measurement; averaging n measurements gives σ/√n. Folding maps a time t to
the phase (t − t₀)/P − round(·), in [−0.5, 0.5). On the Light Curve screen measurements come every
10 minutes; the signal-to-noise ratio is δ / (σ/√n) with n the measurements inside the dip over all
folded transits. Below 3 the dip is "lost", 3–7 "a hint", above 7 "a clear detection".

**Period from marked dips** (`ephemerisFromMarks`). The two closest marks are
taken to be k = 1, 2, 3 … (at most 5) orbits apart. For each k the other marks are numbered by whole
orbits, nearest first, and a least-squares line t = t<sub>ref</sub> + nP is refitted after each one.
The first k (the longest period) whose marks scatter about the line by at most 5 % of the period gives
the period and reference time; if none does, the sim says that no single period fits. Marks on orbits
0, 2 and 5 thus give P, while 0, 2 and 4 give 2P, which explains them as well. Two close marks and one
many orbits away stay ambiguous: the error of the close pair may add up to a whole orbit.
This allows for dips missed between marks (lost in data gaps): plain averaging,
(last − first)/(count − 1), gave 2.54 days instead of 2.22 for HD 189733 (one transit in the TESS
mid-sector gap) and 5.58 instead of 4.89 for Kepler-7. Marks closer than 0.15 day count as one.

**Period search** (`hunt/model/boxSearch.ts`). Box least squares (Kovács, Zucker & Mazeh 2002): for
each trial period the light curve is folded into phase bins a third of the shortest box wide, and
boxes of durations from max(1 h, 1.5 data bins) up to 16 h (×1.5 steps, at most 12 % of the period)
slide round the fold. A period's power is the best dimming box's signal-to-noise,
depth / (σ √(1/n + 1/(N − n))). Trial periods run from the shortest whose central transit across a
Sun-like star lasts the shortest box (13 h × (P/1 yr)<sup>1/3</sup>) to half the data span (at most
500 days), spaced so neighbouring trials drift by 1.5 grid durations over the run (the grid duration
is the shortest box, or half a Sun-like central transit at that period if longer); the chosen peak
is re-searched finely between its neighbours. The search runs in 12 ms slices per frame: under
0.2 s for the TESS and single-quarter stars, about 1 s for Kepler-11 and 2.5 s for four years of
Kepler-22. It finds the archive period of HD 189733 b, HD 209458 b, HAT-P-7 b, Kepler-7 b and
Kepler-22 b, Kepler-10 c (b is the next peak) and Kepler-11 d.

**Far side.** Folding with the reference moved by half a period centres the chart on the planet's
passage behind its star. HAT-P-7 b's eclipse (about 70 ppm, Borucki et al. 2009) shows in the
averages of the bundled Kepler Q2 data at about 10σ.

## Composition (`composition.ts`)

Density ρ = 5.514 g/cm³ × M/R³ (Earth units). Rocky radius R = (1.07 − 0.21 CMF) M^{1/3.7}
(Zeng, Sasselov & Jacobsen 2016; CMF 0.325 Earth-like, calibrated for CMF 0–0.4),
approximately extended to 30 M⊕. Pure iron uses the numerical table described below. A planet is
"rocky" if R ≤ 1.1 × the pure-rock (CMF 0) radius, a "giant" above 6 R⊕, otherwise "in between".
The water line is a constant-density guide (ρ = 1), labelled as a guide.

## Screen models

- **Dimming:** edge-on orbit drawn at a/R★ = 2.2 (not to scale, labelled), uniform disk, 12 s per
  orbit. The chart is a two-orbit sweep that restarts half an orbit before a transit.
- **Lining Up:** Sun-like star; a/R★ from the distance; each orbit spends 6 s in a window 1.6 edge-on
  durations wide around mid-transit and 3 s fast-forwarding round the rest of the orbit. The 100
  random systems draw cos i uniform.
- **Light Curve:** the wide chart spans 3.25 orbits with at most 3000 points (coarser bins have
  correspondingly smaller scatter); the zoomed chart spans 2.4 durations, scatter σ/√(N × points per
  bin), with points per bin at least 1 (a transit under 1.7 h is drawn with more points than were
  measured, each with one measurement's scatter). Random numbers are drawn once (and with "New
  observations") so sliders change the data smoothly. The planet is at most 0.6 of the star's radius
  and the orbit at least 2 star radii (Dimming's custom planet too): without these, a 25 R⊕ planet
  hid the 0.2 R☉ red dwarf completely, and the big star at 0.01 AU had the planet inside it with a
  "transit" half an orbit long. Choosing a smaller star pulls the sliders inside the limits.
- **Planet Hunt:** see Data below. Trial period 0.3–500 days (log, arrow step 0.00001 decade),
  reference time as a fraction of the period (step 0.0002), depth line 0.001–5 % (log). NumberControl
  rounds every value to its step, so the steps set the finest fold: one period click moves Kepler-22
  b's transits by under an hour over four years. Folded averages use 90 bins across the shown window.
- **Rock or Gas?:** archive radius, inclination, K, period and star mass; mass computed as above
  (TRAPPIST-1 e: archive mass from transit-timing variations, no measurable wobble).

## Data (`scripts/lightcurves/fetch_lightcurves.py`)

Light curves from MAST via lightkurve: Kepler long cadence PDCSAP (quality mask "hard"), TESS SPOC
2-min PDCSAP. Per target:

1. Normalise each quarter or sector; drop NaNs, flagged cadences, and the first day (Kepler) /
   quarter-day (TESS) after each gap (thermal settling).
2. Flatten each gap-free chunk separately with a Savitzky–Golay filter (window 0.75–3 days, much
   longer than a transit), with every known planet's transits masked using the archive ephemeris
   and no sigma clipping inside the fit (clipping stopped the trend following multi-day wiggles in
   Kepler-22's data).
3. Clip upward outliers only (5σ); average onto a uniform grid (10 min TESS, 30 min Kepler, 1 h
   Kepler-11, 2 h Kepler-22); store whole ppm with null for empty bins.

| Target | Data | Bins | Scatter per bin |
|---|---|---|---|
| HD 189733 | TESS S41 | 10 min | 125 ppm |
| HD 209458 | TESS S56 | 10 min | 160 ppm |
| HAT-P-7 | Kepler Q2 | 30 min | 59 ppm |
| Kepler-7 | Kepler Q2 | 30 min | 101 ppm |
| Kepler-10 | Kepler Q3–Q4 | 30 min | 58 ppm |
| Kepler-22 | Kepler Q1–Q17 | 2 h | 34 ppm |
| Kepler-11 | Kepler Q1–Q6 | 1 h | 120 ppm |

TRAPPIST-1 (K2 C12, EVEREST) was tried and dropped: about 1100 ppm per 30-min bin, so its short
transits barely show even folded. Planet parameters: NASA Exoplanet Archive, Planetary Systems
Composite Parameters, retrieved 2026-11-05. `tests/realData.test.ts` checks that folding each light
curve at the archive period gives back the archive radius within 15 %.

The composite table takes each column from its own paper, so a wobble amplitude K can belong to a
different solution than the mass. The pipeline drops K (and its reference) when the mass it implies
(circular orbit, as the sim computes it) differs from the archive mass by more than 5 %: Kepler-11
b, c, d, f, g (K from Weiss et al. 2024 beside Lissauer et al. 2013's transit-timing masses, off by
factors of 0.004 to 9) and Kepler-22 b (e = 0.72). None of these is a Rock or Gas? planet, but a K
there would otherwise give a wrong mass.

## Numerical composition guides and display binning (2026-11-06)

The pure-iron guide uses log-log interpolation of
[Zeng's numerical pure-iron table](https://lweb.cfa.harvard.edu/~lzeng/tables/massradiusFe.txt)
(`src/common/model/data/pureIron.json`), without extrapolating it. The CMF-dependent rocky
fit is calibrated only for CMF 0–0.4; setting CMF=1 is not a pure-iron model.

When the Light Curve screen caps its number of displayed points, each coarse bin averages
the model brightness across its exposure interval, as well as reducing its Gaussian noise.
This applies to both wide and zoomed charts. A bin longer than the transit dilutes the dip;
its midpoint alone must not be assigned the precision of many averaged exposures.

## Simplifications and assumptions

- **Circular orbits (`e = 0`).** All synthetic curves and `K → M_p` mass inversions assume circular
  orbits (archive `K` values inconsistent with circular masses, such as eccentric Kepler-22 b, are
  excluded by the pipeline).
- **Single Sun-like quadratic limb-darkening law (`u₁ = 0.40, u₂ = 0.26`).** On the Light Curve
  screen, the same visible/Kepler-band coefficients are used across all star presets (`200`-ring
  radial quadrature), while Dimming uses a uniform stellar disk.
- **Pre-detrended MAST light curves with white Gaussian synthetic noise.** Planet Hunt ships
  Savitzky–Golay-flattened PDCSAP light curves on uniform time grids (`10 min` to `2 h` bins); the
  synthetic Light Curve screen models uncorrelated Gaussian noise without red granulation/spot drift.
- **Cold solid/water interior guides.** Mass–radius composition curves omit irradiation-driven
  atmospheric inflation (relevant to hot Jupiters and sub-Neptunes).

## References

- S. Seager & G. Mallén-Ornelas, "A Unique Solution of Planet and Star Parameters from an Extrasolar
  Planet Transit Light Curve," *Astrophysical Journal* **585**, 1038–1055 (2003).
- G. Kovács, S. Zucker & T. Mazeh, "A box-fitting algorithm in the search for periodic transits,"
  *Astronomy & Astrophysics* **391**, 369–377 (2002) — Box Least Squares (BLS).
- L. Zeng, D. D. Sasselov & S. B. Jacobsen, "Mass–Radius Relation for Rocky Planets based on PREM,"
  *Astrophysical Journal* **819**, 127 (2016), plus Zeng's numerical pure-Fe table.
- W. J. Borucki et al., "Kepler's Optical Phase Curve of the Exoplanet HAT-P-7b," *Science* **325**,
  709 (2009).
- MAST Kepler & TESS PDCSAP archive (via Lightkurve) and NASA Exoplanet Archive `pscomppars`
  (retrieved 2026-11-05).
