import {lines, needs, reward, SPEAKERS} from "./builders";
import {TASK_TYPES} from "../../constants/TaskTypes";
import {OBJECTIVE_FACTS} from "../../grass_listeners/ObjectiveFactListener";

const {SNCORP, NOTICE} = SPEAKERS;

/** Contextual branch: situations that can arise at any time after the intro (plan 4.4). */
export const CONTEXTUAL_OBJECTIVES = [
  {
    id: 'contextual.new-cmd-ship',
    branch: 'contextual',
    // Triggered by seeing the CMD Ship destroyed, or by returning to find it gone.
    prerequisites: [needs.triggerSeen('intro'), needs.triggerSeen('cmd-ship-destroyed')],
    completion: needs.commandShipAlive(),
    acquisitionDialogue: lines('contextual.new-cmd-ship', 'acq', 3, [SNCORP, SNCORP, NOTICE]),
    completionDialogue: lines('contextual.new-cmd-ship', 'done', 1, SNCORP),
    acquisitionRewards: [],
    completionRewards: [reward.journal('codex.first-contact')],
  },
  {
    id: 'contextual.new-planet',
    branch: 'contextual',
    // An ore count that has not arrived reads as none left, so the player must have mined.
    prerequisites: [needs.triggerSeen('intro'), needs.history(OBJECTIVE_FACTS.MINED), needs.planetDepleted()],
    context: {planetId: 'currentPlanetId'},
    completion: needs.planetChanged(),
    acquisitionDialogue: lines('contextual.new-planet', 'acq', 4, [SNCORP, SNCORP, SNCORP, NOTICE]),
    completionDialogue: lines('contextual.new-planet', 'done', 2, SNCORP),
    acquisitionRewards: [],
    completionRewards: [reward.journal('codex.alpha-mining-and-colonization')],
  },
  {
    id: 'contextual.signal-jamming',
    branch: 'contextual',
    prerequisites: [needs.triggerSeen('intro'), needs.triggerSeen('jammed')],
    completion: needs.signalSeen('attack-resolved', 'ballisticHitOnJammer'),
    acquisitionDialogue: lines('contextual.signal-jamming', 'acq', 2, [SNCORP, NOTICE]),
    completionDialogue: lines('contextual.signal-jamming', 'done', 2, SNCORP),
    acquisitionRewards: [],
    completionRewards: [reward.journal('howto.weapon-types')],
  },
  {
    id: 'contextual.restart-extraction',
    branch: 'contextual',
    prerequisites: [needs.triggerSeen('intro'), needs.triggerSeen('mine-reset')],
    completion: needs.runUnderway(TASK_TYPES.MINE),
    acquisitionDialogue: lines('contextual.restart-extraction', 'acq', 3, [SNCORP, SNCORP, NOTICE]),
    completionDialogue: lines('contextual.restart-extraction', 'done', 1, SNCORP),
    acquisitionRewards: [],
    completionRewards: [],
  },
  {
    id: 'contextual.restart-refinement',
    branch: 'contextual',
    prerequisites: [needs.triggerSeen('intro'), needs.triggerSeen('refine-reset')],
    completion: needs.runUnderway(TASK_TYPES.REFINE),
    acquisitionDialogue: lines('contextual.restart-refinement', 'acq', 3, [SNCORP, SNCORP, NOTICE]),
    completionDialogue: lines('contextual.restart-refinement', 'done', 1, SNCORP),
    acquisitionRewards: [],
    completionRewards: [],
  },
];
