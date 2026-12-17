import {NavItemDTO} from "../../dtos/NavItemDTO";
import {MenuPage} from "../../framework/MenuPage";
import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {PfpViewerComponent} from "../components/PfpViewerComponent";
import {PfpClientRenderAttributes} from "../../models/PfpClientRenderAttributes";

/**
 * The player picks a profile picture ("hardware configuration") before
 * choosing a display name.
 */
export class SetPfpViewModel extends AbstractViewModel {

  /**
   * @param {GameState} gameState
   */
  constructor(gameState) {
    super();
    this.gameState = gameState;
    this.pfpContainerId = 'set-pfp';
    this.randomizePfpBtnId = 'randomize-pfp-btn';
    this.pfpViewerComponent = null;
  }

  initLottieAnimations() {
    const {lottie} = window;
    const {loadAnimation} = lottie;
    const scanLines = loadAnimation({
      container: document.getElementById('lottie-scan-lines'),
      renderer: 'svg',
      loop: false,
      autoplay: true,
      path: '/lottie/transition-scan-lines/data.json'
    });
    loadAnimation({
      container: document.getElementById('hrbot-talking-small'),
      renderer: 'svg',
      loop: true,
      autoplay: true,
      path: '/lottie/hr-bot/data.json'
    });

    scanLines.addEventListener('complete', () => {
      document.getElementById('lottie-scan-lines').classList.add('hidden');
    });
  }

  initPfp() {
    if (this.gameState.signupRequest.pfp_client_render_attributes) {
      this.pfpViewerComponent = new PfpViewerComponent(
        PfpClientRenderAttributes.fromJson(this.gameState.signupRequest.pfp_client_render_attributes)
      );
    } else {
      this.pfpViewerComponent = new PfpViewerComponent(null, true);
      this.gameState.signupRequest.pfp_client_render_attributes = this.pfpViewerComponent.getPfpJson();
    }

    this.pfpViewerComponent.mount(document.getElementById(this.pfpContainerId));
  }

  initPageCode() {
    this.initPfp();

    document.getElementById(this.randomizePfpBtnId).addEventListener('click', () => {
      this.pfpViewerComponent.rerender(true);
      this.gameState.signupRequest.pfp_client_render_attributes = this.pfpViewerComponent.getPfpJson();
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

    MenuPage.setBodyContent(`
    <div class="full-screen-content-container">
      <div id="lottie-scan-lines-wrapper" class="lottie-scan-lines-wrapper">
        <div id="lottie-scan-lines"></div>
      </div>
      <div class="sui-page-body-screen-content mod-positioned-absolute">
        <div class="set-username-screen-body">
          <div id="${this.pfpContainerId}" class="set-username-pfp mod-large"></div>
          <button id="${this.randomizePfpBtnId}" class="sui-screen-btn sui-mod-primary" type="button">
            <i class="sui-icon-md icon-refresh-12"></i>
            Randomize
          </button>
        </div>
      </div>
    </div>
    `);

    MenuPage.setDialogueIndicatorContent(`<div id="hrbot-talking-small"></div>`);
    MenuPage.setDialogueScreenContent(
      `Notice: All employees must be
      <a
        id="installedHint"
        class="sui-mod-secondary"
        href="javascript: void(0)"
        data-sui-tooltip="As synthetic intelligences, Structs can be installed in a variety of specialized hardware."
      >installed</a>
      in standard company-issue hardware. You can select a new hardware configuration above.`,
      true
    );
    MenuPage.clearDialogueBtnBHandler();
    MenuPage.disableDialogueBtnB();
    MenuPage.dialogueBtnAHandler = () => {
      MenuPage.router.goto('Auth', 'signupSetUsername');
    };
    MenuPage.enableDialogueBtnA();
    MenuPage.showDialoguePanel();

    this.initLottieAnimations();

    this.initPageCode();
  }
}
