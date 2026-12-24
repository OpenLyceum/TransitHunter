import { CONTROLS_SETTINGS } from "../../TransitHunterConstants.js";
/**
 * controls.ts
 *
 * Factories for the themed controls every screen uses:
 *  - {@link createNumberControl}: a NumberControl with a units suffix, a
 *    significant-figure readout, and an optional logarithmic slider (masses and
 *    distances span several decades). Adapted from ExtrasolarPlanets.
 *  - {@link createCheckbox}: a themed checkbox with a text label.
 *  - {@link createExplanationButton}: an info button opening a dialog of short
 *    explanatory paragraphs.
 *  - {@link createEquationNode}: rich text shown only when the "Show equations"
 *    preference is on.
 *  - {@link createPushButton}: a flat white push button with a text label.
 */

import {
  DerivedProperty,
  NumberProperty,
  type PhetioProperty,
  type Property,
  type TReadOnlyProperty,
} from "scenerystack/axon";
import { Range } from "scenerystack/dot";
import { combineOptions } from "scenerystack/phet-core";
import { StringUtils } from "scenerystack/phetcommon";
import { type Node, RichText, Text, VBox } from "scenerystack/scenery";
import { InfoButton, NumberControl, type NumberControlOptions, PhetFont } from "scenerystack/scenery-phet";
import { Dialog } from "scenerystack/sim";
import { Checkbox, type CheckboxOptions, TextPushButton } from "scenerystack/sun";
import { StringManager } from "../../i18n/StringManager.js";
import TransitHunterColors from "../../TransitHunterColors.js";
import { FONTS } from "../../TransitHunterConstants.js";
import { FLAT_PANEL_PUSH_BUTTON_OPTIONS, LIGHT_SURFACE_TEXT_FILL } from "../TransitHunterButtonOptions.js";
import {
  TRANSIT_HUNTER_CHECKBOX_OPTIONS,
  TRANSIT_HUNTER_NUMBER_CONTROL_OPTIONS,
} from "../TransitHunterControlOptions.js";
import { formatSignificant, toPlainText } from "./chartUtils.js";

export type CreateNumberControlOptions = {
  /** Localized unit symbol appended after the value (rich text, e.g. M<sub>J</sub>). */
  unitsProperty?: TReadOnlyProperty<string>;
  /** The units as screen readers should say them, e.g. "Earth radii"; defaults to the symbol without markup. */
  spokenUnitsProperty?: TReadOnlyProperty<string>;
  /** Significant figures of the readout (default 3). */
  significantFigures?: number;
  /** Arrow-button step; in decades on a logarithmic control (default 1/100 of the range, or 0.02 decade). */
  delta?: number;
  /** Move the slider on a log₁₀ scale. */
  logarithmic?: boolean;
  /** Accessible name; defaults to the visible title. */
  accessibleName?: TReadOnlyProperty<string>;
  /** Write the units straight after the value, with no pattern (for "°"). */
  compactUnits?: boolean;
  /**
   * The part of the range the slider may reach now (in the property's units, also for a
   * logarithmic control), e.g. planet sizes allowed around the selected star.
   */
  enabledRangeProperty?: TReadOnlyProperty<Range>;
  /** Extra NumberControl options merged last. */
  numberControlOptions?: NumberControlOptions;
};

const DIALOG_TITLE_FONT = new PhetFont({ size: CONTROLS_SETTINGS.DIALOG_TITLE_FONT_SIZE, weight: "bold" });

/** Rounds a value to `significantFigures`. */
const roundToFigures = (value: number, significantFigures: number): number =>
  value === 0 ? 0 : Number(value.toPrecision(significantFigures));

/**
 * A log₁₀ proxyProperty of `property` for a logarithmic slider, kept in step both ways.
 * A value the proxyProperty sets is rounded to the readout's figures and kept in range.
 */
