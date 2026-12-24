import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {RUN_FACTS, stepFact} from "../grass_listeners/ObjectiveFactListener";

/**
 * Condition checks for objective prerequisites and completions (plan 3.3).
 *
 * Each takes a requirement ({kind, ...params}) and a context:
 *   state      the Performance Review document
 *   gameState  the live game
 *   entry      state.o[objective id] (for context captured at acquisition)
 *   history    optional server history ({struct_types: {name: ms}}) used by catch-up,
 *              so a veteran who moved planets still counts structs left behind
 */

/** Named struct-type filters for have-structs-matching. */
export const STRUCT_PREDICATES = {
  /** PDC, Ore Bunker, Orbital Shield Generator, Jamming Satellite, and any later defensive Planetary Struct. */
  planetaryDefense: structType => structType?.category === 'planet' && (
    structType.hasPlanetaryDefenses?.()
    || structType.hasOreReserveDefenses?.()
    || Number(structType.planetary_shield_contribution) > 0
  ),
};

/** Values an objective captures when acquired (definition.context = {key: source}). */
export const CONTEXT_SOURCES = {
  commandShipAmbit: gameState => commandShip(gameState)?.operating_ambit ?? null,
  commandShipId: gameState => commandShip(gameState)?.id ?? null,
  currentPlanetId: gameState => loadedPlanetId(gameState),
};

function keyPlayer(gameState) {
  return gameState.keyPlayers[PLAYER_TYPES.PLAYER];
}

/**
 * The planet whose details are loaded, which planet-depleted reads too. On a
 * move, player.planet_id changes before the new planet loads (NewPlanetListener):
 * recording that id would record the new planet as the one to leave.
 *
 * @return {?string}
 */
function loadedPlanetId(gameState) {
  const player = keyPlayer(gameState);
  return player.planet?.id ?? player.player?.planet_id ?? null;
}

function commandShip(gameState) {
  const player = keyPlayer(gameState);
  const id = player.fleet?.command_struct;
  return id ? player.structs?.[id] ?? null : null;
}

/**
 * @return {object[]} the player's own structs that are built and not destroyed
 */
export function builtStructs(gameState) {
  const player = keyPlayer(gameState);
  return Object.values(player.structs ?? {}).filter(struct => (
    struct.owner === player.id && struct.isBuilt?.() && !struct.isDestroyed?.()
  ));
}

function structTypeOf(gameState, struct) {
  return gameState.structTypes?.getStructTypeById(struct.type);
}

function countBuilt(gameState, matches) {
  return builtStructs(gameState).filter(struct => matches(structTypeOf(gameState, struct))).length;
}

function historyHas(history, matches, gameState) {
  return Object.keys(history?.struct_types ?? {}).some(name => matches(gameState.structTypes?.getStructType(name) ?? {type: name}));
}

/** @return {boolean} whether the player has ever done this daily step, or a whole run of them */
function hasDoneStep(state, category, step) {
  return !!state.s?.[`fact.${stepFact(category, step)}`] || !!state.s?.[`fact.${RUN_FACTS[category]}`];
}

function hasProduction(gameState, category, matches) {
  return (gameState.production ?? []).some(production => production.category === category && matches(production));
}

const CHECKS = {
  'objective-completed': (requirement, {state}) => !!state.o?.[requirement.id]?.c,
  'objective-acquired': (requirement, {state}) => !!state.o?.[requirement.id]?.a,
  'trigger-seen': (requirement, {state}) => !!state.s?.[`trigger.${requirement.trigger}`],
  'history': (requirement, {state}) => !!state.s?.[`fact.${requirement.fact}`],

  'step-done': ({category, step}, {state}) => hasDoneStep(state, category, step),
  /** The step before is done and its cooldown is over. */
  'step-ready': ({category, step}, {state, gameState}) => hasDoneStep(state, category, step)
    || hasProduction(gameState, category, production => !production.solved_today && production.getCurrentStep() >= step),
  'run-underway': ({category}, {gameState}) => (
    hasProduction(gameState, category, production => production.getStepsDone() > 0)
  ),

  'have-structs': (requirement, {gameState, history}) => {
    const matches = structType => structType?.type === requirement.structType;
    return countBuilt(gameState, matches) >= requirement.count
      || (requirement.count <= 1 && historyHas(history, matches, gameState));
  },
  'have-structs-matching': (requirement, {gameState, history}) => {
    const matches = STRUCT_PREDICATES[requirement.predicate];
    return countBuilt(gameState, matches) >= requirement.count
      || (requirement.count <= 1 && historyHas(history, matches, gameState));
  },

  'cmd-ship-defended': (requirement, {gameState}) => {
    const id = keyPlayer(gameState).fleet?.command_struct;
    return !!id && builtStructs(gameState).some(struct => struct.protected_struct_id === id);
  },
  /**
   * The ship was seen moving, or is not where it was when the objective was given.
   * Only the same ship can be compared: a replacement deployed to another
   * battleground has not moved there.
   */
  'cmd-ship-moved': (requirement, {state, gameState, entry, objectiveId}) => {
    if (state.s?.[`signal.${objectiveId}`]) {
      return true;
    }
    const ship = commandShip(gameState);
    const {cmdAmbit: from, cmdShipId} = entry?.x ?? {};
    return !!ship?.operating_ambit && !!from && ship.operating_ambit !== from
      && (cmdShipId === undefined || cmdShipId === ship.id);
  },
  'command-ship-alive': (requirement, {gameState}) => keyPlayer(gameState).isCommandStructAlive?.() === true,
  'planet-depleted': (requirement, {gameState}) => {
    const ore = keyPlayer(gameState).planet?.undiscovered_ore;
    return ore !== null && ore !== undefined && Number(ore) === 0;
  },
  'planet-changed': (requirement, {gameState, entry}) => {
    const planetId = loadedPlanetId(gameState);
    const from = entry?.x?.planetId;
    return !!planetId && !!from && planetId !== from;
  },
  'signal-seen': (requirement, {state, objectiveId}) => !!state.s?.[`signal.${objectiveId}`],
};

/** @return {string[]} the condition kinds definitions may use */
export function conditionKinds() {
  return Object.keys(CHECKS);
}

/**
 * @param {object} requirement
 * @param {object} context
 * @return {boolean}
 */
export function check(requirement, context) {
  const run = CHECKS[requirement.kind];
  if (!run) {
    throw new Error(`Unknown objective condition: ${requirement.kind}`);
  }
  return run(requirement, context);
}

/**
 * Progress for the panel's NN/MM count.
 *
 * @param {object} definition
 * @param {object} context
 * @return {{value: number, max: number}}
 */
export function progress(definition, context) {
  const completed = !!context.state.o?.[definition.id]?.c;
  const requirement = definition.completion;

  if (requirement.kind === 'have-structs' || requirement.kind === 'have-structs-matching') {
    const max = requirement.count;
    if (completed) {
      return {value: max, max};
    }
    const matches = requirement.kind === 'have-structs'
      ? structType => structType?.type === requirement.structType
      : STRUCT_PREDICATES[requirement.predicate];
    return {value: Math.min(max, countBuilt(context.gameState, matches)), max};
  }

  return {value: completed ? 1 : 0, max: 1};
}
