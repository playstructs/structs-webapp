import {MenuPage} from "../../framework/MenuPage";
import {AbstractViewModel} from "../../framework/AbstractViewModel";

/**
 * Shows the Privacy Policy or the Terms of Service. It opens from the title
 * screen before login and from the Account menu after, so the page that opened
 * it says where Back goes.
 */
export class LegalDocumentViewModel extends AbstractViewModel {

  /**
   * @param {string} title
   * @param {string} documentHtml
   * @param {function} backButtonHandler
   * @param {function} privacyPolicyLinkHandler opens the Privacy Policy from a link in the document
   */
  constructor(title, documentHtml, backButtonHandler, privacyPolicyLinkHandler = () => {}) {
    super();
    this.title = title;
    this.documentHtml = documentHtml;
    this.backButtonHandler = backButtonHandler;
    this.privacyPolicyLinkHandler = privacyPolicyLinkHandler;
  }

  initPageCode() {
    document.querySelectorAll('.legal-document-privacy-link').forEach((link) => {
      link.addEventListener('click', this.privacyPolicyLinkHandler);
    });
  }

  render() {
    MenuPage.enablePageTemplate(MenuPage.navItemAccountId, false);

    MenuPage.setPageTemplateHeaderBtn(this.title, true, this.backButtonHandler);

    MenuPage.setPageTemplateContent(`
      <div class="legal-document">
        ${this.documentHtml}
      </div>
    `);

    MenuPage.scrollPageTemplateToTop();
    MenuPage.hideAndClearDialoguePanel();

    this.initPageCode();
  }
}
