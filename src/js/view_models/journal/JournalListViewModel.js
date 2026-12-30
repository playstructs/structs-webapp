import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {MenuPage} from "../../framework/MenuPage";
import {JOURNAL_LISTS} from "../../journal/JournalManifest";
import {JournalState} from "../../journal/JournalState";
import {RichText} from "../../util/RichText";
import {t} from "../../i18n/Copy";

/**
 * One Journal list, Codex or How to Play (Figma Codex List 12763:568488): its
 * sections, each a tag over a column of entry rows. Locked entries are not shown.
 */
export class JournalListViewModel extends AbstractViewModel {

  /**
   * @param {ObjectiveServices} services
   * @param {string} list a JOURNAL_LISTS value
   */
  constructor(services, list) {
    super();
    this.services = services;
    this.list = list;
  }

  /** @return {string} */
  titleKey() {
    return this.list === JOURNAL_LISTS.HOWTO ? 'journal.howto' : 'journal.codex';
  }

  renderRowHTML(entry, title, state) {
    const unread = JournalState.isUnread(entry, state);
    const iconColor = unread ? 'sui-text-primary' : 'sui-text-secondary';
    const newHTML = unread
      ? `<span class="journal-row-new sui-text-label">${RichText.escape(t('journal.new'))}</span>`
      : '';

    return `
      <a class="journal-row" href="javascript: void(0)" data-journal-entry="${RichText.escape(entry.id)}">
        <i class="sui-icon sui-icon-md icon-document ${iconColor} journal-row-icon"></i>
        ${newHTML}
        <span class="journal-row-title sui-text-label">${RichText.escape(title)}</span>
        <span class="journal-chevron"><i class="sui-icon sui-icon-journal-chevron-right"></i></span>
      </a>
    `;
  }

  renderHTML(titles, state) {
    const sections = JournalState.visibleSections(this.list, state);

    return `
      <div class="journal-list">
        ${sections.map(section => `
          <section class="journal-section">
            <div class="sui-section-tag">${RichText.escape(t(section.titleKey))}</div>
            ${section.entries.map(entry => this.renderRowHTML(entry, titles[entry.id] ?? entry.id, state)).join('')}
          </section>
        `).join('')}
      </div>
    `;
  }

  initPageCode() {
    document.querySelectorAll('#menu-page-template-content [data-journal-entry]').forEach((row) => {
      row.addEventListener('click', () => {
        MenuPage.router.goto('Journal', 'entry', {id: row.dataset.journalEntry});
      });
    });
  }

  async render() {
    const signal = MenuPage.router.navigationSignal;
    const index = await this.services.journal.getIndex().catch(() => ({titles: {}}));
    if (signal?.aborted) {
      return;
    }

    MenuPage.enablePageTemplate(MenuPage.navItemJournalId);
    MenuPage.setPageTemplateHeaderBtn(t(this.titleKey()), true, () => MenuPage.router.goto('Journal', 'index'));
    MenuPage.setPageTemplateContent(this.renderHTML(index.titles ?? {}, this.services.store.getState()));
    MenuPage.hideAndClearDialoguePanel();
    MenuPage.scrollPageTemplateToTop();
    this.initPageCode();
  }
}
