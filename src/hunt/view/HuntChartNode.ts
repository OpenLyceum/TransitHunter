import { HUNT_CHART_NODE_SETTINGS } from "../../TransitHunterConstants.js";
/**
 * HuntChartNode.ts
 *
 * The Planet Hunt chart: a real light curve against time, or folded on the trial
 * period (hours from the predicted transit), with the averages of the folded
 * points in bins so a dip far smaller than the scatter shows up.
 *
 * Time axis: zoom and scroll by dragging sideways, turning the mouse wheel over
 * the plot, or with the buttons below it (adapted from StellarWobble's
 * Observatory chart). A click (a press that does not move) marks a dip; so does
 * the "Mark the middle" button, for keyboard users, at the dashed centre line.
 * "Next dip" and "Previous dip" centre the dips that stand out (hunt/model/dipFinder).
 *
 * The window, the brightness at its middle and its lowest point are described in a
 * paragraph for screen readers, and announced when a button changes the window.
 *
 * Folded, a draggable horizontal line sets the depth of the dip. With the
 * answer revealed, the unfolded chart shows where the archive predicts each
 * known planet's transits.
 *
 * Folded on the far side of the orbit (half a period after the transit), the
 * chart opens on the middle 70 % of the orbit, away from the transit, and its
 * brightness axis fits the points shown, so a hot Jupiter's eclipse behind its
 * star (HAT-P-7 b: about 0.007 %) can be seen in the averages. The depth line
 * is hidden there: it measures transits, not eclipses.
 *
 * Fold-window and brightness-range math live in hunt/model/huntChartMath;
 * zoom/pan in timeWindow; binning in common/model/lightCurveTools.
 */

import { DerivedProperty, Multilink, Property, StringProperty } from "scenerystack/axon";
import { LinePlot } from "scenerystack/bamboo";
import { Range, Vector2 } from "scenerystack/dot";
import { Shape } from "scenerystack/kite";
import { StringUtils } from "scenerystack/phetcommon";
import {
  DragListener,
  HBox,
  Line,
  Node,
  Path,
  Rectangle,
  RichDragListener,
  type SceneryEvent,
  Text,
  VBox,
} from "scenerystack/scenery";
import { ZoomButton } from "scenerystack/scenery-phet";
import { ArrowButton, TextPushButton } from "scenerystack/sun";
import { Utterance } from "scenerystack/utterance-queue";
import { binPoints } from "../../common/model/lightCurveTools.js";
import { FLAT_PANEL_PUSH_BUTTON_OPTIONS, LIGHT_SURFACE_TEXT_FILL } from "../../common/TransitHunterButtonOptions.js";
import { ChartFrameNode } from "../../common/view/ChartFrameNode.js";
import { formatTickValue, toPlainText } from "../../common/view/chartUtils.js";
import { linkUntilDisposed } from "../../common/view/linkUntilDisposed.js";
import { StringManager } from "../../i18n/StringManager.js";
import TransitHunterColors from "../../TransitHunterColors.js";
import { FONTS, KEY_HOLD_DELAY_MS, KEY_HOLD_INTERVAL_MS } from "../../TransitHunterConstants.js";
import { findDips } from "../model/dipFinder.js";
import {
  clippedBrightnessRange,
  foldedFullRangeHours,
  foldedTimesHours,
  initialFoldWindow,
  revealTransitIndexRange,
  unfoldedFullRangeDays,
  windowBrightnessRange,
  windowLevels,
} from "../model/huntChartMath.js";
import { HUNT_DEPTH_RANGE, type PlanetHuntModel } from "../model/PlanetHuntModel.js";
import { describeMarksSpoken } from "./huntDescriptions.js";
import { PointCloudNode } from "./PointCloudNode.js";
import { centredTimeWindow, panTimeWindow, zoomTimeWindow } from "./timeWindow.js";

