import {AbstractController} from "../framework/AbstractController";
import {MenuPage} from "../framework/MenuPage";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {MAP_CONTAINER_IDS} from "../constants/MapConstants";
import {TUTORIAL_IDS} from "../tutorial/TutorialWorld";
import {StructListener} from "../grass_listeners/StructListener";
import {AnimationLabPanel} from "./AnimationLabPanel";
import {AnimationLabDeployment} from "./AnimationLabDeployment";

/**
 * Opens the alpha-base map on the in-memory world and plays pod deploys there.
 */
export class AnimationLabController extends AbstractController {

  /**
   * @param {GameState} gameState
   * @param {AnimationLabWorld} world
   * @param {SimulatedSigningClientManager} signingClientManager
   * @param {SimulatedGuildAPI} guildAPI
   * @param {StructManager} structManager
   * @param {MapManager} mapManager
   * @param {DestroyedStructManager} destroyedStructManager
   */
  constructor(gameState, world, signingClientManager, guildAPI, structManager, mapManager, destroyedStructManager) {
    super('AnimationLab', gameState);
    this.world = world;
    this.signingClientManager = signingClientManager;
    this.guildAPI = guildAPI;
    this.structManager = structManager;
    this.mapManager = mapManager;
    this.destroyedStructManager = destroyedStructManager;
  }

  open() {
    this.gameState.animationLabDeployment = new AnimationLabDeployment(this.gameState, this.world);
    this.world.attach(
      this.gameState,
      new StructListener(this.gameState, this.guildAPI, this.structManager, PLAYER_TYPES.PLAYER)
    );
    this.world.loadPlayerIntoGameState();

    const raider = this.gameState.keyPlayers[PLAYER_TYPES.PLANET_RAIDER];
    raider.setId(TUTORIAL_IDS.RAIDER);
    raider.setPlayer(this.world.getPlayer(TUTORIAL_IDS.RAIDER), null, {simulated: true});
    raider.setLastActionBlockHeight(this.world.blockHeight, 0);
    raider.setFleet(this.world.getFleetByPlayerId(TUTORIAL_IDS.RAIDER));
    raider.setStructs([]);

    this.destroyedStructManager.init();
    this.gameState.activeMapContainerId = MAP_CONTAINER_IDS.ALPHA_BASE;
    this.mapManager.configureAlphaBaseMap();
    this.gameState.alphaBaseMap.render();
    this.mapManager.showActiveMap();

    MenuPage.hideAndClearDialoguePanel();
    MenuPage.close();

    new AnimationLabPanel(this.gameState, this.structManager, this.world).mount();
  }
}
