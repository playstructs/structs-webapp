import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {MenuPage} from "../../framework/MenuPage";
import {OBJECTIVES} from "../../objectives/definitions/index";
import {RichText} from "../../util/RichText";
import {t} from "../../i18n/Copy";

/**
 * Completed Performance Review objectives, in the order they were completed
 * (Figma Objectives list 12825:912966).
 */
export class JournalObjectivesViewModel extends AbstractViewModel {

  /**
   * @param {ObjectiveServices} services
   */
  constructor(services) {
    super();
    this.services = services;
  }

  /**
   * @param {object} state
   * @return {object[]} completed definitions, oldest first
   */
  static completed(state) {
    return OBJECTIVES
      .filter(definition => state.o?.[definition.id]?.c)
      .sort((a, b) => state.o[a.id].c - state.o[b.id].c);
  }

  renderHTML() {
    const completed = JournalObjectivesViewModel.completed(this.services.store.getState());
    if (completed.length === 0) {
      return '<div class="journal-list"></div>';
    }
    return `
      <div class="journal-list">
        <section class="journal-section">
          <div class="sui-section-tag">${RichText.escape(t('objectives.category.performance-review'))}</div>
          ${completed.map(definition => `
            <div class="journal-row">
              <i class="sui-icon-md icon-success sui-text-primary journal-row-icon"></i>
              <span class="journal-row-title sui-text-label">${RichText.escape(t(definition.titleKey))}</span>
            </div>
          `).join('')}
        </section>
      </div>
    `;
  }

  render() {
    MenuPage.enablePageTemplate(MenuPage.navItemJournalId);
    MenuPage.setPageTemplateHeaderBtn(t('journal.performance-review'), true, () => MenuPage.router.goto('Journal', 'index'));
    MenuPage.setPageTemplateContent(this.renderHTML());
    MenuPage.hideAndClearDialoguePanel();
    MenuPage.scrollPageTemplateToTop();
  }
}
