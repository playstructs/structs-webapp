import {NotificationDialogueSequence} from "../../../framework/NotificationDialogueSequence";
import {NotificationDialogueSequenceStep} from "../../../framework/NotificationDialogueSequenceStep";
import {DefeatBannerViewModel} from "../../banners/DefeatBannerViewModel";
import {renderEnemyLabel} from "../../../util/EnemyLabel";

export class DefeatedByAttackerDialogueSequence extends NotificationDialogueSequence {
  /**
   * @param {number|string} alphaOreLost
   * @param {KeyPlayer|null} attacker
   */
  constructor(alphaOreLost, attacker = null) {
    super();

    this.bannerViewModel = new DefeatBannerViewModel();

    this.alphaOreLost = alphaOreLost;

    this.dialogueSequence = [
      new NotificationDialogueSequenceStep(
        '<i class="sui-icon-md icon-alert sui-text-warning"></i>',
        `<strong class="sui-text-destructive">Defeat!</strong> Your Planetary Shield was depleted, allowing ${renderEnemyLabel(attacker)} to steal <strong class="sui-text-destructive">${this.alphaOreLost} Alpha Ore</strong>.`,
        () => this.bannerViewModel.close()
      )
    ];

    this.initPageCode = () => {
      this.bannerViewModel.render();
    }
  }
}