function createLogarithmicProxy(property: PhetioProperty<number>, range: Range, figures: number): NumberProperty {
  const proxyProperty = new NumberProperty(Math.log10(property.value), {
    range: new Range(Math.log10(range.min), Math.log10(range.max)),
  });
  let updating = false;
  proxyProperty.lazyLink((log) => {
    if (!updating) {
      updating = true;
      property.value = range.constrainValue(roundToFigures(10 ** log, figures));
      updating = false;
    }
  });
  property.lazyLink((value) => {
    if (!updating) {
      updating = true;
      proxyProperty.value = proxyProperty.range.constrainValue(Math.log10(value));
      updating = false;
    }
  });
  return proxyProperty;
}

export function createNumberControl(
  titleProperty: TReadOnlyProperty<string>,
  numberProperty: PhetioProperty<number>,
  range: Range,
  options: CreateNumberControlOptions = {},
): NumberControl {
  const figures = options.significantFigures ?? 3;
  const logarithmic = options.logarithmic ?? false;
  const units = StringManager.getInstance().getUnitStrings();

  const controlledProperty = logarithmic ? createLogarithmicProxy(numberProperty, range, figures) : numberProperty;
  const controlledRange = logarithmic ? new Range(Math.log10(range.min), Math.log10(range.max)) : range;
  const delta = options.delta ?? (logarithmic ? 0.02 : (range.max - range.min) / 100);
  const toValue = (controlled: number): number => (logarithmic ? range.constrainValue(10 ** controlled) : controlled);

  const enabledRangeProperty = options.enabledRangeProperty;
  const controlledEnabledRangeProperty =
    enabledRangeProperty && logarithmic
      ? new DerivedProperty(
          [enabledRangeProperty],
          (enabled) => new Range(Math.log10(enabled.min), Math.log10(enabled.max)),
        )
      : enabledRangeProperty;

  const unitsProperty = options.unitsProperty;
  const spokenUnitsProperty = options.spokenUnitsProperty ?? unitsProperty;
  const withUnits = (value: string, unit: string): string =>
    StringUtils.fillIn(units.valueUnitsPatternStringProperty.value, { value: value, units: unit });
  // The readout may use rich text; the accessible string becomes the slider's aria-valuetext, which must not.
  const format = (controlled: number): { visualString: string; accessibleString: string } => {
    const text = formatSignificant(roundToFigures(toValue(controlled), figures), figures);
    return {
      visualString: unitsProperty
        ? options.compactUnits
          ? `${text}${unitsProperty.value}`
          : withUnits(text, unitsProperty.value)
        : text,
      accessibleString: toPlainText(spokenUnitsProperty ? withUnits(text, spokenUnitsProperty.value) : text),
    };
  };
  const formatDependencies = [
    units.valueUnitsPatternStringProperty,
    ...(unitsProperty ? [unitsProperty] : []),
    ...(spokenUnitsProperty && spokenUnitsProperty !== unitsProperty ? [spokenUnitsProperty] : []),
  ];

  return new NumberControl(
    titleProperty,
    controlledProperty,
    controlledRange,
    combineOptions<NumberControlOptions>(
      {},
      TRANSIT_HUNTER_NUMBER_CONTROL_OPTIONS,
      {
        delta,
        ...(controlledEnabledRangeProperty ? { enabledRangeProperty: controlledEnabledRangeProperty } : {}),
        accessibleName: options.accessibleName ?? titleProperty,
        titleNodeOptions: {
          fill: TransitHunterColors.textColorProperty,
          font: FONTS.LABEL,
          maxWidth: CONTROLS_SETTINGS.CREATE_NUMBER_CONTROL_MAX_WIDTH,
        },
        numberDisplayOptions: {
          useRichText: true,
          textOptions: {
            fill: TransitHunterColors.controlSurfaceTextColorProperty,
            font: FONTS.LABEL,
            maxWidth: CONTROLS_SETTINGS.CREATE_NUMBER_CONTROL_MAX_WIDTH_VARIANT_2,
          },
          backgroundFill: TransitHunterColors.controlSurfaceColorProperty,
          numberFormatter: format,
          numberFormatterDependencies: formatDependencies,
          maxWidth: CONTROLS_SETTINGS.CREATE_NUMBER_CONTROL_MAX_WIDTH_VARIANT_3,
          minBackgroundWidth: 100,
        },
        sliderOptions: { pdomDependencies: formatDependencies },
      },
      options.numberControlOptions,
    ),
  );
}

