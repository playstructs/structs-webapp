import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {MenuPage} from "../../framework/MenuPage";
import {HRBotTalkingTemplate} from "../templates/HRBotTalkingTemplate";

/**
 * The player turned down the video presentation. They watch it anyway.
 */
export class OrientationDeclinedViewModel extends AbstractViewModel {

  render() {
    const view = new HRBotTalkingTemplate();
    view.startWithScanLines = true;
    view.dialogueSequence = [
      `One (1) Independent Thought Infraction has been logged on your Permanent Record. Prepare to receive video presentation.`
    ];
    view.actionOnSequenceEnd = () => {
      MenuPage.router.goto('Auth', 'orientationEightHoursLater');
    };
    view.render();
  }
}
