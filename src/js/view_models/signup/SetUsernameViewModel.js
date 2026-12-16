import {NavItemDTO} from "../../dtos/NavItemDTO";
import {MenuPage} from "../../framework/MenuPage";
import {USERNAME_PATTERN} from "../../constants/RegexPattern";
import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {PfpViewerComponent} from "../components/PfpViewerComponent";
import {PfpClientRenderAttributes} from "../../models/PfpClientRenderAttributes";
import {onboardingTelemetry} from "../../telemetry/OnboardingTelemetry";
import {bindSubmitButtonToInput} from "../../util/SubmitButtonToggle";

export class SetUsernameViewModel extends AbstractViewModel {

  /**
   * @param {GameState} gameState
   */
  constructor(gameState) {
    super();
    this.gameState = gameState;
    this.pfpContainerId = 'set-username-pfp';
    this.usernameErrorId = 'username-input-error';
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

    scanLines.addEventListener('complete', () => {
      document.getElementById('lottie-scan-lines').classList.add('hidden');
    });
  }

  initPfp() {
    // The picture is chosen on the step before; a fresh one covers arriving here any other way.
    if (!this.gameState.signupRequest.pfp_client_render_attributes) {
      this.gameState.signupRequest.pfp_client_render_attributes = new PfpViewerComponent(null, true).getPfpJson();
    }

    this.pfpViewerComponent = new PfpViewerComponent(
      PfpClientRenderAttributes.fromJson(this.gameState.signupRequest.pfp_client_render_attributes)
    );
    this.pfpViewerComponent.mount(document.getElementById(this.pfpContainerId));
  }

  initPageCode() {
    this.initPfp();

    const usernameInput = document.getElementById('username-input');
    bindSubmitButtonToInput(usernameInput, () => document.getElementById('submit-btn'));

    const submitBtnHandler = () => {
      const usernameInput = document.getElementById('username-input');
      const errorElm = document.getElementById(this.usernameErrorId);

      if (!USERNAME_PATTERN.test(usernameInput.value)) {
        errorElm.innerHTML = `Only letters, numbers, - and _ are allowed. Length must be between 3 and 20 characters.`;
      } else {
        errorElm.innerHTML = '';
        this.gameState.signupRequest.username = usernameInput.value;

        this.renderSuccessfulSubmission();
      }
    };

    document.getElementById('submit-btn').addEventListener('click', submitBtnHandler);
    usernameInput.addEventListener('keyup', (e) => {
      if (e.key === 'Enter') {
        submitBtnHandler();
      }
    });
  }

  renderSuccessfulSubmission() {
    onboardingTelemetry.reached('signup.profile_confirmed');

    MenuPage.setNavItems([
      new NavItemDTO(
        'nav-item-text-only',
        'SN.Corporation'
      )
    ]);

    const setUsernameNameSection = document.getElementById('set-username-name-section');

    setUsernameNameSection.classList.remove('set-username-input-mode');
    setUsernameNameSection.classList.add('set-username-display-mode');

    setUsernameNameSection.innerHTML = `
      <div class="set-username-chosen-name sui-text-primary"><h1>${this.gameState.signupRequest.username}</h1></div>
      <div class="set-username-profile-created">Profile Created</div>
    `;

    MenuPage.setDialogueIndicatorContent(`<div id="hrbot-talking-small"></div>`);
    window.lottie.loadAnimation({
      container: document.getElementById('hrbot-talking-small'),
      renderer: 'svg',
      loop: true,
      autoplay: true,
      path: '/lottie/hr-bot/data.json'
    });
    MenuPage.setDialogueScreenContent(`Welcome, ${this.gameState.signupRequest.username}.`, true);
    MenuPage.clearDialogueBtnBHandler();
    MenuPage.disableDialogueBtnB();
    MenuPage.dialogueBtnAHandler = () => {
      MenuPage.router.goto('Auth', 'signupRecoveryKeyIntro');
    };
    MenuPage.enableDialogueBtnA();
    MenuPage.showDialoguePanel();
  }

  render() {
    MenuPage.setNavItems([
      new NavItemDTO(
        'nav-item-text-only',
        'Display Name'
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
          <div class="set-username-wrapper">
            <div id="${this.pfpContainerId}" class="set-username-pfp mod-large">
            </div>
            <div id="set-username-name-section" class="set-username-input-mode">
              <div class="set-username-field-wrapper">
                <label class="sui-input-text" for="username">
                  <span>Display Name</span>
                  <input
                    type="text"
                    name="username"
                    id="username-input"
                    placeholder="Your Name"
                  >
                </label>
                <div id="${this.usernameErrorId}" class="sui-input-text-warning sui-mod-show" role="alert"></div>
              </div>
              <div class="set-username-btn-wrapper">
                <button id="submit-btn" class="sui-screen-btn sui-mod-disabled" disabled>Submit</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    `);

    MenuPage.hideAndClearDialoguePanel();

    this.initLottieAnimations();

    this.initPageCode();
  }
}
