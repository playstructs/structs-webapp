import {MenuPage} from "../../framework/MenuPage";
import {RecoveryKeyFaqViewModel} from "../signup/RecoveryKeyFaqViewModel";

/**
 * The Recovery Key FAQ inside the Account menu, so the menu's tabs and close button stay.
 * A logged-in player adds another device from Devices, so the FAQ's link goes there.
 */
export class AccountRecoveryKeyFaqViewModel extends RecoveryKeyFaqViewModel {

  constructor() {
    super(
      () => MenuPage.router.goto('Account', 'recoveryKey'),
      () => MenuPage.router.goto('Account', 'devices')
    );
  }

  render() {
    MenuPage.enablePageTemplate(MenuPage.navItemAccountId, false);

    MenuPage.setPageTemplateHeaderBtn('About Recovery Keys', true, this.backButtonHandler);

    MenuPage.setPageTemplateContent(this.renderFaqHTML());

    MenuPage.hideAndClearDialoguePanel();

    this.initPageCode();
  }
}
