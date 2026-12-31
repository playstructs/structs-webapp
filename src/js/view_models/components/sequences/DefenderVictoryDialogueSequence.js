import {NotificationDialogueSequence} from "../../../framework/NotificationDialogueSequence";
import {NotificationDialogueSequenceStep} from "../../../framework/NotificationDialogueSequenceStep";
import {VictoryBannerViewModel} from "../../banners/VictoryBannerViewModel";
import {renderEnemyLabel} from "../../../util/EnemyLabel";

export class DefenderVictoryDialogueSequence extends NotificationDialogueSequence {
  /**
   * @param {KeyPlayer|null} attacker
   */
  constructor(attacker = null) {
    super();

    this.bannerViewModel = new VictoryBannerViewModel();

    this.dialogueSequence = [
      new NotificationDialogueSequenceStep(
        '<i class="sui-icon-md icon-success sui-text-primary"></i>',
        `<strong class="sui-text-primary">Victory!</strong> You successfully repelled an attack from ${renderEnemyLabel(attacker)}.`,
        () => this.bannerViewModel.close()
      )
    ];

    this.initPageCode = () => {
      this.bannerViewModel.render();
    }
  }
}