/** Narrowest window, in days (unfolded) or hours (folded). */
const MIN_SPAN_DAYS: number = HUNT_CHART_NODE_SETTINGS.MIN_SPAN_DAYS;
const MIN_SPAN_HOURS: number = HUNT_CHART_NODE_SETTINGS.MIN_SPAN_HOURS;

/** Folded charts open on ±this many hours (or the whole period if shorter). */
const FOLDED_HALF_WINDOW_HOURS: number = HUNT_CHART_NODE_SETTINGS.FOLDED_HALF_WINDOW_HOURS;

/** Centred on the far side, the chart opens on ±this fraction of the period, which leaves out the transit. */
const FAR_SIDE_HALF_WINDOW_FRACTION: number = HUNT_CHART_NODE_SETTINGS.FAR_SIDE_HALF_WINDOW_FRACTION;

const BUTTON_ZOOM_FACTOR: number = HUNT_CHART_NODE_SETTINGS.BUTTON_ZOOM_FACTOR;
const BUTTON_SCROLL_FRACTION: number = HUNT_CHART_NODE_SETTINGS.BUTTON_SCROLL_FRACTION;
const WHEEL_ZOOM_PER_PIXEL: number = HUNT_CHART_NODE_SETTINGS.WHEEL_ZOOM_PER_PIXEL;
const PIXELS_PER_WHEEL_LINE: number = HUNT_CHART_NODE_SETTINGS.PIXELS_PER_WHEEL_LINE;
const BUTTON_SIZE: number = HUNT_CHART_NODE_SETTINGS.BUTTON_SIZE;

/** A dip closer than this to the middle of the window is the one already shown, days. */
const SAME_TIME_DAYS = 1e-3;

/** A press that moves less than this (px) is a click, which marks a dip. */
const CLICK_TOLERANCE: number = HUNT_CHART_NODE_SETTINGS.CLICK_TOLERANCE;
/** One arrow-key step of the depth line, in view pixels. */
const DEPTH_KEY_STEP_PX = 2;

/** Bins of the folded averages across the shown window. */
const FOLDED_BINS: number = HUNT_CHART_NODE_SETTINGS.FOLDED_BINS;

/**
 * Points left outside the brightness axis at each end (stray outliers). A fixed
 * count, not a fraction: a long light curve has few points inside its transits.
 */
const Y_CLIP_POINTS: number = HUNT_CHART_NODE_SETTINGS.Y_CLIP_POINTS;

/** Distinct tick colours for the planets of one star. */
const REVEAL_COLORS = [
  TransitHunterColors.answerCurveColorProperty,
  TransitHunterColors.fitCurveColorProperty,
  TransitHunterColors.neptunePlanetColorProperty,
  TransitHunterColors.jupiterPlanetColorProperty,
  TransitHunterColors.accentColorProperty,
  TransitHunterColors.earthPlanetColorProperty,
] as const;

export class HuntChartNode extends Node {
  /** Zoom, scroll, show-all and mark buttons, in focus order. */
  public readonly buttons: Node[];

  /** The draggable depth line (focusable), for the pdomOrder. */
  public readonly depthLine: Node;

  /** Window of the time axis in days (unfolded) or hours (folded); null shows everything. */
  private readonly windowProperty = new Property<Range | null>(null);

