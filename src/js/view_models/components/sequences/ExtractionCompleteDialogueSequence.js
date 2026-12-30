import {NotificationDialogueSequence} from "../../../framework/NotificationDialogueSequence";
import {NotificationDialogueSequenceStep} from "../../../framework/NotificationDialogueSequenceStep";
import {NumberFormatter} from "../../../util/NumberFormatter";

export class ExtractionCompleteDialogueSequence extends NotificationDialogueSequence {

  /**
   * @param {number} alphaOreGained
   */
  constructor(alphaOreGained) {
    super();

    const amount = new NumberFormatter().formatGrouped(alphaOreGained);

    this.dialogueSequence = [
      new NotificationDialogueSequenceStep(
        '<img src="/img/alpha-extracted-animation.gif" class="notification-dialogue-animation" alt="">',
        `<span class="sui-text-neutral-primary">Extraction Complete!</span> <span class="sui-text-success">+${amount} Alpha Ore</span> is ready to refine.`
      ),
    ];
  }
}
