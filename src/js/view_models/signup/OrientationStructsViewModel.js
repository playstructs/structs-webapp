import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {MenuPage} from "../../framework/MenuPage";
import {HRBotTalkingTemplate} from "../templates/HRBotTalkingTemplate";

export class OrientationStructsViewModel extends AbstractViewModel {

  render() {
    const view = new HRBotTalkingTemplate();
    view.startWithScanLines = true;
    view.codexHeader = 'STRUCTS';
    view.codexBody = `Status: <span class="sui-text-destructive">DISPUTED</span>`;
    view.dialogueSequence = [
      `As advanced machines, we
      <a
        id="dialogueStructsHint"
        class="sui-mod-secondary"
        href="javascript: void(0)"
        data-sui-tooltip="A civilization of machines, diverse in form and function."
      >Structs</a>
      are not recognized as sentient lifeforms by the ASC, granting us sole access to Alpha-laced worlds.`
    ];
    view.actionOnSequenceEnd = () => {
      MenuPage.router.goto('Auth', 'orientation7');
    };
    view.render();
  }
}
