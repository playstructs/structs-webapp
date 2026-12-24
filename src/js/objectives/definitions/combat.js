import {lines, needs, reward, SPEAKERS} from "./builders";

const {SNCORP, NOTICE, SHADOWY} = SPEAKERS;

/** Combat branch: Tank, defending, moving the CMD Ship, defenses, raiding (plan 4.3). */
export const COMBAT_OBJECTIVES = [
  {
    id: 'combat.deploy-tank',
    branch: 'combat',
    prerequisites: [needs.objectiveCompleted('alpha.deploy-extractor'), needs.objectiveAcquired('alpha.locate-ore')],
    completion: needs.haveStructs('Tank'),
    acquisitionDialogue: lines('combat.deploy-tank', 'acq', 3, [SNCORP, SNCORP, NOTICE]),
    completionDialogue: lines('combat.deploy-tank', 'done', 2, SNCORP),
    acquisitionRewards: [],
    completionRewards: [reward.journal('howto.fleet-structs')],
  },
  {
    id: 'combat.defend-cmd-ship',
    branch: 'combat',
    prerequisites: [needs.objectiveCompleted('combat.deploy-tank')],
    completion: needs.cmdShipDefended(),
    acquisitionDialogue: lines('combat.defend-cmd-ship', 'acq', 2, [SNCORP, NOTICE]),
    completionDialogue: lines('combat.defend-cmd-ship', 'done', 2, SNCORP),
    acquisitionRewards: [],
    completionRewards: [reward.journal('howto.defending-structs'), reward.journal('howto.counter-attacks')],
  },
  {
    id: 'combat.move-cmd-ship',
    branch: 'combat',
    prerequisites: [needs.objectiveCompleted('combat.defend-cmd-ship')],
    // The CMD Ship's ambit when the objective is given; any later move away from it completes it.
    context: {cmdAmbit: 'commandShipAmbit', cmdShipId: 'commandShipId'},
    completion: needs.cmdShipMoved(),
    acquisitionDialogue: lines('combat.move-cmd-ship', 'acq', 3, [SNCORP, SNCORP, NOTICE]),
    completionDialogue: lines('combat.move-cmd-ship', 'done', 2, SNCORP),
    acquisitionRewards: [reward.journal('codex.command-ship')],
    completionRewards: [reward.journal('howto.battery')],
  },
  {
    id: 'combat.planetary-defenses',
    branch: 'combat',
    prerequisites: [needs.objectiveCompleted('combat.move-cmd-ship')],
    completion: needs.haveStructsMatching('planetaryDefense'),
    acquisitionDialogue: lines('combat.planetary-defenses', 'acq', 4, [SNCORP, SNCORP, SNCORP, NOTICE]),
    completionDialogue: lines('combat.planetary-defenses', 'done', 1, SNCORP),
    acquisitionRewards: [],
    completionRewards: [reward.journal('howto.planetary-defenses')],
  },
  {
    id: 'combat.raid-steal-ore',
    branch: 'combat',
    prerequisites: [needs.objectiveCompleted('combat.planetary-defenses')],
    completion: needs.history('seized'),
    acquisitionDialogue: lines('combat.raid-steal-ore', 'acq', 7, [SNCORP, SHADOWY, SHADOWY, SHADOWY, SHADOWY, SHADOWY, NOTICE]),
    completionDialogue: lines('combat.raid-steal-ore', 'done', 1, SHADOWY),
    acquisitionRewards: [reward.journal('howto.raids-offense'), reward.journal('howto.raids-defense')],
    completionRewards: [reward.journal('codex.raids-and-alpha-base-defense')],
  },
];
