import {MenuPage} from "../../framework/MenuPage";
import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {ConfirmTemplate} from "../templates/ConfirmTemplate";
import {logoutWording} from "./LogoutWording";

/**
 * Shown when the chain would leave some of a device's balances behind. Logging
 * out stays possible: a lost or stolen device must always be removable.
 */
export class LogoutAssetsRemainViewModel extends AbstractViewModel {

  /**
   * @param {GameState} gameState
   * @param {PlayerAddress} playerAddress
   */
  constructor(gameState, playerAddress) {
    super();
    this.gameState = gameState;
    this.playerAddress = playerAddress;
  }

  render() {
    const wording = logoutWording(this.gameState, this.playerAddress);
    const view = new ConfirmTemplate();

    view.headerBtnLabel = wording.headerBtnLabel;

    view.messageHeaderColorClass = 'sui-mod-warning';
    view.messageHeaderIconClass = 'icon-alert';
    view.messageHeaderText = 'IMPORTANT';
    view.messageBody1HTML = `
      Some assets held by this device may not be swept to your Player Account.
      ${wording.ifLoggedOut}, you could lose access to them. Transfer them first to keep them.
    `;

    view.confirmBtn1Enabled = true;
    view.confirmBtn1Label = wording.stayLabel;
    view.confirmBtn1ColorClass = 'sui-mod-primary';

    view.confirmBtn2Enabled = true;
    view.confirmBtn2Label = wording.logoutLabel;
    view.confirmBtn2ColorClass = 'sui-mod-destructive';

    view.initPageCode = () => {
      document.getElementById(view.confirmBtn1Id).addEventListener('click', wording.stay);
      document.getElementById(view.confirmBtn2Id).addEventListener('click', () => {
        MenuPage.router.goto('Auth', 'logout', {address: this.playerAddress.address, acceptPartialSweep: true});
      });
    };

    view.render();
  }
}
