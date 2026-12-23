import {TASK_TYPES} from "./TaskTypes";

/**
 * Copy for the Extractor and Refinery menus (Figma Multi-Hash Resources
 * 1591:139628). The number of steps must match the chain's production rules.
 */
export const PRODUCTION_MENUS = {
  [TASK_TYPES.MINE]: {
    title: 'Extractor',
    action: 'Extract Ore',
    icon: 'icon-undiscovered-ore',
    cheatsheet: 'extraction-menu',
    idle: 'The Extractor was idle for too long. Progress was reset.',
    noOre: 'No Ore left on this planet',
    steps: [
      {name: 'Locate Ore', start: 'Start Scan', working: 'Scanning...', done: 'Ore Located'},
      {name: 'Mining Laser', start: 'Activate Laser', working: 'Cutting...', done: 'Path Cleared'},
      {name: 'Extract Ore', start: 'Extract', working: 'Extracting...', done: 'Ore Extracted'},
    ],
  },
  [TASK_TYPES.REFINE]: {
    title: 'Refinery',
    action: 'Refine Ore',
    icon: 'icon-ore-ready',
    cheatsheet: 'refinement-menu',
    idle: 'The Refinery was idle for too long. Progress was reset.',
    noOre: 'No Ore to refine',
    steps: [
      {name: 'Prep Clean Room', start: 'Prepare', working: 'Prepping...', done: 'Clean Room Ready'},
      {name: 'Engage Containment Grid', start: 'Engage', working: 'Engaging...', done: 'Grid Engaged'},
      {name: 'Load Ore', start: 'Load', working: 'Loading...', done: 'Ore Loaded'},
      {name: 'Mix Chemical Bath', start: 'Mix', working: 'Mixing...', done: 'Bath Mixed'},
      {name: 'Purify Ore', start: 'Purify', working: 'Purifying...', done: 'Ore Purified'},
      {name: 'Stabilize Ore', start: 'Stabilize', working: 'Stabilizing...', done: 'Ore Stabilized'},
    ],
  },
};
