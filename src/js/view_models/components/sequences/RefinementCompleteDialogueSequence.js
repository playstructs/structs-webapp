import {NotificationDialogueSequence} from "../../../framework/NotificationDialogueSequence";
import {NotificationDialogueSequenceStep} from "../../../framework/NotificationDialogueSequenceStep";
import {NumberFormatter} from "../../../util/NumberFormatter";

export class RefinementCompleteDialogueSequence extends NotificationDialogueSequence {

  /**
   * @param {number} alphaMatterGained
   */
  constructor(alphaMatterGained) {
    super();

    const amount = new NumberFormatter().formatGrouped(alphaMatterGained);

    this.dialogueSequence = [
      new NotificationDialogueSequenceStep(
        '<img src="/img/alpha-refined-animation.gif" class="notification-dialogue-animation" alt="">',
        `<span class="sui-text-neutral-primary">Refinement Complete!</span> <span class="sui-text-success">+${amount} Alpha Matter</span> added to inventory.`
      ),
    ];
  }
}