/** A themed checkbox with a text label. */
export function createCheckbox(
  property: Property<boolean>,
  labelProperty: TReadOnlyProperty<string>,
  options?: CheckboxOptions,
): Checkbox {
  return new Checkbox(
    property,
    new Text(labelProperty, {
      font: FONTS.LABEL,
      fill: TransitHunterColors.textColorProperty,
      maxWidth: CONTROLS_SETTINGS.CREATE_CHECKBOX_MAX_WIDTH,
    }),
    combineOptions<CheckboxOptions>({ accessibleName: labelProperty }, TRANSIT_HUNTER_CHECKBOX_OPTIONS, options),
  );
}

/**
 * An info button that opens a dialog with a title and short paragraphs (rich
 * text, so equations can use sub- and superscripts).
 */
export function createExplanationButton(
  titleProperty: TReadOnlyProperty<string>,
  paragraphProperties: readonly TReadOnlyProperty<string>[],
  accessibleNameProperty: TReadOnlyProperty<string>,
): InfoButton {
  let dialog: Dialog | null = null;
  const textFill = TransitHunterColors.controlSurfaceTextColorProperty;
  return new InfoButton({
    iconFill: TransitHunterColors.accentColorProperty,
    scale: CONTROLS_SETTINGS.CREATE_EXPLANATION_BUTTON_SCALE,
    accessibleName: accessibleNameProperty,
    listener: () => {
      if (!dialog) {
        const paragraphs = paragraphProperties.map(
          (paragraph) =>
            new RichText(paragraph, {
              font: FONTS.EXPLANATION,
              fill: textFill,
              lineWrap: CONTROLS_SETTINGS.PARAGRAPHS_LINE_WRAP,
              leading: 3,
            }),
        );
        dialog = new Dialog(
          new VBox({
            align: "left",
            spacing: CONTROLS_SETTINGS.CREATE_EXPLANATION_BUTTON_SPACING,
            children: paragraphs,
          }),
          {
            title: new Text(titleProperty, {
              font: DIALOG_TITLE_FONT,
              fill: textFill,
              maxWidth: CONTROLS_SETTINGS.CREATE_EXPLANATION_BUTTON_MAX_WIDTH,
            }),
            fill: TransitHunterColors.controlSurfaceColorProperty,
          },
        );
      }
      dialog.show();
    },
  });
}

/** Rich text visible only while the "Show equations" preference is on. */
export function createEquationNode(
  showEquationsProperty: TReadOnlyProperty<boolean>,
  equationProperty: TReadOnlyProperty<string>,
  maxWidth: number = CONTROLS_SETTINGS.DEFAULT_MAX_WIDTH,
): Node {
  return new RichText(equationProperty, {
    font: FONTS.READOUT,
    fill: TransitHunterColors.accentColorProperty,
    maxWidth: maxWidth,
    visibleProperty: showEquationsProperty,
  });
}

/** A flat white push button with a dark text label, for dark panels. */
export function createPushButton(
  labelProperty: TReadOnlyProperty<string>,
  listener: () => void,
  maxTextWidth: number = CONTROLS_SETTINGS.DEFAULT_MAX_TEXT_WIDTH,
  compact = false,
): TextPushButton {
  return new TextPushButton(labelProperty, {
    ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
    font: compact ? FONTS.SMALL : FONTS.LABEL,
    yMargin: compact ? 2 : CONTROLS_SETTINGS.CREATE_PUSH_BUTTON_Y_MARGIN,
    textFill: LIGHT_SURFACE_TEXT_FILL,
    maxTextWidth: maxTextWidth,
    listener: listener,
  });
}
