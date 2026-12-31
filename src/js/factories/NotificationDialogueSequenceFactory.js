import {NOTIFICATION_DIALOGUE_SEQUENCES} from "../constants/NotificationDialogueSequences";
import {AttackerVictoryDialogueSequence} from "../view_models/components/sequences/AttackerVictoryDialogueSequence";
import {DefeatedByAttackerDialogueSequence} from "../view_models/components/sequences/DefeatedByAttackerDialogueSequence";
import {DefenderVictoryDialogueSequence} from "../view_models/components/sequences/DefenderVictoryDialogueSequence";
import {
  DefeatedByDefenderDialogueSequence
} from "../view_models/components/sequences/DefeatedByDefenderDialogueSequence";
import {ExtractionCompleteDialogueSequence} from "../view_models/components/sequences/ExtractionCompleteDialogueSequence";
import {RefinementCompleteDialogueSequence} from "../view_models/components/sequences/RefinementCompleteDialogueSequence";
import {NotificationDialogueSequence} from "../framework/NotificationDialogueSequence";

export class NotificationDialogueSequenceFactory {

  /**
   * @param {string} sequenceName See NOTIFICATION_DIALOGUE_SEQUENCES
   * @param {object} params
   * @return {NotificationDialogueSequence}
   */
  make(sequenceName, params = {}) {
    switch (sequenceName) {
      case NOTIFICATION_DIALOGUE_SEQUENCES.ATTACKER_VICTORY:
        return new AttackerVictoryDialogueSequence(params?.alphaOreRecovered);
      case NOTIFICATION_DIALOGUE_SEQUENCES.DEFENDER_VICTORY:
        return new DefenderVictoryDialogueSequence(params?.attacker);
      case NOTIFICATION_DIALOGUE_SEQUENCES.DEFEATED_BY_ATTACKER:
        return new DefeatedByAttackerDialogueSequence(params?.alphaOreLost, params?.attacker);
      case NOTIFICATION_DIALOGUE_SEQUENCES.DEFEATED_BY_DEFENDER:
        return new DefeatedByDefenderDialogueSequence();
      case NOTIFICATION_DIALOGUE_SEQUENCES.EXTRACTION_COMPLETE:
        return new ExtractionCompleteDialogueSequence(params?.alphaOreGained);
      case NOTIFICATION_DIALOGUE_SEQUENCES.REFINEMENT_COMPLETE:
        return new RefinementCompleteDialogueSequence(params?.alphaMatterGained);
      default:
        throw new Error(`NotificationDialogueSequenceFactory: No notification dialogue sequence with name: ${sequenceName}`);
    }
  }
}