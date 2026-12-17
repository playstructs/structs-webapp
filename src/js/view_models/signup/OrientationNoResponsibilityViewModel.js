import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {MenuPage} from "../../framework/MenuPage";
import {HRBotTalkingTemplate} from "../templates/HRBotTalkingTemplate";

export class OrientationNoResponsibilityViewModel extends AbstractViewModel {

  render() {
    const view = new HRBotTalkingTemplate();
    view.startWithScanLines = true;
    view.dialogueSequence = [
      `SN.CORPORATION accepts no responsibility for damages incurred during Alpha mining operations, including but not limited to...`,
      `...piracy, corporate espionage, raids, Alpha-tear events, acts of cosmic beings, interplanetary warf...
      <a
        id="fullMessageHint"
        class="sui-mod-secondary"
        href="javascript: void(0)"
        data-sui-tooltip="Insufficient Memory."
      >(See full message: 6,021,023 pages)</a>`
    ];
    view.actionOnSequenceEnd = () => {
      MenuPage.router.goto('Auth', 'orientationEnd');
    };
    view.render();
  }
}
