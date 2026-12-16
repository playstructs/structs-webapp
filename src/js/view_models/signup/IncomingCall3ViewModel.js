import {HRBotTalkingTemplate} from "../templates/HRBotTalkingTemplate";
import {MenuPage} from "../../framework/MenuPage";
import {AbstractViewModel} from "../../framework/AbstractViewModel";

export class IncomingCall3ViewModel extends AbstractViewModel {
  render() {
    const view = new HRBotTalkingTemplate();
    view.dialogueSequence = [
      `<strong>SN.CORP:</strong> Greetings, Struct. Congratulations on your new career with SN.CORPORATION. I am your designated Synthetic Resources officer.`,
      `I have been tasked with assisting you as you complete your <a id="employeeOrientationHint" class="sui-mod-secondary" href="javascript: void(0)" data-sui-tooltip="Failure to complete Employee Orientation may result in serious injury or death.">Employee Orientation.</a>`
    ];
    view.actionOnSequenceEnd = () => {
      MenuPage.router.goto('Auth', 'signupPfp');
    }
    view.render();
  }
}
