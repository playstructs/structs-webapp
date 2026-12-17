import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {NavItemDTO} from "../../dtos/NavItemDTO";
import {MenuPage} from "../../framework/MenuPage";
import {PfpViewerComponent} from "../components/PfpViewerComponent";
import {PfpClientRenderAttributes} from "../../models/PfpClientRenderAttributes";
import {PLAYER_TYPES} from "../../constants/PlayerTypes";
import {renderSncLogoBodyHtml} from "./OrientationPresentationOfferViewModel";

/**
 * The player answers the presentation offer. Both answers end up watching it.
 */
export class OrientationResponseViewModel extends AbstractViewModel {

  /**
   * @param {GameState} gameState
   */
  constructor(gameState) {
    super();
    this.gameState = gameState;
    this.acceptBtnId = 'presentation-accept-btn';
    this.declineBtnId = 'presentation-decline-btn';
  }

  /**
   * @return {PfpClientRenderAttributes|null}
   */
  getPlayerPfp() {
    const player = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER]?.player;
    if (player?.pfp_client_render_attributes) {
      return player.pfp_client_render_attributes;
    }
    const signupPfp = this.gameState.signupRequest?.pfp_client_render_attributes;
    return signupPfp ? PfpClientRenderAttributes.fromJson(signupPfp) : null;
  }

  initPageCode() {
    document.getElementById(this.acceptBtnId).addEventListener('click', () => {
      MenuPage.router.goto('Auth', 'orientationEightHoursLater');
    });
    document.getElementById(this.declineBtnId).addEventListener('click', () => {
      MenuPage.router.goto('Auth', 'orientationDeclined');
    });
  }

  render() {
    MenuPage.setNavItems([
      new NavItemDTO(
        'nav-item-text-only',
        'SN.Corporation'
      )
    ]);
    MenuPage.disableCloseBtn();
    MenuPage.showNav();

    MenuPage.setBodyContent(renderSncLogoBodyHtml());

    MenuPage.setDialogueIndicatorContent(`
      <div class="sui-screen-portrait-image dialogue-indicator-portrait">${new PfpViewerComponent(this.getPlayerPfp()).renderHTML()}</div>
    `);
    MenuPage.setDialogueScreenContent(`
      <div class="dialogue-choices">
        <a id="${this.acceptBtnId}" href="javascript: void(0)" class="dialogue-choice">
          1) <span class="sui-text-primary">Yes, I want to learn how SN.CORP became such an exciting and dynamic corporate juggernaut.</span>
        </a>
        <a id="${this.declineBtnId}" href="javascript: void(0)" class="dialogue-choice">
          2) <span class="sui-text-primary">No thanks, I already know everything I need to know.</span>
        </a>
      </div>
    `, true);

    // The answer is picked in the dialogue itself; button A cancels back to the offer.
    MenuPage.setDialogueBtnAIcon('icon-close');
    MenuPage.dialogueBtnAHandler = () => {
      MenuPage.router.goto('Auth', 'orientationPresentationOffer');
    };
    MenuPage.enableDialogueBtnA();
    MenuPage.clearDialogueBtnBHandler();
    MenuPage.disableDialogueBtnB();
    MenuPage.showDialoguePanel();

    this.initPageCode();
  }
}
