# Transit Hunter — implementation notes

This note covers architecture and decisions; the physics and data are in [model.md](model.md).

## Layout

```
src/
  TransitHunter{Colors,Constants,Namespace}.ts   colours (default + projector), constants (SI), namespace
  common/
    model/transitPhysics.ts     overlap, limb darkening, sky geometry, durations, probability (pure)
    model/orbitPhysics.ts       Kepler's third law, mass from the wobble (pure)
    model/lightCurveTools.ts    noise, folding, binning (pure)
    model/composition.ts        density, rocky radius, planet kind, Solar System
    model/ironRadius.ts + data/pureIron.json   Zeng numerical pure-iron mass–radius guide
    model/archive.ts + data/archive.json   NASA Exoplanet Archive parameters
    model/PlanetPreset.ts, StarPreset.ts   enumerations shared by Dimming and Light Curve
    view/ChartFrameNode.ts, chartUtils.ts  bamboo chart frame (from StellarWobble / RelativisticDynamics)
    view/controls.ts            number controls, checkboxes, push buttons, explanation dialog, equations
    view/StarNode.ts, PlanetNode.ts, planetName.ts, formatters.ts
  dimming/        DimmingModel, DimmingViews (side view + view from Earth), DimmingChartNode
  lining-up/      LiningUpModel, Orbit3DViewNode, SkyViewNode, LiningUpChartNode, RandomSkyNode
  light-curve/    LightCurveModel, LightCurveChartNode
  hunt/           PlanetHuntModel, HuntTarget, LightCurveData + data/*.json, boxSearch (BLS period search),
                  huntChartMath, HuntChartNode, PeriodSearchNode (drawn in place of the chart),
                  PointCloudNode, timeWindow
  composition/    RockOrGasModel, CompositionPlanet, DensityScaleNode, MassRadiusDiagramNode,
                  RockOrGasKeyboardHelpContent
  preferences/    Show equations (?showEquations), shared by the dialog and screens
scripts/lightcurves/  offline Python data pipeline (venv and cache gitignored)
```

## Decisions

- **Separate from ExtrasolarPlanets.** That sim is a faithful NAAP port (uniform disks, eccentric
  orbits). This one teaches the method from the beginning and ends with real data, so it keeps
  orbits circular and adds limb darkening, folding and real light curves.
- **Real photometry, not curves made from parameters.** The user asked for actual measurements, so
  Planet Hunt uses pipeline light curves from MAST. They are small after binning (216 KB for seven
  stars) and load lazily, so the first screens do not wait for them.
- **Compact data format and load-time validation.** A uniform time grid (start, step) and whole-ppm
  values with null for gaps: four years of Kepler-22 data is 63 KB. `LightCurveData.loadLightCurve`
  looks up targets in a typed `Map` of lazy loaders and verifies that each bundled file's
  `timeSystem` is `"BKJD"` or `"BTJD"` before unpacking.
- **Canvas for Planet Hunt points.** A bamboo ScatterPlot builds one Shape from every point; with
  17 500 points that is too slow to redraw while scrolling. `PointCloudNode` paints squares on a
  CanvasNode and skips points outside the ranges.
- **Clicks mark dips, drags scroll — with button paths for keyboard users.** Direct drag, wheel
  zoom, and click-to-mark on `HuntChartNode` are pointer-only (a press that moves less than 4 px
  marks a dip at that time). Keyboard users scroll and zoom with the arrow and zoom buttons, go to the
  dips that stand out with "Next dip" and "Previous dip" (`dipFinder`: runs of at least three points 5σ
  below normal), and mark one with "Mark the middle". A paragraph describes the window (its days, the
  brightness at its middle, its lowest point) and is announced after each button press.
- **A light curve that fails to load** sets `PlanetHuntModel.loadFailedProperty`; the view shows a
  message with a Try again button, and Reset All also loads again.
- **Keyboard help on every screen.** Each screen wires its own `*KeyboardHelpContent` into the
  navigation-bar dialog, including `RockOrGasKeyboardHelpContent` (planet selection with arrow keys
  and explanation toggle with Space/Enter alongside `BasicActionsKeyboardHelpSection`).
- **The brightness axis of Planet Hunt** ignores only the two most extreme points at each end. A
  fraction-based clip removed Kepler-22's transits, which are only a few points in 17 500.
- **Dimming draws both views at one horizontal scale** so the planet lines up between them. The
  orbit is tiny (a/R★ = 2.2) so that a transit takes a visible part of each orbit; it says so.
- **Lining Up slows down for the transit window**, because at real orbit sizes a transit is a few
  per cent of an orbit and would flash by. Each orbit takes 6 s through a window around mid-transit,
  then 3 s fast-forwarding round the rest of the orbit (a cubic Hermite curve whose end slopes match
  the window's rate, so the speed changes smoothly). The planet therefore visibly orbits the star in
  the 3-D view; a note says "Sped up between transits" and the chart's live dot hides meanwhile.
  An earlier version looped only the window, so the planet never left the Earth side of the orbit.
- **The period search runs in slices.** `BoxSearch.advanceFor(12 ms)` from `PlanetHuntModel.step`
  keeps the sim animating while a long Kepler light curve is searched, and the chart fills in as it
  goes. The fold floors with `| 0` rather than `Math.floor` (four times faster in that loop; times
  are shifted to be non-negative) and counts in an `Int32Array`; together with the coarser grid at
  long periods, Kepler-22 went from 9.7 s to about 2.5 s.
- **The search folds on its peak and shows the folded chart**, so one click goes from the periodogram
  to the stacked dip. Clicking near a peak picks the highest point within 8 px, which is how a
  student picks Kepler-10 b (the second peak) or another Kepler-11 planet.
- **Far side resets the folded window** to ±35 % of the period (at most ±30 h) so the transit is out of
  view, and the brightness axis then fits only the points shown; otherwise the transit sets the
  scale and a 70 ppm eclipse is invisible. The depth line is hidden there.
- **Rock or Gas? recomputes the mass** from K, P, M★ and i rather than displaying the archive mass,
  so the steps on screen are the real ones.
- **Number readouts** have a minimum width (100 px): NumberDisplay sizes its box from the range's
  end values, which shrank "0.8375 days" and similar values.

## Testing

- `npm test` (Vitest with `--expose-gc`):
  - `transitPhysics`, `orbitPhysics`, `lightCurveTools`, `composition`, `ironRadius`: known systems
    and analytic limits.
  - `realData.test.ts`: every bundled MAST light curve, folded at the archive period, recovers the
    archive radius within `15 %`; densities of the Rock or Gas? planets.
  - Screen model, helper and view/a11y specs (`DimmingModel`, `LiningUpModel`, `LightCurveModel`,
    `PlanetHuntModel`, `RockOrGasModel`, `dipFinder`, `huntChartMath`, `timeWindow`, `TimeModel`,
    `LiningUpChartNode`, `PlanetHuntScreenSummaryContent`, `PlanetHuntScreenView`,
    `RockOrGasScreenView`): star-dependent
    slider limits, ephemeris marks across HD 189733's TESS gap, BLS search on HD 189733 and far-side
    folding, and archive `K` vs mass consistency.
  - `boxSearch.test.ts`: shallow box dip in noise, pure noise, `2P` echo peaks, chunked `advanceFor`
    and negative times.
  - `memory-leak.test.ts`: WeakRef/GC checks on shared nodes and chart nodes.

In the dev console the screen models are `phet.joist.sim.screens[i].model`, at index `0` when the URL
has `?screens=n`.
