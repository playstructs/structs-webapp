import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {NavItemDTO} from "../../dtos/NavItemDTO";
import {MenuPage} from "../../framework/MenuPage";

/**
 * The SN.CORP logo body shared by the presentation offer and the player's
 * answer to it.
 *
 * @return {string}
 */
export function renderSncLogoBodyHtml() {
  return `
    <div class="full-screen-content-container">
      <div class="common-layout-col">
        <div class="common-group-col">
          <div id="snc-logo-wrapper" class="snc-logo-wrapper">
            <img
              class="snc-logo"
              src="/img/logo-snc.gif"
              alt="SNC logo"
            >
            <h2 class="sui-text-header sui-text-disabled">WE KNOW BETTER.</h2>
          </div>
        </div>
      </div>
    </div>
  `;
}

export class OrientationPresentationOfferViewModel extends AbstractViewModel {

  initLottieAnimations() {
    window.lottie.loadAnimation({
      container: document.getElementById('hrbot-talking-small'),
      renderer: 'svg',
      loop: true,
      autoplay: true,
      path: '/lottie/hr-bot/data.json'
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

    MenuPage.setDialogueIndicatorContent(`<div id="hrbot-talking-small"></div>`);
    MenuPage.setDialogueScreenContent(
      `The Employee Assimilation Committee has prepared an optional video presentation on the proud history of SN.CORP. Would you like to view it?`,
      true
    );
    MenuPage.clearDialogueBtnBHandler();
    MenuPage.disableDialogueBtnB();
    MenuPage.setDialogueBtnAIcon('icon-reply');
    MenuPage.dialogueBtnAHandler = () => {
      MenuPage.router.goto('Auth', 'orientationResponse');
    };
    MenuPage.enableDialogueBtnA();
    MenuPage.showDialoguePanel();

    this.initLottieAnimations();
  }
}
