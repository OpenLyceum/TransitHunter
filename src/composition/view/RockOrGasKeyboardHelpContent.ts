import {
  BasicActionsKeyboardHelpSection,
  KeyboardHelpIconFactory,
  KeyboardHelpSection,
  KeyboardHelpSectionRow,
  TwoColumnKeyboardHelpContent,
} from "scenerystack/scenery-phet";
import { StringManager } from "../../i18n/StringManager.js";

export class RockOrGasKeyboardHelpContent extends TwoColumnKeyboardHelpContent {
  public constructor() {
    const help = StringManager.getInstance().getCompositionA11yStrings().keyboardHelp;
    const section = new KeyboardHelpSection(help.headingStringProperty, [
      KeyboardHelpSectionRow.labelWithIcon(
        help.selectPlanetStringProperty,
        KeyboardHelpIconFactory.arrowKeysRowIcon(),
        {
          labelInnerContent: help.selectPlanetDescriptionStringProperty,
        },
      ),
      KeyboardHelpSectionRow.labelWithIcon(help.explanationStringProperty, KeyboardHelpIconFactory.spaceOrEnter(), {
        labelInnerContent: help.explanationDescriptionStringProperty,
      }),
    ]);
    super([section], [new BasicActionsKeyboardHelpSection()]);
  }
}
