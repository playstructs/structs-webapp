import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {MenuPage} from "../../framework/MenuPage";
import {OrientationStructDeployedTemplate} from "../templates/OrientationStructDeployedTemplate";

/**
 * Plays after the CMD Ship scene (Orientation 8): the ship deploys combat Structs.
 */
export class Orientation6ViewModel extends AbstractViewModel {

  render() {
    const view = new OrientationStructDeployedTemplate();

    view.headerText = 'COMBAT STRUCTS';

    // The license switches on as the player moves from the first line to the second.
    view.bodyTextSequence = {
      0: `Hardware License: Inactive`,
      1: `Hardware License: <span class="sui-text-destructive">ACTIVATED</span>`,
    };

    view.dialogueSequence = [
      `The CMD Ship is capable of deploying a variety of specialized Struct hardware configurations for use in your operations.`,

      `Military-grade combat Structs are at your disposal. You are authorized to take whatever steps necessary to defend company interests.`
    ];

    view.actionOnSequenceEnd = () => {
      MenuPage.router.goto('Auth', 'orientationNoResponsibility');
    }

    view.render();
  }
}
