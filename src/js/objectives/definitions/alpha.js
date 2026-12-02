import {lines, POINT_AT, needs, reward, SPEAKERS, step} from "./builders";
import {JOURNAL_INTRO} from "./sequences";

const {SNCORP, NOTICE, PIRATE} = SPEAKERS;

/** Alpha branch: from the first Extractor to the Field Generator (plan 4.2). */
export const ALPHA_OBJECTIVES = [
  {
    id: 'alpha.deploy-extractor',
    branch: 'alpha',
    prerequisites: [needs.triggerSeen('intro')],
    completion: needs.haveStructs('Ore Extractor'),
    acquisitionDialogue: [
      ...lines('alpha.deploy-extractor', 'acq', 3, [SNCORP, SNCORP, NOTICE], {2: {screen: 'planetary-beacon'}}),
      step(NOTICE, 'alpha.deploy-extractor.acq.4', {pointAt: POINT_AT.OBJECTIVES_BUTTON, once: 'objectives-menu-hint'}),
    ],
    completionDialogue: [
      ...lines('alpha.deploy-extractor', 'done', 2, SNCORP),
      ...JOURNAL_INTRO,
    ],
    acquisitionRewards: [reward.journal('howto.battlegrounds')],
    completionRewards: [reward.journal('howto.structs-basics'), reward.journal('codex.ls-0-laser-sword-ore-extractor')],
  },
  {
    id: 'alpha.extract-ore',
    branch: 'alpha',
    prerequisites: [needs.objectiveCompleted('alpha.deploy-extractor')],
    completion: needs.history('mined'),
    acquisitionDialogue: lines('alpha.extract-ore', 'acq', 2, [SNCORP, NOTICE]),
    completionDialogue: lines('alpha.extract-ore', 'done', 1, SNCORP),
    acquisitionRewards: [reward.journal('howto.action-bar')],
    completionRewards: [reward.journal('howto.alpha-matter')],
  },
  {
    id: 'alpha.deploy-refinery',
    branch: 'alpha',
    prerequisites: [needs.objectiveCompleted('alpha.extract-ore')],
    completion: needs.haveStructs('Ore Refinery'),
    acquisitionDialogue: lines('alpha.deploy-refinery', 'acq', 3, [SNCORP, SNCORP, NOTICE]),
    completionDialogue: lines('alpha.deploy-refinery', 'done', 2, SNCORP),
    acquisitionRewards: [],
    completionRewards: [reward.journal('howto.planetary-structs')],
  },
  {
    id: 'alpha.refine-ore',
    branch: 'alpha',
    prerequisites: [needs.objectiveCompleted('alpha.deploy-refinery')],
    completion: needs.history('refined'),
    acquisitionDialogue: lines('alpha.refine-ore', 'acq', 3, [SNCORP, SNCORP, NOTICE]),
    completionDialogue: lines('alpha.refine-ore', 'done', 3, SNCORP),
    acquisitionRewards: [],
    completionRewards: [
      reward.journal('codex.alpha-star-council'),
      reward.journal('codex.alpha-matter'),
      reward.journal('codex.overview'),
    ],
  },
  {
    id: 'alpha.infuse-reactor',
    branch: 'alpha',
    prerequisites: [needs.objectiveCompleted('alpha.refine-ore')],
    completion: needs.history('reactor-infused'),
    acquisitionDialogue: lines('alpha.infuse-reactor', 'acq', 4, [SNCORP, SNCORP, SNCORP, NOTICE]),
    completionDialogue: lines('alpha.infuse-reactor', 'done', 2, SNCORP),
    acquisitionRewards: [],
    completionRewards: [reward.journal('howto.energy'), reward.journal('codex.alpha-matter-and-galactic-development')],
  },
  {
    id: 'alpha.build-field-generator',
    branch: 'alpha',
    // The brief says after refining, but the pirate reacts to an infusion ("you just tithed…"): plan D6.
    prerequisites: [needs.objectiveCompleted('alpha.infuse-reactor')],
    completion: needs.haveStructs('Field Generator'),
    acquisitionDialogue: lines('alpha.build-field-generator', 'acq', 7, [PIRATE, PIRATE, PIRATE, PIRATE, PIRATE, PIRATE, NOTICE]),
    completionDialogue: lines('alpha.build-field-generator', 'done', 3, PIRATE),
    acquisitionRewards: [reward.feature('deploy.field-generator'), reward.journal('codex.field-generator')],
    completionRewards: [reward.journal('codex.alpha-matter-and-the-black-market')],
  },
];
