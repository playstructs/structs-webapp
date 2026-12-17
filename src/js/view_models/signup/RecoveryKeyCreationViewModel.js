import {MenuPage} from "../../framework/MenuPage";
import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {PageHeader} from "../templates/partials/PageHeader";
import {NavItemDTO} from "../../dtos/NavItemDTO";
import {RecoveryKeyRevealComponent} from "../components/RecoveryKeyRevealComponent";

export class RecoveryKeyCreationViewModel extends AbstractViewModel {

  /**
   * @param mnemonic
   */
  constructor(mnemonic) {
    super();
    this.mnemonic = mnemonic;
    this.recoveryKeyReveal = null;
  }

  initPageCode() {
    this.recoveryKeyReveal.initPageCode();

    document.getElementById('written-down-btn').addEventListener('click', () => {
      MenuPage.router.goto('Auth', 'signupRecoveryKeyConfirmation');
    });
  }

  /**
   * @param {string} pageLabel
   * @param {boolean} showBackButton
   * @param {function} backButtonHandler
   * @param {string} messageHtml
   * @param {string} writtenDownBtnLabel shown under the copy button once the key is displayed
   * @param {function} customCodeCallback
   */
  renderPage(
    pageLabel,
    showBackButton,
    backButtonHandler,
    messageHtml,
    writtenDownBtnLabel,
    customCodeCallback = () => {}
  ) {
    this.recoveryKeyReveal = new RecoveryKeyRevealComponent(
      this.mnemonic,
      () => {},
      {
        actionsHtml: `<button id="written-down-btn" class="sui-screen-btn sui-mod-primary" type="button">${writtenDownBtnLabel}</button>`
      }
    );

    const pageHeader = new PageHeader();
    pageHeader.pageLabel = pageLabel;
    pageHeader.showBackButton = showBackButton;
    pageHeader.backButtonHandler = backButtonHandler;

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

      ${pageHeader.render()}

      <div class="common-layout-col">
        <div class="common-group-col">
          ${messageHtml}
        </div>
        ${this.recoveryKeyReveal.renderHTML()}
      </div>

    </div>
    `);

    MenuPage.hideAndClearDialoguePanel();

    this.initPageCode();

    pageHeader.init();

    customCodeCallback();
  }

  renderCreationView() {
    this.renderPage(
      'Confirm Recovery Key',
      true,
      () => {
        MenuPage.router.goto('Auth', 'signupRecoveryKeyIntro');
      },
      `
      <div>Write down your 12-word Recovery Key and keep it in a safe place. You will need this Key to recover your account if you log out or clear your browser cache.</div>
      <a id="recovery-key-faq-link" href="javascript: void(0);" class="sui-text-secondary">Learn More About Recovery Keys</a>
      `,
      `Next`,
      () => {
        document.getElementById('recovery-key-faq-link').addEventListener('click', () => {
          MenuPage.router.goto(
            'Auth',
            'signupRecoveryKeyFaq',
            {
              backButtonHandler: () => {
                MenuPage.router.goto('Auth', 'signupRecoveryKeyCreation');
              }
            }
          );
        });
      }
    );
  }

  renderConfirmFail() {
    this.renderPage(
      'Confirm Recovery Key',
      true,
      () => {
        MenuPage.router.goto('Auth', 'signupRecoveryKeyConfirmation');
      },
      `
      <div>
        <i class="sui-icon-md icon-alert sui-text-destructive"></i>
        <span class="sui-text-destructive">Incorrect Recovery Key</span>
      </div>
      <div>Please review the exact spelling and order of your 12-word Recovery Key below, then try again.</div>
      `,
      `Try Again`
    );
  }

  render(view = 'CREATION') {
    if (view === 'CREATION') {
      this.renderCreationView();
    } else if (view === 'CONFIRM_FAIL') {
      this.renderConfirmFail();
    }
  }
}
