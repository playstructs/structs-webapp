import {AbstractViewModel} from "../../framework/AbstractViewModel";
import {MenuPage} from "../../framework/MenuPage";
import {JOURNAL_LISTS} from "../../journal/JournalManifest";
import {JournalState} from "../../journal/JournalState";
import {RichText} from "../../util/RichText";
import {t} from "../../i18n/Copy";

/**
 * The Journal tab's first page (Figma Journal Menu 12747:566451): one row per
 * list, with its unread count.
 */
export class JournalIndexViewModel extends AbstractViewModel {

  /**
   * @param {ObjectiveServices} services
   */
  constructor(services) {
    super();
    this.services = services;
    this.rows = [
      {list: JOURNAL_LISTS.CODEX, labelKey: 'journal.codex', icon: 'journal-folder', buttonId: 'journal-index-codex'},
      {list: JOURNAL_LISTS.HOWTO, labelKey: 'journal.howto', icon: 'journal-how-to-play', buttonId: 'journal-index-howto'},
    ];
  }

  renderRowHTML(row, state) {
    const unread = JournalState.unreadCount(row.list, state);
    const unreadHTML = unread > 0
      ? `<span class="journal-unread sui-text-label">${RichText.escape(t('journal.unread').replace('{n}', unread))}</span>`
      : '';

    return `
      <a id="${row.buttonId}" class="menu-index-btn journal-index-row" href="javascript: void(0)">
        <i class="sui-icon sui-icon-${row.icon} journal-index-icon"></i>
        <span class="journal-index-row-body">
          <span class="journal-index-label sui-text-label">
            ${RichText.escape(t(row.labelKey))}
            <span class="journal-chevron"><i class="sui-icon sui-icon-journal-chevron-right"></i></span>
          </span>
          ${unreadHTML}
        </span>
      </a>
    `;
  }

  initPageCode() {
    for (const row of this.rows) {
      document.getElementById(row.buttonId).addEventListener('click', () => {
        MenuPage.router.goto('Journal', 'list', {list: row.list});
      });
    }
  }

  render() {
    const state = this.services.store.getState();

    MenuPage.enablePageTemplate(MenuPage.navItemJournalId);
    MenuPage.setPageTemplateHeaderBtn(t('journal.title'));
    MenuPage.setPageTemplateContent(`
      <div class="menu-index-layout journal-index">
        ${this.rows.map(row => this.renderRowHTML(row, state)).join('')}
      </div>
    `);
    MenuPage.hideAndClearDialoguePanel();
    this.initPageCode();
  }
}
