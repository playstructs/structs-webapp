import {MenuPage} from "../../framework/MenuPage";
import {AbstractViewModel} from "../../framework/AbstractViewModel";

/**
 * The Returning Player choice: log in by activating this device from another
 * one, or with the Recovery Key.
 */
export class LoginOptionsViewModel extends AbstractViewModel {

  constructor() {
    super();
    this.logInFromAnotherDeviceBtnId = 'log-in-from-another-device-btn';
    this.logInWithRecoveryKeyBtnId = 'log-in-with-recovery-key-btn';
  }

  initPageCode() {
    document.getElementById(this.logInFromAnotherDeviceBtnId).addEventListener('click', () => {
      MenuPage.router.goto('Auth', 'loginActivateDevice');
    });
    document.getElementById(this.logInWithRecoveryKeyBtnId).addEventListener('click', () => {
      MenuPage.router.goto('Auth', 'loginRecoverAccountStart');
    });
  }

  render() {
    MenuPage.enablePageTemplate(MenuPage.navItemAccountId, false);

    MenuPage.setPageTemplateHeaderBtn('Log In', true, () => {
      MenuPage.router.goto('Auth', 'index');
    });

    MenuPage.setPageTemplateContent(`
      <div class="login-options-layout">
        <div class="common-btn-sizing-container tutorial-choice-btns">
          <button id="${this.logInFromAnotherDeviceBtnId}" class="sui-screen-btn sui-mod-primary">
            <i class="sui-icon-md icon-phone"></i>
            Log In From Another Device
          </button>
          <button id="${this.logInWithRecoveryKeyBtnId}" class="sui-screen-btn sui-mod-secondary">
            <i class="sui-icon-md icon-key"></i>
            Log In With Recovery Key
          </button>
        </div>
      </div>
    `);

    MenuPage.hideAndClearDialoguePanel();

    this.initPageCode();
  }
}
