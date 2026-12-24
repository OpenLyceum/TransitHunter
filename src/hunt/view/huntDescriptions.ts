/**
 * huntDescriptions.ts
 *
 * Sentences about the user's hunt that appear in more than one place: the marks
 * (measurement panel, screen summary, spoken responses) and the period search's
 * result (screen summary, spoken response).
 */

import { StringUtils } from "scenerystack/phetcommon";
import { formatSignificant, toPlainText } from "../../common/view/chartUtils.js";
import { StringManager } from "../../i18n/StringManager.js";
import { PLANET_HUNT_SCREEN_SUMMARY_CONTENT_SETTINGS } from "../../TransitHunterConstants.js";
import type { PlanetHuntModel } from "../model/PlanetHuntModel.js";

const plain = (value: number, digits: number): string => toPlainText(formatSignificant(value, digits));

/** How many dips are marked, and the period they imply (or that there is none). */
export function describeMarks(model: PlanetHuntModel, formatSpacing: (days: number) => string): string {
  const strings = StringManager.getInstance().getHuntStrings();
  const count = model.distinctMarkCount();
  const spacing = model.markSpacing();
  if (spacing !== null) {
    return StringUtils.fillIn(strings.marksSpacingPatternStringProperty.value, {
      count: count,
      spacing: formatSpacing(spacing),
    });
  }
  const pattern = count < 2 ? strings.marksCountPatternStringProperty : strings.marksIrregularPatternStringProperty;
  return StringUtils.fillIn(pattern.value, { count: count });
}

/** The marks sentence with the unit spelled out, for spoken text. */
export function describeMarksSpoken(model: PlanetHuntModel): string {
  const days = StringManager.getInstance().getUnitStrings().daysStringProperty;
  return describeMarks(
    model,
    (spacing) => `${plain(spacing, PLANET_HUNT_SCREEN_SUMMARY_CONTENT_SETTINGS.MARKS_SPACING_DIGITS)} ${days.value}`,
  );
}

/** The strongest dip of a finished period search ("" while there is none). */
export function describeSearchResult(model: PlanetHuntModel): string {
  const search = model.search;
  const index = search?.done ? search.peakIndex() : -1;
  return search && index >= 0
    ? StringUtils.fillIn(StringManager.getInstance().getHuntA11yStrings().searchDonePatternStringProperty.value, {
        period: plain(search.fitAt(index).period, PLANET_HUNT_SCREEN_SUMMARY_CONTENT_SETTINGS.PERIOD_PLAIN_DIGITS),
      })
    : "";
}