  public constructor(model: PlanetHuntModel, width: number, height: number) {
    super();
    const stringManager = StringManager.getInstance();
    const strings = stringManager.getHuntStrings();
    const common = stringManager.getCommonStrings();
    const a11y = stringManager.getHuntA11yStrings();

    const xAxisLabelProperty = new DerivedProperty(
      [
        model.foldProperty,
        model.farSideProperty,
        common.daysAxisStringProperty,
        strings.foldedAxisStringProperty,
        strings.farSideAxisStringProperty,
      ],
      (fold, farSide, days, folded, farSideAxis) => (fold ? (farSide ? farSideAxis : folded) : days),
    );
    const frame = new ChartFrameNode({
      viewWidth: width,
      viewHeight: height,
      xRange: new Range(0, 1),
      yRange: new Range(HUNT_CHART_NODE_SETTINGS.FRAME_RANGE_MIN, HUNT_CHART_NODE_SETTINGS.FRAME_RANGE_MAX),
      xAxisLabelProperty: xAxisLabelProperty,
      yAxisLabelProperty: common.brightnessAxisStringProperty,
      targetDivisions: 6,
    });
    const transform = frame.chartTransform;

    const points = new PointCloudNode(transform, TransitHunterColors.measurementColorProperty, 2);
    const averages = new LinePlot(transform, [], {
      stroke: TransitHunterColors.lightCurveColorProperty,
      lineWidth: HUNT_CHART_NODE_SETTINGS.AVERAGES_LINE_WIDTH,
    });
    const marksPath = new Path(null, {
      stroke: TransitHunterColors.fitCurveColorProperty,
      lineWidth: HUNT_CHART_NODE_SETTINGS.MARKS_PATH_LINE_WIDTH,
    });
    const centreLine = new Line(width / 2, 0, width / 2, height, {
      stroke: TransitHunterColors.chordColorProperty,
      lineDash: [
        HUNT_CHART_NODE_SETTINGS.CENTRE_LINE_LINE_DASH_DASH,
        HUNT_CHART_NODE_SETTINGS.CENTRE_LINE_LINE_DASH_GAP,
      ],
    });
    const revealLayer = new Node();
    frame.plotLayer.children = [centreLine, points, averages, marksPath, revealLayer];

    // ── Depth line (folded) ───────────────────────────────────────────────────
    const depthLineVisual = new Line(0, 0, width, 0, {
      stroke: TransitHunterColors.answerCurveColorProperty,
      lineWidth: HUNT_CHART_NODE_SETTINGS.DEPTH_LINE_VISUAL_LINE_WIDTH,
      lineDash: [
        HUNT_CHART_NODE_SETTINGS.DEPTH_LINE_VISUAL_LINE_DASH_DASH,
        HUNT_CHART_NODE_SETTINGS.DEPTH_LINE_VISUAL_LINE_DASH_GAP,
      ],
    });
    const depthHandle = new Rectangle(
      0,
      HUNT_CHART_NODE_SETTINGS.DEPTH_HANDLE_Y,
      width,
      HUNT_CHART_NODE_SETTINGS.DEPTH_HANDLE_HEIGHT,
      { fill: "rgba(0,0,0,0)", cursor: "ns-resize" },
    );
    const depthLabel = new Text(strings.depthLineStringProperty, {
      font: FONTS.SMALL,
      fill: TransitHunterColors.answerCurveColorProperty,
      maxWidth: HUNT_CHART_NODE_SETTINGS.DEPTH_LABEL_MAX_WIDTH,
      right: width - HUNT_CHART_NODE_SETTINGS.DEPTH_LABEL_RIGHT_OFFSET,
      bottom: HUNT_CHART_NODE_SETTINGS.DEPTH_LABEL_BOTTOM,
    });
    const depthLine = new Node({ children: [depthLineVisual, depthHandle, depthLabel] });
    this.depthLine = depthLine;
    const setDepthFromY = (viewY: number): void => {
      model.depthProperty.value = HUNT_DEPTH_RANGE.constrainValue(100 - transform.viewToModelY(viewY));
    };
    // One RichDragListener: the pointer half on the handle, the keyboard half (up/down arrows or
    // W/S, in view pixels) on the focusable line.
    const depthDragListener = new RichDragListener({
      dragListenerOptions: {
        drag: (event) => setDepthFromY(frame.globalToLocalPoint(event.pointer.point).y),
      },
      keyboardDragListenerOptions: {
        keyboardDragDirection: "upDown",
        dragDelta: DEPTH_KEY_STEP_PX,
        shiftDragDelta: DEPTH_KEY_STEP_PX,
        moveOnHoldDelay: KEY_HOLD_DELAY_MS,
        moveOnHoldInterval: KEY_HOLD_INTERVAL_MS,
        drag: (_event, listener) => setDepthFromY(depthLine.y + listener.modelDelta.y),
      },
    });
    depthHandle.addInputListener(depthDragListener.dragListener);
    depthLine.tagName = "div";
    depthLine.focusable = true;
    depthLine.accessibleName = a11y.controls.depthLineStringProperty;
    depthLine.addInputListener(depthDragListener.keyboardDragListener);
    frame.overlayLayer.addChild(depthLine);

    const loading = new Text(strings.loadingStringProperty, {
      font: FONTS.LABEL,
      fill: TransitHunterColors.mutedTextColorProperty,
      center: new Vector2(width / 2, height / 2),
    });
    frame.overlayLayer.addChild(loading);

    // ── Data ranges ───────────────────────────────────────────────────────────
    let foldedTimes = new Float64Array(0);
    let percent = new Float64Array(0);
    let yRange = new Range(HUNT_CHART_NODE_SETTINGS.Y_RANGE_MIN, HUNT_CHART_NODE_SETTINGS.Y_RANGE_MAX);

    const fullRange = (): Range => {
      if (model.foldProperty.value) {
        return foldedFullRangeHours(model.periodProperty.value);
      }
      const curve = model.lightCurveProperty.value;
      return unfoldedFullRangeDays(curve ? curve.spanDays : 1);
    };
    const shownRange = (): Range => this.windowProperty.value ?? fullRange();

    // ── Description of the window ─────────────────────────────────────────────
    const responses = a11y.responses;
    const windowDescriptionProperty = new StringProperty("");
    // The element keeps this node's place in the PDOM while the paragraph is empty (nothing loaded).
    this.tagName = "div";
    this.accessibleParagraph = windowDescriptionProperty;
    const spoken = (value: number, decimals: number): string => toPlainText(formatTickValue(value, decimals));
    const spokenTime = (time: number): string => spoken(time, HUNT_CHART_NODE_SETTINGS.WINDOW_TIME_DECIMALS);
    const spokenBrightness = (value: number | null): string =>
      value === null
        ? responses.noDataStringProperty.value
        : StringUtils.fillIn(responses.brightnessPatternStringProperty.value, {
            percent: spoken(
              value,
              model.foldProperty.value
                ? HUNT_CHART_NODE_SETTINGS.FOLDED_BRIGHTNESS_DECIMALS
                : HUNT_CHART_NODE_SETTINGS.BRIGHTNESS_DECIMALS,
            ),
          });
    /** The points drawn as a curve to follow: the measurements, or the averages when folded. */
    const shownLevels = (): ReturnType<typeof windowLevels> => {
      const range = shownRange();
      const curve = model.lightCurveProperty.value;
      const halfWidth = HUNT_CHART_NODE_SETTINGS.MIDDLE_HALF_WIDTH_FRACTION * range.getLength();
      if (!curve) {
        return { middle: null, lowest: null };
      }
      return model.foldProperty.value
        ? windowLevels(
            averages.dataSet.map((bin) => bin?.x ?? 0),
            averages.dataSet.map((bin) => bin?.y ?? 0),
            range,
            halfWidth,
          )
        : windowLevels(curve.times, percent, range, Math.max(halfWidth, curve.file.step));
    };
    const updateDescription = (): void => {
      if (!model.lightCurveProperty.value) {
        windowDescriptionProperty.value = "";
        return;
      }
      const range = shownRange();
      const { middle, lowest } = shownLevels();
      const pattern = model.foldProperty.value
        ? responses.foldedWindowPatternStringProperty
        : responses.windowPatternStringProperty;
      windowDescriptionProperty.value = StringUtils.fillIn(
        lowest ? pattern.value : responses.emptyWindowPatternStringProperty.value,
        {
          axis: xAxisLabelProperty.value,
          min: spokenTime(range.min),
          max: spokenTime(range.max),
          middle: spokenTime(range.getCenter()),
          brightness: spokenBrightness(middle),
          lowest: spokenBrightness(lowest ? lowest.y : null),
          lowestTime: spokenTime(lowest ? lowest.x : 0),
        },
      );
    };
    // One utterance, so quick presses replace each other instead of queueing.
    const utterance = new Utterance();
    const respond = (text: string): void => {
      utterance.alert = text;
      this.addAccessibleResponse(utterance);
    };
    const respondWindow = (): void => respond(windowDescriptionProperty.value);

    const updateYRange = (): void => {
      const curve = model.lightCurveProperty.value;
      if (!curve) {
        return;
      }
      percent = curve.brightness.map((b) => 100 * b);
      yRange = clippedBrightnessRange(percent, Y_CLIP_POINTS, yRange);
    };

    const update = (): void => {
      const curve = model.lightCurveProperty.value;
      loading.visible = !(curve || model.loadFailedProperty.value);
      points.visible = !!curve;
      const fold = model.foldProperty.value;
      const farSide = fold && model.farSideProperty.value;
      const xRange = shownRange();
      if (curve && fold) {
        foldedTimes = foldedTimesHours(curve.times, model.periodProperty.value * 24, (t) => model.phaseOf(t));
      }
      frame.setRanges(
        xRange,
        farSide && curve ? windowBrightnessRange(foldedTimes, percent, xRange, Y_CLIP_POINTS, yRange) : yRange,
      );
      if (!curve) {
        averages.setDataSet([]);
        marksPath.shape = null;
        revealLayer.children = [];
        centreLine.visible = false;
        depthLine.visible = false;
        updateDescription();
        return;
      }

      // Points and folded averages.
      if (fold) {
        points.setPoints(foldedTimes, percent);
        const bins = binPoints(Array.from(foldedTimes), Array.from(percent), xRange.min, xRange.max, FOLDED_BINS);
        averages.setDataSet(bins.map((bin) => new Vector2(bin.x, bin.mean)));
      } else {
        points.setPoints(curve.times, percent);
        averages.setDataSet([]);
      }
      averages.visible = fold;
      centreLine.visible = !fold;

      // Dip marks.
      const marks = new Shape();
      if (!fold) {
        for (const time of model.marks) {
          const x = transform.modelToViewX(time);
          marks.moveTo(x, 0).lineTo(x, height);
          marks
            .moveTo(x - 5, 0)
            .lineTo(x, HUNT_CHART_NODE_SETTINGS.UPDATE_Y)
            .lineTo(x + 5, 0);
        }
      }
      marksPath.shape = marks;

      // Depth line.
      depthLine.visible = fold && !farSide;
      // Kept on the chart: a depth below the axis pins the line to the bottom edge.
      depthLine.y = Math.min(
        height,
        Math.max(0, transform.modelToViewY(HUNT_CHART_NODE_SETTINGS.UPDATE_Y_OFFSET - model.depthProperty.value)),
      );

      // Revealed transit times.
      const revealed: Node[] = [];
      if (model.revealProperty.value && !fold) {
        model.planetsProperty.value.forEach((planet, index) => {
          const shape = new Shape();
          const reference = planet.transitMidBjd - curve.zeroBjd;
          const { first, last } = revealTransitIndexRange(reference, planet.periodDays, xRange.min, xRange.max);
          const tickHeight = 10 + 4 * index;
          if (last - first < 2000) {
            for (let n = first; n <= last; n++) {
              const x = transform.modelToViewX(reference + n * planet.periodDays);
              shape.moveTo(x, height).lineTo(x, height - tickHeight);
            }
          }
          revealed.push(
            new Path(shape, {
              stroke: REVEAL_COLORS[index % REVEAL_COLORS.length] ?? null,
              lineWidth: HUNT_CHART_NODE_SETTINGS.UPDATE_LINE_WIDTH,
            }),
          );
        });
      }
      revealLayer.children = revealed;
      updateDescription();
    };

    const multilink = Multilink.multilinkAny(
      [
        model.lightCurveProperty,
        model.loadFailedProperty,
        model.foldProperty,
        model.farSideProperty,
        model.periodProperty,
        model.shiftProperty,
        model.depthProperty,
        model.revealProperty,
        this.windowProperty,
      ],
      update,
    );
    const descriptionLink = Multilink.multilinkAny(
      [
        xAxisLabelProperty,
        responses.windowPatternStringProperty,
        responses.foldedWindowPatternStringProperty,
        responses.emptyWindowPatternStringProperty,
        responses.brightnessPatternStringProperty,
        responses.noDataStringProperty,
      ],
      updateDescription,
    );
    /** Mid-times of the dips that stand out in the current light curve, days. */
    const dipsProperty = new Property<readonly number[]>([]);
    const onCurve = (): void => {
      const curve = model.lightCurveProperty.value;
      dipsProperty.value = curve ? findDips(curve) : [];
      this.windowProperty.value = null;
      updateYRange();
      update();
    };
    model.lightCurveProperty.link(onCurve);
    const onFold = (): void => {
      this.windowProperty.value = model.foldProperty.value
        ? initialFoldWindow(
            model.periodProperty.value,
            model.farSideProperty.value,
            FOLDED_HALF_WINDOW_HOURS,
            FAR_SIDE_HALF_WINDOW_FRACTION,
          )
        : null;
    };
    model.foldProperty.lazyLink(onFold);
    model.farSideProperty.lazyLink(onFold);
    // A new period changes the folded range; keep the window inside it.
    const onPeriod = (): void => {
      const window = this.windowProperty.value;
      if (model.foldProperty.value && window) {
        const full = fullRange();
        this.windowProperty.value = window.getLength() >= full.getLength() ? null : panTimeWindow(window, 0, full);
      }
    };
    model.periodProperty.lazyLink(onPeriod);
    model.marks.addItemAddedListener(update);
    model.marks.addItemRemovedListener(update);

    // ── Zoom, scroll and mark ─────────────────────────────────────────────────
    const minSpan = (): number => (model.foldProperty.value ? MIN_SPAN_HOURS : MIN_SPAN_DAYS);
    const zoom = (factor: number, anchor = shownRange().getCenter()): void => {
      this.windowProperty.value = zoomTimeWindow(shownRange(), factor, anchor, fullRange(), minSpan());
    };
    const scroll = (delta: number): void => {
      const window = this.windowProperty.value;
      if (window) {
        this.windowProperty.value = panTimeWindow(window, delta, fullRange());
      }
    };
    const markAt = (time: number): void => {
      if (!model.foldProperty.value && model.lightCurveProperty.value) {
        model.addMark(time);
        const curve = model.lightCurveProperty.value;
        const { middle } = windowLevels(curve.times, percent, new Range(time, time), curve.file.step);
        respond(
          StringUtils.fillIn(responses.dipMarkedPatternStringProperty.value, {
            day: spokenTime(time),
            brightness: spokenBrightness(middle),
            marks: describeMarksSpoken(model),
          }),
        );
      }
    };
    /** The nearest dip after (or before) the middle of the window; from the start (or end) when all is shown. */
    const neighbourDip = (direction: 1 | -1): number | undefined => {
      const dips = dipsProperty.value;
      const window = this.windowProperty.value;
      if (direction > 0) {
        const from = window ? window.getCenter() + SAME_TIME_DAYS : Number.NEGATIVE_INFINITY;
        return dips.find((time) => time > from);
      }
      const from = window ? window.getCenter() - SAME_TIME_DAYS : Number.POSITIVE_INFINITY;
      return dips.findLast((time) => time < from);
    };
    const showDip = (direction: 1 | -1): void => {
      const time = neighbourDip(direction);
      if (time !== undefined) {
        const span = Math.min(shownRange().getLength(), HUNT_CHART_NODE_SETTINGS.DIP_WINDOW_DAYS);
        this.windowProperty.value = centredTimeWindow(time, span, fullRange());
        respondWindow();
      }
    };

    // pointer-only: drag/wheel/click on the plot; keyboard users scroll and zoom with the
    // arrow and zoom buttons and mark a dip with the "Mark the middle" button.
    const dragArea = new Rectangle(0, 0, width, height, { fill: "rgba(0,0,0,0)", cursor: "ew-resize" });
    let lastDragX = 0;
    let pressX = 0;
    dragArea.addInputListener(
      new DragListener({
        start: (event) => {
          lastDragX = dragArea.globalToLocalPoint(event.pointer.point).x;
          pressX = lastDragX;
        },
        drag: (event) => {
          const x = dragArea.globalToLocalPoint(event.pointer.point).x;
          scroll(((lastDragX - x) / width) * shownRange().getLength());
          lastDragX = x;
        },
        end: () => {
          if (Math.abs(lastDragX - pressX) < CLICK_TOLERANCE) {
            markAt(transform.viewToModelX(pressX));
          }
        },
      }),
    );
    dragArea.addInputListener({
      wheel: (event: SceneryEvent<WheelEvent>) => {
        const domEvent = event.domEvent;
        if (!domEvent) {
          return;
        }
        domEvent.preventDefault();
        event.handle();
        const scale = domEvent.deltaMode === WheelEvent.DOM_DELTA_LINE ? PIXELS_PER_WHEEL_LINE : 1;
        const sideways = domEvent.shiftKey ? domEvent.deltaY : domEvent.deltaX;
        if (Math.abs(sideways) > Math.abs(domEvent.deltaY) || domEvent.shiftKey) {
          scroll(((sideways * scale) / width) * shownRange().getLength());
        } else {
          const x = dragArea.globalToLocalPoint(event.pointer.point).x;
          zoom(Math.exp(domEvent.deltaY * scale * WHEEL_ZOOM_PER_PIXEL), transform.viewToModelX(x));
        }
      },
    });
    // The drag area sits under the depth line so the line stays draggable.
    frame.overlayLayer.insertChild(0, dragArea);

    const buttonOptions = { ...FLAT_PANEL_PUSH_BUTTON_OPTIONS, minHeight: BUTTON_SIZE, minWidth: BUTTON_SIZE };
    const textButton = (label: typeof strings.showAllStringProperty, listener: () => void): TextPushButton =>
      new TextPushButton(label, {
        ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
        font: FONTS.LABEL,
        textFill: LIGHT_SURFACE_TEXT_FILL,
        maxTextWidth: HUNT_CHART_NODE_SETTINGS.BUTTON_MAX_TEXT_WIDTH,
        minHeight: BUTTON_SIZE,
        listener: listener,
      });
    const scrollEarlierButton = new ArrowButton(
      "left",
      () => {
        scroll(-BUTTON_SCROLL_FRACTION * shownRange().getLength());
        respondWindow();
      },
      {
        ...buttonOptions,
        arrowHeight: 12,
        arrowWidth: 12,
        accessibleName: a11y.controls.scrollEarlierStringProperty,
      },
    );
    const scrollLaterButton = new ArrowButton(
      "right",
      () => {
        scroll(BUTTON_SCROLL_FRACTION * shownRange().getLength());
        respondWindow();
      },
      {
        ...buttonOptions,
        arrowHeight: 12,
        arrowWidth: 12,
        accessibleName: a11y.controls.scrollLaterStringProperty,
      },
    );
    const zoomOutButton = new ZoomButton({
      ...buttonOptions,
      in: false,
      magnifyingGlassOptions: { glassRadius: 7 },
      listener: () => {
        zoom(1 / BUTTON_ZOOM_FACTOR);
        respondWindow();
      },
      accessibleName: a11y.controls.zoomOutStringProperty,
    });
    const zoomInButton = new ZoomButton({
      ...buttonOptions,
      in: true,
      magnifyingGlassOptions: { glassRadius: 7 },
      listener: () => {
        zoom(BUTTON_ZOOM_FACTOR);
        respondWindow();
      },
      accessibleName: a11y.controls.zoomInStringProperty,
    });
    const previousDipButton = textButton(strings.previousDipStringProperty, () => showDip(-1));
    previousDipButton.accessibleName = strings.previousDipStringProperty;
    const nextDipButton = textButton(strings.nextDipStringProperty, () => showDip(1));
    nextDipButton.accessibleName = strings.nextDipStringProperty;
    const showAllButton = textButton(strings.showAllStringProperty, () => {
      this.windowProperty.value = null;
      respondWindow();
    });
    showAllButton.accessibleName = a11y.controls.showAllStringProperty;
    const markMiddleButton = textButton(strings.markMiddleStringProperty, () => markAt(shownRange().getCenter()));
    markMiddleButton.accessibleName = a11y.controls.markMiddleStringProperty;

    const hintProperty = new DerivedProperty(
      [model.foldProperty, strings.chartHintStringProperty, strings.foldedHintStringProperty],
      (fold, unfolded, folded) => (fold ? folded : unfolded),
    );
    const hint = new Text(hintProperty, {
      font: FONTS.SMALL,
      fill: TransitHunterColors.mutedTextColorProperty,
      maxWidth: width,
    });
    const controls = new VBox({
      spacing: HUNT_CHART_NODE_SETTINGS.CONTROLS_SPACING,
      children: [
        new HBox({
          spacing: HUNT_CHART_NODE_SETTINGS.CONTROL_ROW_SPACING,
          children: [
            scrollEarlierButton,
            zoomOutButton,
            zoomInButton,
            scrollLaterButton,
            previousDipButton,
            nextDipButton,
            showAllButton,
            markMiddleButton,
          ],
        }),
        hint,
      ],
    });
    linkUntilDisposed(this, controls.boundsProperty, () => {
      controls.centerX = width / 2;
      controls.top = height + HUNT_CHART_NODE_SETTINGS.TOP_OFFSET;
    });
    this.buttons = [
      scrollEarlierButton,
      zoomOutButton,
      zoomInButton,
      scrollLaterButton,
      previousDipButton,
      nextDipButton,
      showAllButton,
      markMiddleButton,
    ];

    const enabledLink = Multilink.multilink(
      [model.foldProperty, this.windowProperty, model.lightCurveProperty, model.periodProperty, dipsProperty],
      (fold, window) => {
        const full = fullRange();
        const shown = window ?? full;
        zoomInButton.enabled = shown.getLength() > minSpan() * 1.001;
        zoomOutButton.enabled = window !== null;
        showAllButton.enabled = window !== null;
        scrollEarlierButton.enabled = window !== null && window.min > full.min;
        scrollLaterButton.enabled = window !== null && window.max < full.max;
        markMiddleButton.enabled = !fold;
        previousDipButton.enabled = !fold && neighbourDip(-1) !== undefined;
        nextDipButton.enabled = !fold && neighbourDip(1) !== undefined;
      },
    );

    this.children = [frame, controls];

    this.disposeEmitter.addListener(() => {
      depthHandle.removeInputListener(depthDragListener.dragListener);
      depthLine.removeInputListener(depthDragListener.keyboardDragListener);
      depthDragListener.dispose();
      multilink.dispose();
      descriptionLink.dispose();
      enabledLink.dispose();
      model.lightCurveProperty.unlink(onCurve);
      model.foldProperty.unlink(onFold);
      model.farSideProperty.unlink(onFold);
      model.periodProperty.unlink(onPeriod);
      model.marks.removeItemAddedListener(update);
      model.marks.removeItemRemovedListener(update);
      // The frame and the buttons hold global string and colour links, and their listeners reach
      // this node (zoom, scroll); dispose them so nothing global keeps this node alive.
      frame.disposeSubtree();
      controls.disposeSubtree();
      hintProperty.dispose();
      xAxisLabelProperty.dispose();
    });
  }

  /** Shows the whole run again. */
  public reset(): void {
    this.windowProperty.reset();
  }
}
