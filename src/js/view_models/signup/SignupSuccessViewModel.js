import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {PageHeader} from "../templates/partials/PageHeader";
import {MenuPage} from "../../framework/MenuPage";
import {NavItemDTO} from "../../dtos/NavItemDTO";

export class SignupSuccessViewModel extends AbstractViewModel {

  initPageCode() {
    // The chain creates the player after signup; Logging In waits for it, then
    // the onboarding picks up at "Identity confirmed".
    document.getElementById('continue-btn').addEventListener('click', () => {
      MenuPage.router.goto('Auth', 'loggingIn');
    });
  }

  render() {
    const pageHeader = new PageHeader();
    pageHeader.pageLabel = 'Success!';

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
          <div>
            <i class="sui-icon-md icon-success sui-text-primary"></i>
            <span class="sui-text-primary">Success!</span>
          </div>
          <div>Keep your Recovery Key safe; you will need it if you lose access to your account.</div>
        </div>
        <div>
          <button id="continue-btn" class="sui-screen-btn fixed-256 sui-mod-secondary">Continue</button>
        </div>
      </div>
        
    </div>
    `);

    MenuPage.hideAndClearDialoguePanel();

    this.initPageCode();
  }
}