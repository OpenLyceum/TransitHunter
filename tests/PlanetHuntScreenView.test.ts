/**
 * Planet Hunt view: the values sliders speak, the "Use as period" button, and going
 * from dip to dip and marking one with the chart's buttons.
 */

import { NumberProperty } from "scenerystack/axon";
import { Range } from "scenerystack/dot";
import { type Node, Text } from "scenerystack/scenery";
import { TextPushButton } from "scenerystack/sun";
import { describe, expect, it } from "vitest";
import { createNumberControl } from "../src/common/view/controls.js";
import { PlanetHuntModel } from "../src/hunt/model/PlanetHuntModel.js";
import { HuntChartNode } from "../src/hunt/view/HuntChartNode.js";
import { PlanetHuntScreenView } from "../src/hunt/view/PlanetHuntScreenView.js";
import { StringManager } from "../src/i18n/StringManager.js";
import { TransitHunterPreferencesModel } from "../src/preferences/TransitHunterPreferencesModel.js";

/** Waits until the model's light curve has loaded. */
async function loaded(model: PlanetHuntModel): Promise<void> {
  for (let i = 0; i < 200 && !model.lightCurveProperty.value; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  expect(model.lightCurveProperty.value).not.toBeNull();
}

/** The text a button shows. */
function labelOf(node: Node): string | null {
  if (node instanceof Text) {
    return node.string;
  }
  return node.children.map(labelOf).find((label) => label !== null) ?? null;
}

/** The push button with this accessible name, or this visible label. */
function buttonNamed(root: Node, name: string): TextPushButton {
  const found: TextPushButton[] = [];
  const visit = (node: Node): void => {
    if (node instanceof TextPushButton && (node.accessibleName === name || labelOf(node) === name)) {
      found.push(node);
    }
    node.children.forEach(visit);
  };
  visit(root);
  expect(found.length, name).toBe(1);
  return found[0]!;
}

const strings = StringManager.getInstance();

describe("Planet Hunt view", () => {
  it("speaks slider values without markup, with the unit spelled out", () => {
    const control = createNumberControl(
      strings.getHuntStrings().depthStringProperty,
      new NumberProperty(5),
      new Range(1, 20),
      {
        unitsProperty: strings.getUnitStrings().earthRadiiStringProperty,
        spokenUnitsProperty: strings.getSpokenUnitStrings().earthRadiiStringProperty,
      },
    );
    // SceneryStack may add a hair space so that a repeated value is read again.
    const valueText = control.slider.pdomAttributes.find((attribute) => attribute.attribute === "aria-valuetext");
    expect(String(valueText?.value).trim()).toBe("5 Earth radii");
  });

  it("enables Use as period only when the marks give one", () => {
    const model = new PlanetHuntModel();
    const view = new PlanetHuntScreenView(model, new TransitHunterPreferencesModel());
    const button = buttonNamed(view, strings.getHuntStrings().useSpacingStringProperty.value);
    model.addMark(4);
    model.addMark(4.05);
    expect(button.enabled).toBe(false);
    model.addMark(6.2);
    expect(button.enabled).toBe(true);
    model.marks.clear();
    expect(button.enabled).toBe(false);
  });

  it("goes from dip to dip and marks them, which gives HD 189733 b's period", async () => {
    const model = new PlanetHuntModel();
    await loaded(model);
    const chart = new HuntChartNode(model, 600, 250);
    const next = buttonNamed(chart, "Next dip");
    const previous = buttonNamed(chart, "Previous dip");
    const mark = buttonNamed(chart, "Mark a dip at the middle of the view");
    const description = (): string => String(chart.accessibleParagraph);
    expect(description()).toContain("Showing days 0.00 to 26.34");

    const press = (button: TextPushButton): void => button.pdomClick();
    press(next);
    const first = description();
    press(mark);
    press(next);
    expect(description()).not.toBe(first);
    press(mark);
    press(next);
    press(mark);
    expect(model.markSpacing()).toBeCloseTo(model.planetsProperty.value[0]!.periodDays, 1);
    press(previous);
    press(previous);
    expect(description()).toBe(first);
    expect(previous.enabled).toBe(false);
    chart.dispose();
  });
});
