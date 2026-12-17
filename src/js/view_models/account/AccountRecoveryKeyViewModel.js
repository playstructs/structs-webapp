import {MenuPage} from "../../framework/MenuPage";
import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {PLAYER_TYPES} from "../../constants/PlayerTypes";
import {RecoveryKeyRevealComponent} from "../components/RecoveryKeyRevealComponent";

/**
 * Shows the key this browser signs with. On the device the account was
 * created on, that is the account's Recovery Key. A device added later by
 * activation code or Recovery Key holds a key of its own, which can only
 * recover the account with that device's permissions.
 */
export class AccountRecoveryKeyViewModel extends AbstractViewModel {

  /**
   * @param {GameState} gameState
   */
  constructor(gameState) {
    super();
    this.gameState = gameState;
    this.faqLinkId = 'recovery-key-faq-link';
    this.recoveryKeyReveal = new RecoveryKeyRevealComponent(
      this.gameState.mnemonic,
      () => {},
      {hideable: true}
    );
  }

  /**
   * @return {boolean}
   */
  isSignupDevice() {
    const player = this.gameState.keyPlayers[PLAYER_TYPES.PLAYER].player;
    return !!player && player.primary_address === this.gameState.signingAccount?.address;
  }

  /**
   * @return {string}
   */
  renderDeviceKeyWarningHTML() {
    if (this.isSignupDevice()) {
      return '';
    }
    return `
      <div class="sui-message-inline-alert sui-mod-warning">
        <i class="sui-icon sui-icon-md icon-alert"></i>
        <div class="sui-message-inline-alert-text">
          The key below belongs to this device, not to your account, and can only recover your account with this device's permissions.
          Your account's Recovery Key is still the 12 words created when you signed up.
          If you logged in here with your Recovery Key, that is the one to keep safe.
        </div>
      </div>
    `;
  }

  initPageCode() {
    this.recoveryKeyReveal.initPageCode();

    document.getElementById(this.faqLinkId).addEventListener('click', () => {
      MenuPage.router.goto('Account', 'recoveryKeyFaq');
    });
  }

  render() {
    MenuPage.enablePageTemplate(MenuPage.navItemAccountId, false);

    MenuPage.setPageTemplateHeaderBtn('Recovery Key', true, () => {
      MenuPage.router.goto('Account', 'index');
    });

    MenuPage.setPageTemplateContent(`
      <div class="common-layout-col">
        ${this.renderDeviceKeyWarningHTML()}
        <div class="common-group-col">
          <div>Write down your 12-word Recovery Key and keep it in a safe place. You will need this Key to recover your account if you log out or clear your browser cache.</div>
          <a id="${this.faqLinkId}" href="javascript: void(0);" class="sui-text-secondary">Learn More About Recovery Keys</a>
        </div>
        ${this.recoveryKeyReveal.renderHTML()}
      </div>
    `);

    MenuPage.hideAndClearDialoguePanel();

    this.initPageCode();
  }
}
