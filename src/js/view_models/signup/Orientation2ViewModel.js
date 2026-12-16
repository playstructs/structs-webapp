import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {MenuPage} from "../../framework/MenuPage";
import {HRBotTalkingTemplate} from "../templates/HRBotTalkingTemplate";

/**
 * The end of the (offscreen) video presentation, eight hours later.
 */
export class Orientation2ViewModel extends AbstractViewModel {

  render() {
    const view = new HRBotTalkingTemplate();
    view.startWithScanLines = true;
    // One wrapping span: the tooltip lays its children out as flex items.
    view.dialogueSequence = [
      `...in summation, you have been contracted by SN.CORPORATION, a founding member of the
      <a
        id="structsConglomerateHint"
        class="sui-mod-secondary"
        href="javascript: void(0)"
        data-sui-tooltip="&lt;span&gt;A loose federation of machine states with the goal of &lt;span class=&quot;sui-text-destructive&quot;&gt;[REDACTED]&lt;/span&gt;&lt;/span&gt;"
      >Structs Conglomerate</a>,
      to conduct Alpha Matter mining operations in the Milky Way Galaxy.`
    ];
    view.actionOnSequenceEnd = () => {
      MenuPage.router.goto('Auth', 'orientation3');
    };
    view.render();
  }
}
