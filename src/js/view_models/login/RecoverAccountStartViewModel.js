import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {PageHeader} from "../templates/partials/PageHeader";
import {MenuPage} from "../../framework/MenuPage";
import {MenuWaitingOptions} from "../../options/MenuWaitingOptions";
import {normalizeRecoveryKey} from "../../util/RecoveryKey";
import {bindSubmitButtonToInput} from "../../util/SubmitButtonToggle";

export class RecoverAccountStartViewModel extends AbstractViewModel {
  /**
   * @param {GameState} gameState
   * @param {AuthManager} authManager
   */
  constructor(
    gameState,
    authManager
  ) {
    super();
    this.gameState = gameState;
    this.authManager = authManager;
    this.recoveryKeyFaqBtnId = 'recovery-key-faq-link';
  }

  initPageCode() {
    const recoveryKeyInput = document.getElementById('recovery-key-input');
    bindSubmitButtonToInput(recoveryKeyInput, () => document.getElementById('submit-btn'));

    const submitBtnHandler = () => {
      const recoveryKeyInput = document.getElementById('recovery-key-input');
      recoveryKeyInput.value = normalizeRecoveryKey(recoveryKeyInput.value);

      const waitingOptions = new MenuWaitingOptions();
      waitingOptions.headerBtnLabel = 'Recover Account';
      waitingOptions.waitingMessage = 'Recovering your account.';

      MenuPage.router.goto('Generic', 'menuWaiting', waitingOptions);

      const signal=MenuPage.router.navigationSignal;
      this.authManager.loginWithMnemonic(recoveryKeyInput.value,signal).then(success=>{
        if (!signal.aborted) MenuPage.router.goto('Auth',success ? 'loginRecoverAccountSuccess' : 'loginRecoverAccountFail');
      }).catch(error=>{
        if (!signal.aborted) {
          // Not a wrong key (that resolves false): say so, or the player may think the account is lost.
          console.debug('[AccountRecovery] recovery unavailable:',error);
          MenuPage.router.goto('Auth','loginRecoverAccountFail',{unavailable: true});
        }
      });
    };

    document.getElementById('submit-btn').addEventListener('click', submitBtnHandler);
    recoveryKeyInput.addEventListener('keyup', (e) => {
      if (e.key === 'Enter') {
        submitBtnHandler();
      }
    });

    document.getElementById(this.recoveryKeyFaqBtnId).addEventListener('click', () => {
      MenuPage.router.goto(
        'Auth',
        'signupRecoveryKeyFaq',
        {
          backButtonHandler: () => {
            MenuPage.router.goto('Auth', 'loginRecoverAccountStart');
          }
        }
      );
    });
  }

  async render() {
    const pageHeader = new PageHeader();
    pageHeader.pageLabel = 'Recover Account';
    pageHeader.showBackButton = true;
    pageHeader.backButtonHandler = () => {
      MenuPage.router.goto('Auth', 'loginOptions');
    };

    MenuPage.hideAndClearNav();

    MenuPage.setBodyContent(`
    <div class="full-screen-content-container">
    
      ${pageHeader.render()}
        
      <div class="common-layout-col mod-justify-start">
        <div class="recover-account-start-text-container">
          <div>Please enter the 12-word Recovery Key associated with your account.</div>
          <div>
            <a 
              href="javascript:void(0)" 
              id="${this.recoveryKeyFaqBtnId}" 
              class="sui-text-secondary"
            >What is my Recovery Key?</a>
          </div>
        </div>
        <div class="common-group-row mod-border">
          <label class="sui-input-text" for="recovery-key-input">
            <span>Recovery Key</span>
            <div class="input-text-action-row">
              <input
                type="text"
                name="recovery-key-input"
                id="recovery-key-input"
                placeholder="word word word ..."
              >
              <a
                id="recovery-key-tip"
                class="input-text-action-icon sui-text-secondary"
                href="javascript: void(0)"
                data-sui-tooltip="Enter all twelve words of your Recovery Key, separated by spaces."
              >
                <i class="sui-icon icon-tip"></i>
              </a>
            </div>
          </label>
          <button id="submit-btn" class="sui-screen-btn sui-mod-disabled" disabled>Next</button>
        </div>
      </div>
        
    </div>
    `);

    MenuPage.hideAndClearDialoguePanel();

    pageHeader.init();
    this.initPageCode();
  }
}