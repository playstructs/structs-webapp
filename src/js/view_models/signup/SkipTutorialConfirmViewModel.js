import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {NavItemDTO} from "../../dtos/NavItemDTO";
import {MenuPage} from "../../framework/MenuPage";

/**
 * "Are you sure?" for skipping Combat Training at the end of orientation.
 */
export class SkipTutorialConfirmViewModel extends AbstractViewModel {

  /**
   * @param {function(): void} onPlay
   * @param {function(): void} onSkip
   */
  constructor(onPlay, onSkip) {
    super();
    this.onPlay = onPlay;
    this.onSkip = onSkip;
    this.playTutorialBtnId = 'play-tutorial-btn';
    this.skipTutorialBtnId = 'skip-tutorial-btn';
  }

  initLottieAnimations() {
    window.lottie.loadAnimation({
      container: document.getElementById('hrbot-talking-small'),
      renderer: 'svg',
      loop: true,
      autoplay: true,
      path: '/lottie/hr-bot/data.json'
    });
  }

  initPageCode() {
    document.getElementById(this.playTutorialBtnId).addEventListener('click', () => this.onPlay());
    document.getElementById(this.skipTutorialBtnId).addEventListener('click', () => this.onSkip());
  }

  render() {
    MenuPage.setNavItems([
      new NavItemDTO(
        'nav-item-text-only',
        'Skip Tutorial?'
      )
    ]);
    MenuPage.disableCloseBtn();
    MenuPage.showNav();

    MenuPage.setBodyContent(`
    <div class="full-screen-content-container">
      <div class="common-layout-col">
        <div>Structs is a weird game for weird people. The tutorial is strongly recommended for new players. Are you sure you want to skip?</div>
        <div class="common-btn-sizing-container tutorial-choice-btns">
          <button id="${this.playTutorialBtnId}" class="sui-screen-btn sui-mod-primary">Play Tutorial</button>
          <button id="${this.skipTutorialBtnId}" class="sui-screen-btn sui-mod-destructive">Skip Tutorial</button>
        </div>
      </div>
    </div>
    `);

    MenuPage.setDialogueIndicatorContent(`<div id="hrbot-talking-small"></div>`);
    MenuPage.setDialogueScreenContent(
      `Failure to complete the Combat Simulation will result in a citation on your permanent record.`,
      true
    );
    MenuPage.clearDialogueBtnAHandler();
    MenuPage.clearDialogueBtnBHandler();
    MenuPage.disableDialogueBtnA();
    MenuPage.disableDialogueBtnB();
    MenuPage.showDialoguePanel();

    this.initLottieAnimations();
    this.initPageCode();
  }
}
